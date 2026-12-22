import "reflect-metadata";
import { business } from "./business";
import { graphRoutes } from "./graph";
import { integrationStatus } from "./integration-status";
import { assetRoutes } from "./assets";
import { NestFactory } from "@nestjs/core";
import { Module } from "@nestjs/common";
import { database, type Database } from "./database";
import { randomBytes, createHash } from "node:crypto";
import argon from "argon2";
import express, { type Express } from "express";
import helmet from "helmet";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { RequestListener } from "node:http";
@Module({})
class App {}
const env = process.env;
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
export async function start(
  dir = process.env.BMC_DATABASE_URL || "./.data",
  port = 3100,
  fixture?: (db: Database) => Promise<void>,
  testTransport?: import("./dispatch").Transport,
  channelTest?: ChannelGateway,
  aiTest?: Assistant,
  attachHandler?: (handler: RequestListener) => void,
) {
  if (requireMfa() && !/^[0-9a-f]{64}$/i.test(env.BMC_MFA_KEY || ""))
    throw Error("Mandatory MFA requires BMC_MFA_KEY");
  const db = database(dir);
  const q = async (sql: string, ...values: any[]) =>
    (await db.query<any>(sql, values)).rows;
  const native = dir.startsWith("postgresql://");
  await migrate(db);
  if (!native) await db.exec(readFileSync("recovery.sql", "utf8"));
  if (!(await q("select id from users limit 1")).length) {
    if (
      !env.ADMIN_EMAIL ||
      !env.ADMIN_PASSWORD ||
      env.ADMIN_PASSWORD.length < 14
    )
      throw Error("Set ADMIN_EMAIL and ADMIN_PASSWORD (14+ characters)");
    await q(
      "insert into users(email,secret) values($1,$2)",
      env.ADMIN_EMAIL.toLowerCase(),
      await argon.hash(env.ADMIN_PASSWORD),
    );
  }
  await q(
    "insert into organizations(tenant) select distinct tenant from users on conflict do nothing",
  );
  await fixture?.(db);
  const app = await NestFactory.create(App, {
    logger: false,
    bodyParser: false,
  });
  const api: Express = app.getHttpAdapter().getInstance();
  const assetRoot = resolve(process.env.BMC_ASSET_DIR || "dist");
  api.use(helmet());
  api.use("/assets", express.static(resolve(assetRoot, "assets"), { index: false }));
  api.get("/", (_, res) => res.sendFile(resolve(assetRoot, "index.html")));
  api.get("/capture.css", (_, res) => res.sendFile(resolve(assetRoot, "capture.css")));
  api.get("/ready", async (_, res) => {
    res.set("Cache-Control", "no-store");
    try {
      await db.query("select tenant from organizations limit 1");
      res.sendStatus(204);
    } catch {
      res.sendStatus(503);
    }
  });
  feedback(api, db);
  api.use(express.json({ limit: "1mb" }));

  const transport = testTransport ?? configured();
  confirmations(api, db);
  capture(api, db, transport);
  unsubscribe(api, db);
  const origin = process.env.BMC_ORIGIN || "http://127.0.0.1:" + port;
  const publicUrl = new URL(origin);
  if(publicUrl.origin!==origin || (publicUrl.protocol!=="https:" && origin!=="http://127.0.0.1:"+port))
    throw Error("BMC_ORIGIN must be an HTTPS origin or the local test origin");
  api.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (
      req.method !== "GET" &&
      (req.headers.origin !== origin || !req.is("application/json"))
    )
      return res.sendStatus(403);
    next();
  });
  recovery(api, db);
  const attempts = new Map<string, number>();
  let reset = 0;
  api.post("/api/login", async (req, res) => {
    if (Date.now() > reset) {
      attempts.clear();
      reset = Date.now() + 60000;
    }
    const email = String(req.body.email).toLowerCase();
    if (email.length > 254) return res.sendStatus(400);
    for (const [key, max] of [
      ["ip:" + req.ip, 60],
      ["account:" + email, 10],
    ] as const) {
      const count = (attempts.get(key) ?? 0) + 1;
      attempts.set(key, count);
      if (count > max) return res.sendStatus(429);
    }
    const [u] = await q(
      "select * from users where email=$1",
      String(req.body.email).toLowerCase(),
    );
    if (
      !u ||
      u.role === "disabled" ||
      !(await argon.verify(u.secret, String(req.body.password)))
    )
      return res.sendStatus(401);
    if (!(await factor(db, u, req.body.token))) return res.sendStatus(401);
    const token = randomBytes(32).toString("hex");
    await q(
      "insert into sessions values($1,$2,now()+interval '8 hours')",
      digest(token),
      u.id,
    );
    await q("insert into audit(actor,action) values($1,'login')", u.id);
    res
      .cookie("sid", token, {
        httpOnly: true,
        sameSite: "strict",
        secure: publicUrl.protocol === "https:",
        maxAge: 28800000,
      })
      .sendStatus(204);
  });
  api.use("/api", async (req, res, next) => {
    const hash = digest(
      req.headers.cookie?.match(/(?:^|; )sid=([a-f0-9]{64})/)?.[1] || "",
    );
    const [u] = await q(
      "select u.id,u.email,u.mfa is not null as enrolled,u.tenant,u.role,u.department,d.territory,case when u.department is null then 'standard' else coalesce(d.scope,'none') end scope from users u left join departments d on d.tenant=u.tenant and d.label=u.department join sessions s on u.id=s.actor where s.hash=$1 and expires>now()",
      hash,
    );
    if (!u || !["admin", "editor", "viewer", "reviewer"].includes(u.role))
      return res.sendStatus(401);
    u.needsMfa = requireMfa() && !u.enrolled;
    const account = ["/me", "/security", "/logout"].includes(req.path);
    if (u.needsMfa && !account) return res.sendStatus(403);
    if (u.territory) {
      u.scope = "territory";
      if (
        !account &&
        !(
          req.method === "GET" && /^\/(contacts|history\/\d+)$/.test(req.path)
        ) &&
        !(
          req.method === "POST" &&
          req.path === "/contact" &&
          u.role === "editor"
        )
      )
        return res.sendStatus(403);
    } else if (u.role === "reviewer") {
      if (
        !account &&
        !(
          u.scope === "standard" &&
          ((req.method === "GET" &&
            ["/drafts", "/channels", "/assets"].includes(req.path)) ||
            (req.method === "POST" &&
              (req.path === "/decide" || req.path === "/asset-decision" ||
                (req.path === "/channels" && req.body.action === "approve"))))
        )
      )
        return res.sendStatus(403);
    } else if (u.role !== "admin") {
      if (
        !["/me", "/security", "/logout"].includes(req.path) &&
        u.scope !== "standard"
      ) {
        const allowed =
          u.scope === "reports"
            ? req.method === "GET" &&
              ["/reports", "/overview"].includes(req.path)
            : u.scope === "audience" &&
              /^\/(contacts|contact|catalog|link|segments|history\/\d+)$/.test(
                req.path,
              );
        if (!allowed) return res.sendStatus(403);
      }
      const read =
        req.method === "GET" &&
        /^\/(me|security|deals|reports|catalog|followups|templates|overview|contacts|segments|drafts|delivery|history\/\d+)$/.test(
          req.path,
        );
      const write =
        req.method === "POST" &&
        (req.path === "/security" ||
          req.path === "/logout" ||
          (u.role === "editor" &&
            [
              "/deals",
              "/submit",
              "/link",
              "/followups",
              "/contacts",
              "/contact",
              "/segments",
              "/templates",
              "/drafts",
            ].includes(req.path)));
      if (!read && !write) return res.sendStatus(403);
    }
    res.locals = { u, hash };
    next();
  });
  api.get("/api/me", (_, r) => r.json({...r.locals.u,demonstration:process.env.BMC_DEMONSTRATION==="true"}));
  api.post("/api/logout", async (_, r) => {
    await q("delete from sessions where hash=$1", r.locals.hash);
    await q(
      "insert into audit(actor,action) values($1,'logout')",
      r.locals.u.id,
    );
    r.clearCookie("sid").sendStatus(204);
  });

  segments(api, db);

  api.get("/api/overview", async (_, r) => {
    const args = [r.locals.u.tenant];
    const [org] = await q(
      "select name from organizations where tenant=$1",
      ...args,
    );
    const [audience] = await q(
      "select count(*)::int total,count(*) filter(where blocked)::int suppressed,count(*) filter(where not blocked and proof<>'')::int eligible from contacts where tenant=$1 and merged_into is null",
      ...args,
    );
    const outcomes = await q(
      "select status,count(*)::int total from deliveries where tenant=$1 group by status order by status",
      ...args,
    );
    const latest = await q(
      "select id,subject,approved_at,paused from drafts where tenant=$1 order by id desc limit 5",
      ...args,
    );
    const feedbackRows = await q(
      "select e.kind,d.draft,d.subject,count(distinct e.delivery)::int total from provider_events e join deliveries d on d.id=e.delivery and d.tenant=e.tenant where e.tenant=$1 group by e.kind,d.draft,d.subject order by d.draft desc,e.kind",
      ...args,
    );
    const sales = await q(
      "select p.label,p.currency,d.stage,count(*)::int deals,sum(d.amount)::text amount from deals d join pipelines p on d.pipeline=p.id and d.tenant=p.tenant where d.tenant=$1 group by p.id,p.label,p.currency,d.stage order by p.id,d.stage",
      ...args,
    );
    const response = await q(
      "select d.channel,m.status,count(*)::int total from channel_requests m join destinations d on d.id=m.destination and d.tenant=m.tenant where m.tenant=$1 group by d.channel,m.status",
      ...args,
    );
    const activity = r.locals.u.role === "admin" ? await q(
      "select a.id,a.action,a.created from audit a join users u on u.id=a.actor where u.tenant=$1 order by a.id desc limit 50",
      ...args,
    ) : [];
    r.json({ org, audience, outcomes, latest, feedbackRows, sales, response, activity });
  });
  api.post("/api/organization", async (req, r) => {
    const name = req.body.name;
    if (typeof name !== "string" || !name.trim() || name.length > 120)
      return r.sendStatus(400);
    await db.transaction(async (t) => {
      await t.query("update organizations set name=$1 where tenant=$2", [
        name.trim(),
        r.locals.u.tenant,
      ]);
      await t.query(
        "insert into audit(actor,action) values($1,'organization renamed')",
        [r.locals.u.id],
      );
    });
    r.sendStatus(204);
  });
  insights(api, db, aiTest ?? configuredAI());
  security(api, db);
  merges(api, db);
  channels(api, db, channelTest ?? channelGateway());
  deals(api, db);
  forms(api, db, transport);
  catalog(api, db);
  business(api, db);
  graphRoutes(api, db);
  integrationStatus(api);
  assetRoutes(api,db);
  access(api, db);
  audience(api, db);
  campaigns(api, db);
  const stopRuns = workflow(api, db);
  const shutdown = delivery(api, db, transport, !testTransport && !native);
  api.use((err: any, _req: any, res: any, _next: any) =>
    res.sendStatus(err.status === 413 ? 413 : 500),
  );
  if (attachHandler) {
    await app.init();
    attachHandler((req, res) => api(req as any, res as any));
  } else {
    await app.listen(port, "127.0.0.1");
  }
  return async () => {
    await stopRuns();
    await shutdown();
    await app.close();
    await db.close();
  };
}

import { audience } from "./audience";

import { campaigns } from "./campaign";
import { delivery, unsubscribe } from "./delivery";

import { access } from "./access";

import { segments } from "./segments";

import { security, recovery, factor } from "./security";

import { feedback } from "./feedback";

import { migrate } from "./migrate";

import { workflow } from "./workflow";

import { catalog } from "./catalog";

import { capture, forms } from "./forms";

import { requireMfa } from "./policy";

import { configured } from "./delivery";
import { confirmations, merges } from "./provenance";

import { deals } from "./deals";

import { channels, channelGateway, type ChannelGateway } from "./channels";

import { insights, configuredAI, type Assistant } from "./insights";
