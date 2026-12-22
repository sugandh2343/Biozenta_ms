import type { Database } from "./database";
import type { Express } from "express";
import { randomBytes, createHash } from "node:crypto";
import { type Transport, reserve } from "./dispatch";
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export function confirmations(api: Express, db: Database) {
  api.get("/confirm/:token", (_, r) =>
    r
      .set("Cache-Control", "no-store")
      .type("html")
      .send(
        '<form method="post"><button>Confirm marketing email subscription</button></form>',
      ),
  );
  api.post("/confirm/:token", async (req, r) => {
    const ok = await db.transaction(async (t) => {
      const [s] = (
        await t.query<any>(
          `select s.id,s.contact,s.tenant,f.notice from confirmations v join submissions s on s.id=v.submission join lead_forms f on f.id=s.form and f.tenant=s.tenant where v.token_hash=$1 and v.expires>now() and v.confirmed is null and s.consented and f.active for update of v`,
          [digest(req.params.token)],
        )
      ).rows;
      if (!s) return false;
      const result = await t.query(
        "update contacts set proof=$1 where tenant=$2 and id=$3 and not blocked and proof='' and merged_into is null returning id",
        [
          "Confirmed form submission " + s.id + " · " + s.notice,
          s.tenant,
          s.contact,
        ],
      );
      if (!result.rows.length) return false;
      await t.query(
        "update confirmations set confirmed=now() where submission=$1",
        [s.id],
      );
      return true;
    });
    r.status(ok ? 200 : 410).send(
      ok ? "Subscription confirmed." : "Confirmation unavailable.",
    );
  });
}
export async function invite(
  db: Database,
  mail: Transport | undefined,
  submission: number,
  email: string,
) {
  if (!mail?.allow.has(email)) return false;
  const token = randomBytes(32).toString("hex");
  const inserted = await db.query(
    "insert into confirmations(submission,token_hash,expires) select s.id,$2,now()+interval '24 hours' from submissions s join contacts c on c.tenant=s.tenant and c.id=s.contact where s.id=$1 and s.consented and c.email=$3 and not c.blocked and c.proof='' and c.merged_into is null and exists(select 1 from lead_forms where id=s.form and tenant=s.tenant and active) on conflict(submission) do update set token_hash=excluded.token_hash,expires=excluded.expires where confirmations.confirmed is null and confirmations.expires<=now() returning submission",
    [submission, digest(token), email],
  );
  if (!inserted.rows.length || !(await reserve(db, mail.from))) return false;
  await mail.send({
    from: mail.from,
    to: email,
    subject: "Confirm your email subscription",
    text:
      "Confirm your request within 24 hours. Ignore this email if you did not request it.\n" +
      mail.base +
      "/confirm/" +
      token,
  });
  return true;
}
export function merges(api: Express, db: Database) {
  api.post("/api/merge", async (req, r) => {
    const { tenant, id } = r.locals.u,
      { source, target, reason } = req.body;
    if (
      !Number.isInteger(source) ||
      !Number.isInteger(target) ||
      source === target ||
      typeof reason !== "string" ||
      !reason.trim() ||
      reason.length > 300
    )
      return r.sendStatus(400);
    const ok = await db.transaction(async (t) => {
      const pair = (
        await t.query<any>(
          "select * from contacts where tenant=$1 and id in ($2,$3) and merged_into is null order by id for update",
          [tenant, source, target],
        )
      ).rows;
      if (pair.length !== 2) return false;
      const a = pair.find((c) => c.id === source),
        b = pair.find((c) => c.id === target);
      const lists = [...new Set([...a.lists, ...b.lists, a.bucket])].filter(
          (v) => v !== b.bucket,
        ),
        tags = [...new Set([...a.tags, ...b.tags])];
      if (lists.length + tags.length > 100) return false;
      await t.query(
        "update contacts set blocked=true,merged_into=$2 where id=$1",
        [source, target],
      );
      await t.query(
        "update contacts set blocked=blocked or $1,lists=$2,tags=$3 where id=$4",
        [a.blocked, lists, tags, target],
      );
      await t.query(
        "insert into contact_links(tenant,contact,kind,code) select tenant,$2,kind,code from contact_links where tenant=$3 and contact=$1 on conflict do nothing",
        [source, target, tenant],
      );
      await t.query(
        "delete from contact_links where tenant=$1 and contact=$2",
        [tenant, source],
      );
      await t.query(
        "insert into contact_merges(tenant,source,target,actor,reason) values($1,$2,$3,$4,$5)",
        [tenant, source, target, id, reason.trim()],
      );
      await t.query("insert into audit(actor,action) values($1,$2)", [
        id,
        "merged " + source + " into " + target + " · " + reason.trim(),
      ]);
      return true;
    });
    r.sendStatus(ok ? 204 : 409);
  });
}
