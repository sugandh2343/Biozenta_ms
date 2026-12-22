import express, { type Express } from "express";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Database } from "./database";
export function feedback(api: Express, db: Database) {
  api.post(
    "/hooks/delivery",
    express.raw({ type: "application/json", limit: "16kb" }),
    async (req, r) => {
      const key = process.env.BMC_FEEDBACK_KEY;
      if (!key || key.length < 32) return r.sendStatus(503);
      const time = req.get("x-event-time") || "",
        sig = req.get("x-event-signature") || "";
      if (
        !Buffer.isBuffer(req.body) ||
        !/^\d{13}$/.test(time) ||
        Math.abs(Date.now() - Number(time)) > 300000 ||
        !/^[0-9a-f]{64}$/.test(sig)
      )
        return r.sendStatus(401);
      const expected = createHmac("sha256", key)
        .update(time + ".")
        .update(req.body)
        .digest();
      if (!timingSafeEqual(expected, Buffer.from(sig, "hex")))
        return r.sendStatus(401);
      let b;
      try {
        b = JSON.parse(req.body.toString());
      } catch {
        return r.sendStatus(400);
      }
      if (
        !b ||
        typeof b.event !== "string" ||
        !b.event.length ||
        b.event.length > 180 ||
        typeof b.delivery !== "string" ||
        !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(b.delivery) ||
        ![
          "delivered",
          "hard_bounce",
          "soft_bounce",
          "complaint",
          "opened",
          "clicked",
          "unsubscribed",
        ].includes(b.kind)
      )
        return r.sendStatus(400);
      const ok = await db.transaction(async (t) => {
        const [d] = (
          await t.query<any>(
            "select tenant,contact from deliveries where id=$1 and status in ('accepted','submitting','unknown')",
            [b.delivery],
          )
        ).rows;
        if (!d) return false;
        const added = await t.query(
          "insert into provider_events(tenant,event_id,delivery,kind) values($1,$2,$3,$4) on conflict do nothing returning event_id",
          [d.tenant, b.event, b.delivery, b.kind],
        );
        if (
          added.rows.length &&
          ["hard_bounce", "complaint", "unsubscribed"].includes(b.kind)
        )
          await t.query(
            "update contacts set blocked=true where tenant=$1 and id=$2 and not blocked",
            [d.tenant, d.contact],
          );
        return true;
      });
      r.sendStatus(ok ? 204 : 404);
    },
  );
}
