import type { Database } from "./database";
import argon from "argon2";
export async function provision(
  db: Database,
  name: string,
  email: string,
  password: string,
) {
  name = name.trim();
  email = email.trim().toLowerCase();
  if (
    !name ||
    name.length > 120 ||
    !/^\S+@[^@\s]+\.[^@\s]+$/.test(email) ||
    email.length > 254 ||
    password.trim().length < 14 ||
    password.length > 256
  )
    throw Error("Invalid organization or administrator");
  const secret = await argon.hash(password);
  return db.transaction(async (t) => {
    const [u] = (
      await t.query<{ id: number; tenant: string }>(
        "insert into users(email,secret,role) values($1,$2,'admin') returning id,tenant",
        [email, secret],
      )
    ).rows;
    await t.query("insert into organizations(tenant,name) values($1,$2)", [
      u.tenant,
      name,
    ]);
    await t.query(
      "insert into audit(actor,action) values($1,'Operator provisioned organization')",
      [u.id],
    );
    return u.tenant;
  });
}
export async function syncProducts(
  db: Database,
  tenant: string,
  rows: unknown,
) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 1000)
    throw Error("Invalid batch");
  const seen = new Set<string>();
  for (const item of rows) {
    if (
      typeof item?.code !== "string" ||
      !/^[A-Z0-9_-]{1,40}$/.test(item.code) ||
      seen.has(item.code) ||
      typeof item.label !== "string" ||
      !item.label.trim() ||
      item.label.length > 100 ||
      !Number.isSafeInteger(item.revision) ||
      item.revision < 1
    )
      throw Error("Invalid product");
    seen.add(item.code);
  }
  return db.transaction(async (t) => {
    const [org] = (
      await t.query(
        "select tenant from organizations where tenant=$1 for update",
        [tenant],
      )
    ).rows;
    if (!org) throw Error("Missing organization");
    let changed = 0;
    for (const { code, label, revision } of rows) {
      const [prior] = (
        await t.query<{ erp_revision: string | null; label: string }>(
          "select erp_revision,label from catalog where tenant=$1 and kind='product' and code=$2 for update",
          [tenant, code],
        )
      ).rows;
      if (prior) {
        if (!prior.erp_revision || revision < Number(prior.erp_revision))
          throw Error("Local or newer record");
        if (revision === Number(prior.erp_revision)) {
          if (label.trim() !== prior.label) throw Error("Revision conflict");
          continue;
        }
        await t.query(
          "update catalog set label=$3,erp_revision=$4 where tenant=$1 and kind='product' and code=$2",
          [tenant, code, label.trim(), revision],
        );
      } else
        await t.query(
          "insert into catalog(tenant,kind,code,label,erp_revision) values($1,'product',$2,$3,$4)",
          [tenant, code, label.trim(), revision],
        );
      changed++;
    }
    await t.query(
      "insert into operator_events(tenant,received,changed) values($1,$2,$3)",
      [tenant, rows.length, changed],
    );
    return changed;
  });
}
