import { parse } from "csv-parse/sync";
import type { Express } from "express";
import type { Database } from "./database";
export function normalize(value: unknown) {
  const email = String(value ?? "")
    .trim()
    .toLowerCase();
  return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) &&
    email.length <= 254
    ? email
    : "";
}
function labels(value: unknown) {
  return [
    ...new Set(
      String(value ?? "")
        .split("|")
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  ];
}
export function audience(api: Express, db: Database) {
  api.get("/api/contacts", async (_, r) =>
    r.json(
      (
        await db.query(
          "select id,email,name,bucket,proof,blocked,lists,tags,array(select l.kind||':'||l.code from contact_links l where l.tenant=contacts.tenant and l.contact=contacts.id and ($2::text is null or l.kind='product' or l.code=$2)) links from contacts where tenant=$1 and merged_into is null and ($2::text is null or exists(select 1 from contact_links where tenant=$1 and contact=contacts.id and kind='territory' and code=$2)) order by id desc",
          [r.locals.u.tenant, r.locals.u.territory],
        )
      ).rows,
    ),
  );
  api.post("/api/contacts", async (req, r) => {
    const { tenant, id } = r.locals.u;
    const b = req.body;
    let rows: any[];
    try {
      rows = b.csv
        ? parse(b.csv, {
            columns: (headers: string[]) => {
              if (
                !headers.includes("email") ||
                headers.length !== new Set(headers).size
              )
                throw Error("Invalid header");
              return headers;
            },
            bom: true,
            trim: true,
            skip_empty_lines: true,
          })
        : [b];
    } catch {
      return r.sendStatus(400);
    }
    if (!rows.length || rows.length > 1000) return r.sendStatus(400);
    const errors: number[] = [];
    await db.transaction(async (t) => {
      for (const [i, row] of rows.entries()) {
        const email = normalize(row.email);
        const blocked = ["true", "yes", "1"].includes(
          String(row.blocked).toLowerCase(),
        );
        const groups = labels(row.lists),
          tags = labels(row.tags);
        if (
          !email ||
          groups.length + tags.length > 100 ||
          [...groups, ...tags].some((x) => x.length > 200) ||
          (b.csv &&
            !["", "true", "yes", "1", "false", "no", "0", "undefined"].includes(
              String(row.blocked).toLowerCase(),
            ))
        ) {
          errors.push(i + 1);
          continue;
        }
        const result = await t.query(
          "insert into contacts(tenant,email,name,bucket,proof,lists,tags,blocked) values($1,$2,$3,$4,$5,$6,$7,$8) on conflict do nothing returning id",
          [
            tenant,
            email,
            String(row.name || ""),
            String(row.list || "General").trim() || "General",
            String(row.proof || "").trim(),
            groups,
            tags,
            blocked,
          ],
        );
        if (!result.rows.length) {
          if (blocked)
            await t.query(
              "update contacts set blocked=true where tenant=$1 and email=$2 and not blocked",
              [tenant, email],
            );
          errors.push(i + 1);
        }
      }
      await t.query("insert into audit(actor,action) values($1,$2)", [
        id,
        "contacts added " + (rows.length - errors.length),
      ]);
    });
    r.json({ added: rows.length - errors.length, errors });
  });
  api.post("/api/contact", async (req, r) => {
    const { tenant, id } = r.locals.u;
    const { name, list, proof, block, contact } = req.body;
    const groups = labels(req.body.lists),
      tags = labels(req.body.tags);
    if (
      groups.length + tags.length > 100 ||
      [...groups, ...tags].some((x) => x.length > 200) ||
      !Number.isInteger(contact) ||
      !String(list || "").trim()
    )
      return r.sendStatus(400);
    await db.transaction(async (t) => {
      const result = await t.query(
        "update contacts set name=$1,bucket=$2,proof=$3,blocked=blocked or $4,lists=coalesce($7::text[],lists),tags=coalesce($8::text[],tags) where tenant=$5 and id=$6 and merged_into is null and ($9::text is null or exists(select 1 from contact_links where tenant=$5 and contact=$6 and kind='territory' and code=$9)) returning id",
        [
          String(name || ""),
          String(list).trim(),
          String(proof || "").trim(),
          block === true,
          tenant,
          contact,
          req.body.lists === undefined ? null : groups,
          req.body.tags === undefined ? null : tags,
          r.locals.u.territory,
        ],
      );
      if (!result.rows.length) return r.sendStatus(404);
      await t.query("insert into audit(actor,action) values($1,$2)", [
        id,
        "contact " + contact + (block ? " suppressed" : " edited"),
      ]);
    });
    if (!r.headersSent) r.sendStatus(204);
  });
}
