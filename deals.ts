import type { Express } from "express";
import type { Database } from "./database";
export function deals(api: Express, db: Database) {
  api.get("/api/deals", async (_, r) => {
    const args = [r.locals.u.tenant];
    const pipelines = (
      await db.query(
        "select id,label,stages,currency from pipelines where tenant=$1 order by id",
        args,
      )
    ).rows;
    const records = (
      await db.query(
        "select d.*,c.email,c.blocked,u.email as assigned from deals d join contacts c on d.contact=c.id and c.tenant=d.tenant join users u on d.owner=u.id and u.tenant=d.tenant where d.tenant=$1 order by d.id desc",
        args,
      )
    ).rows;
    const history = (
      await db.query(
        "select h.*,u.email from deal_history h join users u on h.actor=u.id and h.tenant=u.tenant where h.tenant=$1 order by h.id desc limit 500",
        args,
      )
    ).rows;
    r.json({ pipelines, records, history, user: r.locals.u.id });
  });
  api.post("/api/pipelines", async (req, r) => {
    const { label, currency, stages } = req.body,
      u = r.locals.u;
    if (
      typeof label !== "string" ||
      !label.trim() ||
      label.length > 120 ||
      typeof currency !== "string" ||
      !/^[A-Z]{3}$/.test(currency) ||
      !Array.isArray(stages) ||
      !stages.length ||
      stages.length > 10 ||
      stages.some(
        (v) =>
          typeof v !== "string" || !v.trim() || v.trim() !== v || v.length > 50,
      ) ||
      new Set([...stages, "Won", "Lost"].map((v) => v.toLowerCase())).size !==
        stages.length + 2
    )
      return r.sendStatus(400);
    const ok = await db.transaction(async (t) => {
      const result = await t.query(
        "insert into pipelines(tenant,label,currency,stages) values($1,$2,$3,$4) on conflict do nothing returning id",
        [u.tenant, label.trim(), currency, [...stages, "Won", "Lost"]],
      );
      if (!result.rows.length) return false;
      await t.query("insert into audit(actor,action) values($1,$2)", [
        u.id,
        "created pipeline " + label,
      ]);
      return true;
    });
    r.sendStatus(ok ? 204 : 409);
  });
  api.post("/api/deals", async (req, r) => {
    const {
        title,
        amount,
        pipeline,
        contact,
        id,
        stage,
        note = "",
        revision,
      } = req.body,
      u = r.locals.u;
    if (
      !Number.isInteger(pipeline) ||
      typeof note !== "string" ||
      note.length > 2000 ||
      (id === undefined
        ? !Number.isInteger(contact) ||
          typeof title !== "string" ||
          !title.trim() ||
          title.length > 150 ||
          typeof amount !== "string" ||
          !/^\d{1,13}(\.\d{1,2})?$/.test(amount)
        : !Number.isInteger(id) ||
          !Number.isInteger(revision) ||
          typeof stage !== "string" ||
          (stage === "Lost" && !note.trim()))
    )
      return r.sendStatus(400);
    const ok = await db.transaction(async (t) => {
      const [p] = (
        await t.query<any>(
          "select stages from pipelines where tenant=$1 and id=$2",
          [u.tenant, pipeline],
        )
      ).rows;
      if (!p) return false;
      const next = id === undefined ? p.stages[0] : stage;
      if (!p.stages.includes(next)) return false;
      const changed =
        id === undefined
          ? await t.query<any>(
              "insert into deals(tenant,pipeline,contact,owner,title,amount,stage) select tenant,$2,id,$4,$5,$6,$7 from contacts where tenant=$1 and id=$3 and merged_into is null returning id",
              [u.tenant, pipeline, contact, u.id, title.trim(), amount, next],
            )
          : await t.query<any>(
              "update deals set stage=$1,revision=revision+1 where tenant=$2 and id=$3 and pipeline=$4 and revision=$5 and (owner=$6 or $7='admin') returning id",
              [next, u.tenant, id, pipeline, revision, u.id, u.role],
            );
      if (!changed.rows.length) return false;
      const deal = changed.rows[0].id;
      await t.query(
        "insert into deal_history(tenant,deal,actor,stage,note) values($1,$2,$3,$4,$5)",
        [u.tenant, deal, u.id, next, note.trim()],
      );
      await t.query("insert into audit(actor,action) values($1,$2)", [
        u.id,
        "deal " + deal + " stage " + next,
      ]);
      return true;
    });
    r.sendStatus(ok ? 204 : 409);
  });
}
