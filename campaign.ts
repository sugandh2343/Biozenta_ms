import type { Express } from "express";
import type { Database } from "./database";
export function campaigns(api: Express, db: Database) {
  for (const path of ["/api/drafts", "/api/templates"])
    api.post(path, (req, r, next) => {
      const { blocks } = req.body;
      if (!validBlocks(blocks)) return r.sendStatus(400);
      if (blocks) req.body.body = plain(blocks);
      next();
    });
  for (const path of ["submit", "decide"]) {
    api.post("/api/" + path, async (req, r) => {
      const u = r.locals.u,
        { id, revision, decision, comment } = req.body;
      if (
        !Number.isInteger(id) ||
        !Number.isInteger(revision) ||
        (path === "decide" &&
          (!["approved", "changes"].includes(decision) ||
            typeof comment !== "string" ||
            !comment.trim() ||
            comment.length > 1000))
      )
        return r.sendStatus(400);
      const ok = await db.transaction(async (t) => {
        const args = [u.tenant, id, revision];
        const [d] = (
          await t.query<any>(
            "select last_editor from drafts where tenant=$1 and id=$2 and revision=$3 and approved_by is null for update",
            args,
          )
        ).rows;
        if (!d || (path === "submit" && d.last_editor !== u.id)) return false;
        const changed =
          path === "submit"
            ? await t.query(
                "insert into campaign_reviews(tenant,draft,revision,requester,stages) select $1,$2,$3,$4,review_stages from organizations where tenant=$1 on conflict do nothing returning draft",
                [...args, u.id],
              )
            : await t.query(
                "with stage as (select (stages=2 and first_reviewer is null and $5::text='approved') as advance from campaign_reviews where tenant=$1 and draft=$2 and revision=$3) update campaign_reviews set first_reviewer=case when advance then $4 else first_reviewer end, first_comment=case when advance then $6 else first_comment end,first_decided=case when advance then now() else first_decided end, reviewer=case when advance then null else $4::int end,decision=case when advance then 'pending' else $5 end,comment=case when advance then null else $6::text end,decided=case when advance then null else now() end from stage where tenant=$1 and draft=$2 and revision=$3 and requester<>$4 and first_reviewer is distinct from $4 and decision='pending' and $4<>$7 returning draft",
                [...args, u.id, decision, comment.trim(), d.last_editor ?? -1],
              );
        if (!changed.rows.length) return false;
        await t.query("insert into audit(actor,action) values($1,$2)", [
          u.id,
          "campaign " +
            id +
            " revision " +
            revision +
            " " +
            (path === "submit" ? "submitted" : decision),
        ]);
        return true;
      });
      r.sendStatus(ok ? 204 : 409);
    });
  }
  api.get("/api/templates", async (_, r) =>
    r.json(
      (
        await db.query(
          "select id,label,subject,body,blocks,created from templates where tenant=$1 order by id desc",
          [r.locals.u.tenant],
        )
      ).rows,
    ),
  );
  api.post("/api/templates", async (req, r) => {
    const { label, subject, body } = req.body,
      u = r.locals.u;
    if (
      ![label, subject, body].every((v) => typeof v === "string" && v.trim()) ||
      subject.length > 180 ||
      label.length > 100 ||
      body.length > 20000 ||
      /[\r\n]/.test(subject)
    )
      return r.sendStatus(400);
    await db.transaction(async (t) => {
      await t.query(
        "insert into templates(tenant,label,subject,body,actor,blocks) values($1,$2,$3,$4,$5,$6)",
        [
          u.tenant,
          label.trim(),
          subject,
          body,
          u.id,
          JSON.stringify(req.body.blocks ?? null),
        ],
      );
      await t.query(
        "insert into audit(actor,action) values($1,'stored template version')",
        [u.id],
      );
    });
    r.sendStatus(204);
  });
  api.get("/api/drafts", async (_, r) => {
    const rows = await db.query(
      "select d.*,v.decision,v.comment,v.stages,v.first_comment,(v.first_reviewer=$2) already_reviewed,(d.last_editor=$2 or v.requester=$2) as own, (select count(*)::int from campaign_targets c where c.tenant=d.tenant and c.draft=d.id) eligible from drafts d left join campaign_reviews v on v.tenant=d.tenant and v.draft=d.id and v.revision=d.revision where d.tenant=$1 and ($3::boolean=false or (v.decision='pending' and v.first_reviewer is distinct from $2 and v.requester<>$2)) order by d.id desc",
      [r.locals.u.tenant, r.locals.u.id, r.locals.u.role === "reviewer"],
    );
    r.json(rows.rows);
  });
  api.post("/api/drafts", async (req, r) => {
    const { subject, body, bucket, id } = req.body;
    const u = r.locals.u;
    if (
      ![subject, body, bucket].every(
        (v) => typeof v === "string" && v.trim(),
      ) ||
      subject.length > 180 ||
      /[\r\n]/.test(subject) ||
      body.length > 20000
    )
      return r.sendStatus(400);
    const alt = req.body.alternative || null;
    if (
      alt !== null &&
      (typeof alt !== "string" ||
        !alt.trim() ||
        alt.trim() === subject.trim() ||
        alt.length > 180 ||
        /[\r\n]/.test(alt))
    )
      return r.sendStatus(400);
    const at = req.body.scheduled_at || null;
    if (
      at &&
      (typeof at !== "string" ||
        !at.endsWith("Z") ||
        !(Date.parse(at) > Date.now()))
    )
      return r.sendStatus(400);
    const ok = await db.transaction(async (t) => {
      const segment = req.body.segment_id ?? null;
      if (
        segment !== null &&
        (!Number.isInteger(segment) ||
          !(
            await t.query(
              "select id from segments where id=$1 and tenant=$2 and label=$3",
              [segment, u.tenant, bucket],
            )
          ).rows.length)
      )
        return false;
      const args = [subject, body, bucket, u.tenant, segment];
      const result = id
        ? await t.query(
            "update drafts set subject=$1,body=$2,bucket=$3,blocks=$10,alternative=$9,scheduled_at=$8,segment_id=$5,revision=revision+1 where tenant=$4 and id=$6 and revision=$7 and approved_by is null and not exists(select 1 from deliveries where draft=$6) returning id",
            [
              ...args,
              id,
              req.body.revision,
              at,
              alt,
              JSON.stringify(req.body.blocks ?? null),
            ],
          )
        : await t.query(
            "insert into drafts(subject,body,bucket,tenant,segment_id,scheduled_at,alternative,blocks) values($1,$2,$3,$4,$5,$6,$7,$8) returning id",
            [...args, at, alt, JSON.stringify(req.body.blocks ?? null)],
          );
      if (!result.rows.length) return false;
      await t.query("update drafts set last_editor=$1 where id=$2", [
        u.id,
        (result.rows[0] as any).id,
      ]);
      await t.query("insert into audit(actor,action) values($1,$2)", [
        u.id,
        "saved draft " + (result.rows[0] as any).id,
      ]);
      return true;
    });
    r.sendStatus(ok ? 204 : 409);
  });
}

import { validBlocks, plain } from "./blocks";
