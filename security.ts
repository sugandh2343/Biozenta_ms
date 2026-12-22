import { TOTP, Secret } from "otpauth";
import {
  randomBytes,
  createCipheriv,
  createDecipheriv,
  createHash,
} from "node:crypto";
import argon from "argon2";
import type { Database } from "./database";
import type { Express } from "express";
const key = () => Buffer.from(process.env.BMC_MFA_KEY || "", "hex");
const hash = (v: string) => createHash("sha256").update(v).digest("hex");
function seal(seed: string, id: number) {
  const iv = randomBytes(12),
    c = createCipheriv("aes-256-gcm", key(), iv);
  c.setAAD(Buffer.from(String(id)));
  const data = Buffer.concat([c.update(seed), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString("base64");
}
function step(blob: string, id: number, token: string) {
  const b = Buffer.from(blob, "base64"),
    c = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
  c.setAuthTag(b.subarray(12, 28));
  c.setAAD(Buffer.from(String(id)));
  const seed = Buffer.concat([c.update(b.subarray(28)), c.final()]).toString();
  const timestamp = Date.now();
  const delta = new TOTP({ secret: seed }).validate({
    token,
    timestamp,
    window: 1,
  });
  return delta === null ? null : Math.floor(timestamp / 30000) + delta;
}
export async function factor(db: Database, u: any, token: unknown) {
  if (!u.mfa) return true;
  if (typeof token !== "string" || !/^\d{6}$/.test(token)) return false;
  const n = step(u.mfa, u.id, token);
  return (
    n !== null &&
    (
      await db.query(
        "update users set last_step=$1 where id=$2 and last_step<$1 and mfa=$3 returning id",
        [n, u.id, u.mfa],
      )
    ).rows.length === 1
  );
}
export function recovery(api: Express, db: Database) {
  api.post("/api/recover", async (req, r) => {
    const { email, code, password } = req.body;
    if (
      typeof code !== "string" ||
      code.length !== 48 ||
      typeof password !== "string" ||
      password.length < 14 ||
      password.length > 128
    )
      return r.sendStatus(400);
    const ok = await db.transaction(async (t) => {
      const [user] = (
        await t.query<any>(
          "select id from users where email=$1 and recovery=$2 and role<>'disabled' for update",
          [String(email).toLowerCase(), hash(code)],
        )
      ).rows;
      if (!user) return false;
      await t.query(
        "update users set secret=$1,recovery=null,mfa=null,pending=null,last_step=0 where id=$2",
        [await argon.hash(password), user.id],
      );
      await t.query("delete from sessions where actor=$1", [user.id]);
      await t.query(
        "insert into audit(actor,action) values($1,'account recovered')",
        [user.id],
      );
      return true;
    });
    r.sendStatus(ok ? 204 : 403);
  });
}
export function security(api: Express, db: Database) {
  api.get("/api/security", async (_, r) => {
    const [info] = (
      await db.query<any>(
        "select mfa is not null enabled,recovery is not null backed from users where id=$1",
        [r.locals.u.id],
      )
    ).rows;
    r.json({ ...info, available: key().length === 32 });
  });
  api.post("/api/security", async (req, r) => {
    const { id } = r.locals.u;
    const { password, action, token } = req.body;
    const [user] = (
      await db.query<any>("select * from users where id=$1", [id])
    ).rows;
    if (
      typeof password !== "string" ||
      !(await argon.verify(user.secret, password))
    )
      return r.sendStatus(403);
    if (action === "begin" && !user.mfa && key().length === 32) {
      const seed = new Secret({ size: 20 }).base32;
      await db.query(
        "update users set pending=$1,pending_until=now()+interval '10 minutes' where id=$2",
        [seal(seed, id), id],
      );
      return r.json({ seed });
    }
    if (
      action === "confirm" &&
      user.pending &&
      !user.mfa &&
      typeof token === "string"
    ) {
      const n = step(user.pending, id, token);
      if (n === null) return r.sendStatus(400);
      const code = randomBytes(24).toString("hex");
      const ok = await db.transaction(async (t) => {
        const changed = await t.query(
          "update users set mfa=pending,pending=null,last_step=$1,recovery=$2 where id=$3 and pending=$4 and pending_until>now() and mfa is null returning id",
          [n, hash(code), id, user.pending],
        );
        if (!changed.rows.length) return false;
        await t.query("delete from sessions where actor=$1 and hash<>$2", [
          id,
          r.locals.hash,
        ]);
        await t.query(
          "insert into audit(actor,action) values($1,'authenticator enabled')",
          [id],
        );
        return true;
      });
      if (ok) return r.json({ code });
    }
    r.sendStatus(400);
  });
}
