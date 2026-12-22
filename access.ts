import { requireReview } from "./policy";
import argon from "argon2";
import type { Express } from "express";
import type { Database } from "./database";
import { normalize } from "./audience";
export function access(api: Express, db: Database) {
  api.get("/api/review-policy", async (_, r) => {
    const [org] = (
      await db.query<any>(
        "select peer_review,review_stages from organizations where tenant=$1",
        [r.locals.u.tenant],
      )
    ).rows;
    r.json({
      required: org.peer_review || requireReview(),
      locked: requireReview(),
      stages: org.review_stages,
    });
  });
  api.post("/api/review-stages", async (req, r) => {
    const { stages } = req.body,
      u = r.locals.u;
    if (![1, 2].includes(stages)) return r.sendStatus(400);
    const ok = await db.transaction(async (t) => {
      const changed = await t.query(
        "update organizations set review_stages=$1 where tenant=$2 and review_stages<>$1 and (peer_review or $3) returning tenant",
        [stages, u.tenant, requireReview()],
      );
      if (!changed.rows.length) return false;
      await t.query("insert into audit(actor,action) values($1,$2)", [
        u.id,
        "Campaign approval stages " + stages,
      ]);
      return true;
    });
    r.sendStatus(ok ? 204 : 409);
  });
  api.post("/api/review-policy", async (req, r) => {
    const { required } = req.body,
      u = r.locals.u;
    if (typeof required !== "boolean") return r.sendStatus(400);
    if (requireReview()) return r.sendStatus(409);
    const ok = await db.transaction(async (t) => {
      const changed = await t.query(
        "update organizations set peer_review=$1 where tenant=$2 and peer_review<>$1 returning tenant",
        [required, u.tenant],
      );
      if (!changed.rows.length) return false;
      await t.query("insert into audit(actor,action) values($1,$2)", [
        u.id,
        "Independent campaign review " + (required ? "enabled" : "disabled"),
      ]);
      return true;
    });
    r.sendStatus(ok ? 204 : 409);
  });
  api.get("/api/departments", async (_, r) =>
    r.json(
      (
        await db.query(
          "select label,scope,territory from departments where tenant=$1 order by label",
          [r.locals.u.tenant],
        )
      ).rows,
    ),
  );
  api.post("/api/departments", async (req, r) => {
    const { label, scope, territory = "" } = req.body,
      u = r.locals.u;
    if (
      typeof territory !== "string" ||
      (territory && scope !== "audience") ||
      typeof label !== "string" ||
      !label.trim() ||
      label.length > 90 ||
      !["standard", "audience", "reports"].includes(scope)
    )
      return r.sendStatus(400);
    const ok = await db.transaction(async (t) => {
      const result = await t.query(
        "insert into departments(tenant,label,scope,territory) select $1,$2,$3,nullif($4,'') where $4='' or exists(select 1 from catalog where tenant=$1 and kind='territory' and code=$4) on conflict do nothing returning label",
        [u.tenant, label.trim(), scope, territory],
      );
      if (!result.rows.length) return false;
      await t.query("insert into audit(actor,action) values($1,$2)", [
        u.id,
        "created department " + label + " " + scope + " " + territory,
      ]);
      return true;
    });
    r.sendStatus(ok ? 204 : 409);
  });
  api.get("/api/team", async (_, r) =>
    r.json(
      (
        await db.query(
          "select id,email,role,department from users where tenant=$1 order by id",
          [r.locals.u.tenant],
        )
      ).rows,
    ),
  );
  api.post("/api/team", async (req, r) => {
    const { id, password, role } = req.body;
    const u = r.locals.u;
    if (!["viewer", "editor", "reviewer", "disabled"].includes(role))
      return r.sendStatus(400);
    const email = normalize(req.body.email);
    if (
      id === undefined &&
      (!email ||
        typeof password !== "string" ||
        password.length < 14 ||
        password.length > 128 ||
        role === "disabled")
    )
      return r.sendStatus(400);
    if (role === "reviewer" && req.body.department) return r.sendStatus(400);
    const secret = id === undefined ? await argon.hash(password) : null;
    const ok = await db.transaction(async (t) => {
      const dept = role === "reviewer" ? "" : req.body.department;
      if (dept !== undefined && typeof dept !== "string") return false;
      if (
        dept &&
        !(
          await t.query(
            "select label from departments where tenant=$1 and label=$2",
            [u.tenant, dept],
          )
        ).rows.length
      )
        return false;
      const [member] = (
        id === undefined
          ? await t.query<any>(
              "insert into users(tenant,email,secret,role) values($1,$2,$3,$4) on conflict do nothing returning id",
              [u.tenant, email, secret, role],
            )
          : await t.query<any>(
              "update users set role=$1 where tenant=$2 and id=$3 and role<>'admin' returning id",
              [role, u.tenant, id],
            )
      ).rows;
      if (!member) return false;
      if (dept !== undefined)
        await t.query(
          "update users set department=$1 where tenant=$2 and id=$3",
          [dept || null, u.tenant, member.id],
        );
      await t.query("delete from sessions where actor=$1", [member.id]);
      await t.query("insert into audit(actor,action) values($1,$2)", [
        u.id,
        "member " +
          member.id +
          " role " +
          role +
          (dept === undefined ? "" : " department " + (dept || "none")),
      ]);
      return true;
    });
    r.sendStatus(ok ? 204 : 409);
  });
  api.get("/api/audit", async (_, r) =>
    r.json(
      (
        await db.query(
          "select a.id,a.action,a.created,u.email from audit a join users u on u.id=a.actor where u.tenant=$1 order by a.id desc limit 100",
          [r.locals.u.tenant],
        )
      ).rows,
    ),
  );
  api.get("/api/history/:id", async (req, r) =>
    r.json(
      (
        await db.query(
          "select id,created,proof,blocked from consent_history where tenant=$1 and contact=$2 and ($3::text is null or exists(select 1 from contact_links where tenant=$1 and contact=$2 and kind='territory' and code=$3)) order by id desc",
          [r.locals.u.tenant, req.params.id, r.locals.u.territory],
        )
      ).rows,
    ),
  );
  api.post("/api/export", async (req, r) => {
    const u = r.locals.u;
    const data = await db.query<any>(
      "select email,name,bucket,proof,blocked,array_to_string(lists,'|') lists,array_to_string(tags,'|') tags from contacts where tenant=$1 order by id",
      [u.tenant],
    );
    await db.query("insert into audit(actor,action) values($1,$2)", [
      u.id,
      "exported contacts " + data.rows.length,
    ]);
    if (req.body.xlsx) return r.json({ rows: data.rows });
    const quote = (value: any) => {
      const s = String(value ?? "");
      return (
        '"' +
        (/^[\s]*[=+@-]/.test(s) ? "'" : "") +
        s.replaceAll('"', '""') +
        '"'
      );
    };
    r.json({
      csv: [
        "email,name,list,proof,blocked,lists,tags",
        ...data.rows.map((row) => Object.values(row).map(quote).join(",")),
      ].join("\r\n"),
    });
  });
}
