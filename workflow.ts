import type { Database } from "./database";
import type { Express } from "express";
export async function processRuns(db: Database) {
  return db.transaction(async (t) => {
    const runs = (
      await t.query<any>(`select r.*,w.action,w.value,w.steps,w.graph,w.segment,c.blocked,c.tags,
(w.segment is null or exists(select 1 from segment_matches m where m.tenant=r.tenant and m.segment=w.segment and m.contact=c.id)) as matches
from workflow_runs r join workflows active on active.id=r.workflow and active.tenant=r.tenant join workflow_versions w on w.workflow=r.workflow and w.tenant=r.tenant and w.revision=r.revision
join contacts c on c.id=r.contact and c.tenant=r.tenant
where active.enabled and r.state='waiting' and r.due<=now() order by r.due,r.id limit 50 for update of r,active,c skip locked`)
    ).rows;
    for (const run of runs) {
      const excluded = run.blocked || !run.matches;
      if(run.graph){
        const node=run.graph[run.position];
        if(!node)throw Error("Invalid stored workflow node");
        const branch=node.kind==="condition"? (run.tags.includes(node.value)?"yes":"no"):null;
        const target=branch==="no"?node.no:node.next;
        const next=target===undefined?-1:run.graph.findIndex((n:any)=>n.id===target);
        if(target!==undefined&&next<0)throw Error("Invalid stored workflow connection");
        await t.query("insert into run_events(run,position,action,result) values($1,$2,$3,$4)",
          [run.id,run.position,node.kind,excluded?"excluded":branch??"executed"]);
        if(!excluded&&node.kind==="tag")
          await t.query("update contacts set tags=array_append(tags,$1) where tenant=$2 and id=$3 and not ($1=any(tags))",[node.value,run.tenant,run.contact]);
        if(!excluded&&node.kind==="task")
          await t.query("insert into followups(tenant,contact,run,title,due,position) values($1,$2,$3,$4,$5,$6) on conflict do nothing",
            [run.tenant,run.contact,run.id,node.value,run.due,run.position]);
        if(!excluded&&next>=0)
          await t.query("update workflow_runs set position=$1,due=now()+$2::int*interval '1 minute' where id=$3",
            [next,node.kind==="delay"?node.minutes:0,run.id]);
        else await t.query("update workflow_runs set state=$1,finished=now() where id=$2",[excluded?"excluded":"completed",run.id]);
        continue;
      }
      const primary = run.position === 0 ? run : run.steps[run.position - 1];
      const miss =
        !!primary.condition &&
        run.tags.includes(primary.condition) === !!primary.unless;
      const alternate = miss && primary.otherwise;
      const step = alternate || primary;
      const skip = excluded || (miss && !alternate);
      const next = excluded ? undefined : run.steps[run.position];
      await t.query(
        "insert into run_events(run,position,action,result) values($1,$2,$3,$4)",
        [
          run.id,
          run.position,
          step.action,
          excluded
            ? "excluded"
            : skip
              ? "skipped"
              : alternate
                ? "alternate"
                : "executed",
        ],
      );
      if (!skip) {
        if (step.action === "task")
          await t.query(
            "insert into followups(tenant,contact,run,title,due,position) values($1,$2,$3,$4,$5,$6) on conflict do nothing",
            [
              run.tenant,
              run.contact,
              run.id,
              step.value,
              run.due,
              run.position,
            ],
          );
        else
          await t.query(
            "update contacts set tags=array_append(tags,$1) where tenant=$2 and id=$3 and not ($1=any(tags))",
            [step.value, run.tenant, run.contact],
          );
      }
      if (next)
        await t.query(
          "update workflow_runs set position=position+1,due=now()+$1::int*interval '1 minute' where id=$2",
          [next.delay, run.id],
        );
      else
        await t.query(
          "update workflow_runs set state=$1,finished=now() where id=$2",
          [excluded ? "excluded" : "completed", run.id],
        );
    }
    return runs.length;
  });
}
export function workflow(api: Express, db: Database) {
  api.get("/api/workflows", async (_, r) => {
    const args = [r.locals.u.tenant];
    const items = (
      await db.query(
        "select w.*,s.label audience from workflows w left join segments s on s.id=w.segment and s.tenant=w.tenant where w.tenant=$1 order by w.id desc",
        args,
      )
    ).rows;
    const runs = (
      await db.query(
        "select r.id,r.revision,r.state,r.position,array(select e.action||' · '||e.result from run_events e where e.run=r.id order by e.position) trace,r.due,r.finished,c.email,w.label from workflow_runs r join contacts c on r.contact=c.id and r.tenant=c.tenant join workflow_versions w on w.workflow=r.workflow and w.tenant=r.tenant and w.revision=r.revision where r.tenant=$1 order by r.id desc limit 100",
        args,
      )
    ).rows;
    const versions = (
      await db.query(
        "select * from workflow_versions where tenant=$1 order by workflow, revision desc",
        args,
      )
    ).rows;
    r.json({ items, runs, versions });
  });
  api.post("/api/workflows", async (req, r) => {
    const { tenant, id } = r.locals.u;
    const { revise, revision } = req.body;
    if (
      revise !== undefined &&
      (!Number.isInteger(revise) ||
        !Number.isInteger(revision) ||
        req.body.workflow !== undefined)
    )
      return r.sendStatus(400);
    const steps = req.body.steps ?? [];
    if (
      !Array.isArray(steps) ||
      steps.length > 19 ||
      steps.some(
        (s: any) =>
          !s ||
          !["tag", "task"].includes(s.action) ||
          typeof s.value !== "string" ||
          !s.value.trim() ||
          s.value.length > 150 ||
          s.value.includes("|") ||
          !Number.isInteger(s.delay) ||
          s.delay < 0 ||
          s.delay > 525600 ||
          typeof s.condition !== "string" ||
          s.condition.length > 200 ||
          typeof s.unless !== "boolean" ||
          (s.otherwise != null &&
            (!s.condition.trim() ||
              !["task", "tag"].includes(s.otherwise.action) ||
              typeof s.otherwise.value !== "string" ||
              !s.otherwise.value.trim() ||
              s.otherwise.value.length > 150 ||
              s.otherwise.value.includes("|"))),
      )
    )
      return r.sendStatus(400);
    const { label, action, value, delay, segment, enabled, workflow } =
      req.body;
    if (
      workflow !== undefined
        ? !Number.isInteger(workflow) || typeof enabled !== "boolean"
        : !["task", "tag"].includes(action) ||
          ![label, value].every(
            (v) => typeof v === "string" && v.trim() && v.length <= 150,
          ) ||
          value.includes("|") ||
          !Number.isInteger(delay) ||
          delay < 0 ||
          delay > 525600 ||
          (segment != null && !Number.isInteger(segment))
    )
      return r.sendStatus(400);
    const ok = await db.transaction(async (t) => {
      const result =
        revise !== undefined
          ? await t.query(
              "update workflows set action=$1,value=$2,delay_minutes=$3,segment=$4,steps=$5::jsonb,revision=revision+1 where tenant=$6 and id=$7 and revision=$8 and label=$9 and graph is null and ($4::int is null or exists(select 1 from segments where tenant=$6 and id=$4)) returning id",
              [
                action,
                value.trim(),
                delay,
                segment ?? null,
                JSON.stringify(steps),
                tenant,
                revise,
                revision,
                label.trim(),
              ],
            )
          : workflow !== undefined
            ? await t.query(
                "update workflows set enabled=$1 where tenant=$2 and id=$3 returning id",
                [enabled, tenant, workflow],
              )
            : await t.query(
                "insert into workflows(tenant,label,action,value,delay_minutes,segment,steps) select $1,$2,$3,$4,$5,$6,$7::jsonb where $6::int is null or exists(select 1 from segments where tenant=$1 and id=$6) on conflict do nothing returning id",
                [
                  tenant,
                  label.trim(),
                  action,
                  value.trim(),
                  delay,
                  segment ?? null,
                  JSON.stringify(steps),
                ],
              );
      if (!result.rows.length) return false;
      await t.query("insert into audit(actor,action) values($1,$2)", [
        id,
        "workflow " +
          (result.rows[0] as any).id +
          (revise !== undefined
            ? " published version " + (revision + 1)
            : workflow === undefined
              ? " activated"
              : enabled
                ? " resumed"
                : " paused"),
      ]);
      return true;
    });
    r.sendStatus(ok ? 204 : 409);
  });
  api.get("/api/followups", async (_, r) => {
    r.json(
      (
        await db.query(
          "select f.*,c.email,c.blocked,c.proof<>'' as consent,u.email assigned from followups f join contacts c on f.contact=c.id and f.tenant=c.tenant left join users u on u.id=f.owner and u.tenant=f.tenant where f.tenant=$1 order by f.id desc",
          [r.locals.u.tenant],
        )
      ).rows,
    );
  });
  api.post("/api/followups", async (req, r) => {
    const { tenant, id } = r.locals.u;
    const { task, stage } = req.body;
    if (
      !Number.isInteger(task) ||
      !["New", "In progress", "Done"].includes(stage)
    )
      return r.sendStatus(400);
    const ok = await db.transaction(async (t) => {
      const rows = await t.query(
        "update followups set owner=$1,stage=$2 where tenant=$3 and id=$4 and (owner is null or owner=$1 or $5='admin') returning id",
        [id, stage, tenant, task, r.locals.u.role],
      );
      if (!rows.rows.length) return false;
      await t.query("insert into audit(actor,action) values($1,$2)", [
        id,
        "task " + task + " " + stage,
      ]);
      return true;
    });
    r.sendStatus(ok ? 204 : 409);
  });
  let active: Promise<unknown> | undefined;
  const timer = setInterval(() => {
    if (!active)
      active = processRuns(db)
        .catch(() => console.error("Workflow execution failed"))
        .finally(() => (active = undefined));
  }, 5000);
  return async () => {
    clearInterval(timer);
    await active;
  };
}
