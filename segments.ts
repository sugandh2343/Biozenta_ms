import type { Express } from "express";
import type { Database } from "./database";
export function segments(api: Express, db: Database) {
  api.get("/api/segments", async (_, r) =>
    r.json(
      (
        await db.query(
          `select s.id,s.label,s.rules,s.bucket,s.domain,count(c.id)::int total,
count(c.id) filter(where not c.blocked and c.proof<>'')::int eligible
from segments s left join segment_matches m on m.tenant=s.tenant and m.segment=s.id left join contacts c on c.tenant=m.tenant and c.id=m.contact
where s.tenant=$1 group by s.id order by s.id desc`,
          [r.locals.u.tenant],
        )
      ).rows,
    ),
  );
  api.post("/api/segments", async (req, r) => {
    const u = r.locals.u;
    const { label, bucket, domain, rules } = req.body;
    if (
      ![label, bucket, domain].every(
        (x) => typeof x === "string" && x.length <= 200,
      ) ||
      !label.trim() ||
      (!bucket && !domain && !rules) ||
      (rules != null && !valid(rules)) ||
      (domain && !/^[a-z0-9.-]+$/i.test(domain))
    )
      return r.sendStatus(400);
    const ok = await db.transaction(async (t) => {
      const result = await t.query(
        "insert into segments(tenant,label,bucket,domain,rules) values($1,$2,$3,$4,$5) on conflict do nothing returning id",
        [
          u.tenant,
          label.trim(),
          bucket,
          domain.toLowerCase(),
          rules ? JSON.stringify(rules) : null,
        ],
      );
      if (!result.rows.length) return false;
      await t.query("insert into audit(actor,action) values($1,$2)", [
        u.id,
        "saved segment " + label,
      ]);
      return true;
    });
    r.sendStatus(ok ? 204 : 409);
  });
}

function valid(n: any, depth = 0): boolean {
  if (
    !n ||
    depth > 3 ||
    typeof n !== "object" ||
    (n.exclude !== undefined && typeof n.exclude !== "boolean")
  )
    return false;
  if (["all", "any"].includes(n.op))
    return (
      Array.isArray(n.children) &&
      n.children.length > 0 &&
      n.children.length <= 6 &&
      n.children.every((x: any) => valid(x, depth + 1))
    );
  return (
    ["name", "domain", "tag", "product", "territory", "list"].includes(n.op) &&
    typeof n.value === "string" &&
    !!n.value.trim() &&
    n.value.length <= 200
  );
}
