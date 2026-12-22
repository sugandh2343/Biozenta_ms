import { filterResults } from "./report-data";
import { renderReport } from "./report-pdf";
import type { Express } from "express";
import type { Database } from "./database";
import nodemailer from "nodemailer";
import { normalize } from "./audience";
import { dispatch, reserve, format, type Transport } from "./dispatch";
export { unsubscribe } from "./unsubscribe";
export function configured(): Transport | undefined {
  const e = process.env,
    from = normalize(e.SMTP_FROM),
    base = e.PUBLIC_URL || "";
  const allow = new Set(
    e.PILOT_ALLOWLIST?.split(",").map(normalize).filter(Boolean),
  );
  if (
    !from ||
    e.VERIFIED_SENDER !== from ||
    !e.SMTP_USER ||
    !e.SMTP_PASS ||
    !e.SMTP_HOST ||
    !allow.size ||
    !/^https:\/\/[a-z0-9.-]+$/.test(base) ||
    e.PILOT_SEND !== "enabled"
  )
    return;
  const smtp = nodemailer.createTransport({
    host: e.SMTP_HOST,
    port: 465,
    secure: true,
    auth: { user: e.SMTP_USER, pass: e.SMTP_PASS },
  });
  return {
    from,
    base,
    allow,
    send: async (message) => (await smtp.sendMail(message)).accepted.length > 0,
  };
}
export function delivery(
  api: Express,
  db: Database,
  mail = configured(),
  automatic = true,
) {
  async function results(tenant: string) {
    const data = await db.query(
      `select to_char(max(a.approved_at) at time zone 'UTC','YYYY-MM-DD') approved,d.draft,d.variant,d.subject,count(distinct d.id)::int recipients,
count(distinct d.id) filter(where d.status='accepted')::int accepted,
count(distinct d.id) filter(where d.status='unknown')::int uncertain,
count(distinct d.id) filter(where e.kind='delivered')::int delivered,
count(distinct d.id) filter(where e.kind in ('hard_bounce','soft_bounce'))::int bounced,
count(distinct d.id) filter(where e.kind='opened')::int opened,
count(distinct d.id) filter(where e.kind='clicked')::int clicked
from deliveries d join drafts a on a.id=d.draft and a.tenant=d.tenant left join provider_events e on d.tenant=e.tenant and d.id=e.delivery
where d.tenant=$1 group by d.draft,d.variant,d.subject order by d.draft desc,d.variant`,
      [tenant],
    );
    return data.rows;
  }
  api.get("/api/reports", async (_, r) => {
    r.json(await results(r.locals.u.tenant));
  });
  api.post("/api/report-pdf", async (req, r) => {
    const { filter, from, to } = req.body,
      u = r.locals.u;
    if (
      typeof filter !== "string" ||
      filter.length > 500 ||
      ![from, to].every(
        (v) => typeof v === "string" && (!v || /^\d{4}-\d{2}-\d{2}$/.test(v)),
      ) ||
      (from && to && from > to)
    )
      return r.sendStatus(400);
    const selected = filterResults(await results(u.tenant), filter, from, to);
    if (!selected.length) return r.sendStatus(404);
    if (selected.length > 2000) return r.sendStatus(413);
    const pdf = await renderReport(selected).catch(() => undefined);
    if (!pdf) return r.sendStatus(503);
    await db.query("insert into audit(actor,action) values($1,$2)", [
      u.id,
      "Exported campaign PDF " + selected.length,
    ]);
    r.type("application/pdf").attachment("campaign-results.pdf").send(pdf);
  });
  api.get("/api/delivery", async (_, r) => {
    const args = [r.locals.u.tenant];
    r.json({
      ready: !!mail,
      requireReview:
        requireReview() ||
        (
          await db.query<any>(
            "select peer_review from organizations where tenant=$1",
            args,
          )
        ).rows[0]?.peer_review !== false,
      from: mail?.from,
      test: mail?.allow.has(r.locals.u.email),
      results: (
        await db.query(
          "select draft,status,count(*)::int total from deliveries where tenant=$1 group by draft,status",
          args,
        )
      ).rows,
      details: (
        await db.query(
          "select draft,recipient,status,attempts,reason,processed from deliveries where tenant=$1 order by processed desc nulls first limit 500",
          args,
        )
      ).rows,
    });
  });
  api.post("/api/pause", async (req, r) => {
    const u = r.locals.u,
      { id, paused } = req.body;
    if (typeof paused !== "boolean" || !Number.isInteger(id))
      return r.sendStatus(400);
    const ok = await db.transaction(async (t) => {
      const rows = await t.query(
        "update drafts set paused=$1 where tenant=$2 and id=$3 and approved_by is not null returning id",
        [paused, u.tenant, id],
      );
      if (!rows.rows.length) return false;
      await t.query("insert into audit(actor,action) values($1,$2)", [
        u.id,
        (paused ? "paused " : "resumed ") + id,
      ]);
      return true;
    });
    r.sendStatus(ok ? 204 : 404);
  });
  api.post("/api/test-mail", async (req, r) => {
    const u = r.locals.u;
    if (!mail || !mail.allow.has(u.email)) return r.sendStatus(403);
    const [d] = (
      await db.query<any>("select * from drafts where tenant=$1 and id=$2", [
        u.tenant,
        req.body.id,
      ])
    ).rows;
    if (!d) return r.sendStatus(404);
    await db.query("insert into audit(actor,action) values($1,$2)", [
      u.id,
      "test requested " + d.id,
    ]);
    if (!(await reserve(db, mail.from))) return r.sendStatus(429);
    try {
      const ok = await mail.send({
        from: mail.from,
        to: u.email,
        ...format(
          "[Test] " + d.subject,
          d.body.replaceAll("{{name}}", "there"),
          personalize(d.blocks, "there"),
        ),
      });
      r.sendStatus(ok ? 204 : 502);
    } catch {
      r.sendStatus(502);
    }
  });

  const targets =
    "select contact,email,name,proof from campaign_targets where tenant=$1 and draft=$2 and email=any($3::text[]) order by contact limit 25";
  function split(d: any, rows: any[]) {
    if (!d.alternative) return rows.map((x) => ({ ...x, variant: "Standard" }));
    const score = (id: number) =>
      createHash("sha256")
        .update(d.tenant + ":" + d.id + ":" + id)
        .digest("hex");
    return rows
      .slice()
      .sort((a, b) => score(a.contact).localeCompare(score(b.contact)))
      .map((c, i) => ({ ...c, variant: i % 2 ? "B" : "A" }));
  }
  const fingerprint = (d: any, rows: any[]) =>
    createHash("sha256")
      .update(
        JSON.stringify([
          d.id,
          d.revision,
          d.blocks,
          d.alternative,
          d.scheduled_at,
          d.subject,
          d.body,
          d.bucket,
          d.segment_id,
          mail?.from,
          rows,
        ]),
      )
      .digest("hex");
  api.post("/api/review", async (req, r) => {
    if (!mail) return r.sendStatus(503);
    const args = [r.locals.u.tenant, req.body.id];
    const [d] = (
      await db.query<any>(
        "select * from drafts where tenant=$1 and id=$2 and approved_by is null",
        args,
      )
    ).rows;
    if (!d) return r.sendStatus(409);
    const rows = (await db.query<any>(targets, [...args, [...mail.allow]]))
      .rows;
    r.json({
      digest: fingerprint(d, rows),
      scheduled: d.scheduled_at,
      emails: split(d, rows).map((x) =>
        d.alternative ? x.variant + " · " + x.email : x.email,
      ),
      alternative: d.alternative,
      subject: d.subject,
      body: d.body,
      from: mail.from,
    });
  });
  api.post("/api/queue", async (req, r) => {
    if (!mail) return r.sendStatus(503);
    const u = r.locals.u,
      { id, digest } = req.body;
    if (!Number.isInteger(id)) return r.sendStatus(400);
    const count = await db.transaction(async (t) => {
      const args = [u.tenant, id];
      const [d] = (
        await t.query<any>(
          "select * from drafts where tenant=$1 and id=$2 and approved_by is null for update",
          args,
        )
      ).rows;
      if (
        !d ||
        (d.scheduled_at && new Date(d.scheduled_at).getTime() <= Date.now())
      )
        return 0;
      const [policy] = (
        await t.query<any>(
          "select peer_review from organizations where tenant=$1 for share",
          [u.tenant],
        )
      ).rows;
      const [review] = (
        await t.query<any>(
          "select decision from campaign_reviews where tenant=$1 and draft=$2 and revision=$3",
          [...args, d.revision],
        )
      ).rows;
      if (
        (review && review.decision !== "approved") ||
        (!review &&
          (requireReview() ||
            policy?.peer_review !== false ||
            d.last_editor !== u.id))
      )
        return 0;
      const rows = (await t.query<any>(targets, [...args, [...mail.allow]]))
        .rows;
      if (
        (d.alternative && rows.length < 2) ||
        !rows.length ||
        fingerprint(d, rows) !== digest
      )
        return 0;
      for (const c of split(d, rows))
        await t.query(
          "insert into deliveries(tenant,draft,contact,subject,body,sender,recipient,due,variant,blocks) values($1,$2,$3,$4,$5,$6,$7,coalesce($8::timestamptz,now()),$9,$10)",
          [
            ...args,
            c.contact,
            c.variant === "B" ? d.alternative : d.subject,
            d.body.replaceAll("{{name}}", () => c.name || "there"),
            mail.from,
            c.email,
            d.scheduled_at,
            c.variant,
            JSON.stringify(personalize(d.blocks, c.name)),
          ],
        );
      await t.query(
        "update drafts set approved_at=now(),approved_by=$3 where tenant=$1 and id=$2",
        [...args, u.id],
      );
      await t.query("insert into audit(actor,action) values($1,$2)", [
        u.id,
        "approved " + id + " recipients " + rows.length + " snapshot " + digest,
      ]);
      return rows.length;
    });
    r.json({ count });
  });
  api.post("/api/cancel", async (req, r) => {
    const u = r.locals.u;
    const count = await db.transaction(async (t) => {
      const rows = await t.query(
        "update deliveries set status='cancelled',processed=now(),reason='Cancelled by administrator' where tenant=$1 and draft=$2 and status='queued' returning id",
        [u.tenant, req.body.id],
      );
      if (rows.rows.length)
        await t.query("insert into audit(actor,action) values($1,$2)", [
          u.id,
          "cancelled remaining recipients for draft " + req.body.id,
        ]);
      return rows.rows.length;
    });
    r.json({ count });
  });
  let active: Promise<void> | undefined;
  const timer =
    mail && automatic
      ? setInterval(() => {
          if (!active)
            active = dispatch(db, mail)
              .catch(() => console.error("Dispatch failed"))
              .finally(() => (active = undefined));
        }, 3000)
      : undefined;
  return async () => {
    clearInterval(timer);
    await active;
  };
}

import { createHash } from "node:crypto";

import { requireReview } from "./policy";

import { personalize } from "./blocks";
