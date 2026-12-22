import type { Express } from "express";
import type { Database } from "./database";
export function catalog(api: Express, db: Database) {
  api.get("/api/catalog", async (_, r) =>
    r.json(
      (
        await db.query(
          "select a.*,array(select contact from contact_links l where l.tenant=a.tenant and l.kind=a.kind and l.code=a.code) members from catalog a where tenant=$1 order by kind,label",
          [r.locals.u.tenant],
        )
      ).rows,
    ),
  );
  api.post("/api/catalog", async (req, r) => {
    const { label, kind, code } = req.body,
      u = r.locals.u;
    if (
      typeof label !== "string" ||
      !label.trim() ||
      label.length > 150 ||
      !["product", "territory"].includes(kind) ||
      typeof code !== "string" ||
      !/^[a-z0-9_-]{1,40}$/i.test(code)
    )
      return r.sendStatus(400);
    const ok = await db.transaction(async (t) => {
      const rows = await t.query(
        "insert into catalog(tenant,kind,code,label) values($1,$2,$3,$4) on conflict do nothing returning code",
        [u.tenant, kind, code.toUpperCase(), label.trim()],
      );
      if (!rows.rows.length) return false;
      await t.query("insert into audit(actor,action) values($1,$2)", [
        u.id,
        "created " + kind + " " + code,
      ]);
      return true;
    });
    r.sendStatus(ok ? 204 : 409);
  });
  api.post("/api/link", async (req, r) => {
    const { contact, kind, code, remove } = req.body,
      u = r.locals.u;
    if (
      !Number.isInteger(contact) ||
      typeof remove !== "boolean" ||
      typeof code !== "string" ||
      !["product", "territory"].includes(kind)
    )
      return r.sendStatus(400);
    const ok = await db.transaction(async (t) => {
      const result = await t.query(
        remove
          ? "delete from contact_links where tenant=$1 and contact=$2 and kind=$3 and code=$4 returning code"
          : "insert into contact_links(tenant,contact,kind,code) select a.tenant,c.id,a.kind,a.code from catalog a join contacts c on a.tenant=c.tenant where a.tenant=$1 and c.id=$2 and a.kind=$3 and a.code=$4 on conflict do nothing returning code",
        [u.tenant, contact, kind, code],
      );
      if (!result.rows.length) return false;
      await t.query("insert into audit(actor,action) values($1,$2)", [
        u.id,
        (remove ? "unlinked " : "linked ") + contact + " " + kind + " " + code,
      ]);
      return true;
    });
    r.sendStatus(ok ? 204 : 409);
  });
}
