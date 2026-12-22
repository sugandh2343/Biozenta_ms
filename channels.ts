import type { Database } from "./database";
import type { Express } from "express";
export type ChannelGateway = (request: {
  id: string;
  channel: string;
  address: string;
  template: string;
  parameters: string[];
}) => Promise<string>;
export function channelGateway(): ChannelGateway | undefined {
  const url = process.env.BMC_CHANNEL_ENDPOINT,
    key = process.env.BMC_CHANNEL_TOKEN;
  if (
    process.env.BMC_CHANNEL_ENABLE !== "true" ||
    !key ||
    key.length < 32 ||
    !url ||
    !url.startsWith("https://")
  )
    return;
  const allow = new Set(
    process.env.BMC_CHANNEL_ALLOWLIST?.split(",").map((x) => x.trim()),
  );
  const templates = new Set(
    process.env.BMC_CHANNEL_TEMPLATES?.split(",").map((x) => x.trim()),
  );
  return gatewayClient(url, key, allow, templates);
}
export function gatewayClient(
  url: string,
  key: string,
  allow: Set<string>,
  templates: Set<string>,
): ChannelGateway {
  return async (message) => {
    if (
      !allow.has(message.address) ||
      !templates.has(message.channel + ":" + message.template)
    )
      throw Error("Unapproved destination or template");
    const response = await fetch(url, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        "Idempotency-Key": message.id,
      },
      body: JSON.stringify(message),
    });
    if (!response.ok) throw Error("Unconfirmed");
    const result = await response.json();
    if (
      result.accepted !== true ||
      typeof result.id !== "string" ||
      !result.id ||
      result.id.length > 250
    )
      throw Error("No receipt");
    return result.id;
  };
}
export function channels(api: Express, db: Database, gateway?: ChannelGateway) {
  api.get("/api/channels", async (_, r) => {
    const u = r.locals.u,
      args = [u.tenant];
    const destinations = (
      await db.query(
        "select d.id,d.contact,d.channel,d.revoked,c.email,c.blocked,right(d.address,4) ending from destinations d join contacts c on d.contact=c.id and d.tenant=c.tenant where d.tenant=$1 order by c.email",
        args,
      )
    ).rows;
    const requests = (
      await db.query(
        "select m.id,m.status,m.template,m.author,m.parameters,m.created,d.channel,right(d.address,4) ending,c.email from channel_requests m join destinations d on m.destination=d.id and m.tenant=d.tenant join contacts c on c.id=d.contact and c.tenant=d.tenant where m.tenant=$1 order by m.created desc limit 200",
        args,
      )
    ).rows;
    r.json({
      destinations: u.role === "reviewer" ? [] : destinations,
      requests:
        u.role === "reviewer"
          ? requests
              .filter((x: any) => x.status === "pending")
              .map((x: any) => ({ ...x, email: undefined, ending: undefined }))
          : requests,
      ready: !!gateway,
      user: u.id,
    });
  });
  api.post("/api/channels", async (req, r) => {
    const u = r.locals.u,
      {
        action,
        contact,
        channel,
        address,
        proof,
        destination,
        template,
        parameters,
        id,
      } = req.body;
    if (
      ![
        "register",
        "revoke",
        "prepare",
        "cancel",
        "approve",
        "submit",
      ].includes(action)
    )
      return r.sendStatus(400);
    if (
      action === "register" &&
      (!Number.isInteger(contact) ||
        !["sms", "whatsapp", "push"].includes(channel) ||
        typeof address !== "string" ||
        !(
          channel === "push"
            ? /^[a-zA-Z0-9_:.=-]{16,512}$/
            : /^\+[1-9]\d{7,14}$/
        ).test(address) ||
        typeof proof !== "string" ||
        !proof.trim() ||
        proof.length > 500)
    )
      return r.sendStatus(400);
    if (
      action === "prepare" &&
      (typeof template !== "string" ||
        !/^[a-zA-Z0-9_.-]{1,120}$/.test(template) ||
        !Array.isArray(parameters) ||
        parameters.length > 10 ||
        parameters.some((x) => typeof x !== "string" || x.length > 250))
    )
      return r.sendStatus(400);
    if (action === "submit" && !gateway) return r.sendStatus(503);
    const result = await db.transaction(async (t) => {
      const tenant = u.tenant;
      let changed;
      if (action === "register")
        changed = await t.query<any>(
          "insert into destinations(tenant,contact,channel,address,proof) select tenant,id,$3,$4,$5 from contacts where tenant=$1 and id=$2 and not blocked and merged_into is null on conflict do nothing returning id",
          [tenant, contact, channel, address, proof.trim()],
        );
      else if (action === "revoke") {
        changed = await t.query<any>(
          "update destinations set revoked=true where tenant=$1 and id::text=$2 and not revoked returning id",
          [tenant, destination],
        );
        await t.query(
          "update channel_requests set status='cancelled',updated=now() where tenant=$1 and destination::text=$2 and status in ('pending','approved')",
          [tenant, destination],
        );
      } else if (action === "prepare")
        changed = await t.query<any>(
          "insert into channel_requests(tenant,destination,template,parameters,author) select d.tenant,d.id,$3,$4::jsonb,$5 from destinations d join contacts c on c.id=d.contact and c.tenant=d.tenant where d.tenant=$1 and d.id::text=$2 and not d.revoked and not c.blocked on conflict do nothing returning id",
          [tenant, destination, template, JSON.stringify(parameters), u.id],
        );
      else if (action === "approve")
        changed = await t.query<any>(
          "update channel_requests set status='approved',reviewer=$3,updated=now() where tenant=$1 and id::text=$2 and status='pending' and author<>$3 returning id",
          [tenant, id, u.id],
        );
      else if (action === "cancel")
        changed = await t.query<any>(
          "update channel_requests set status='cancelled',updated=now() where tenant=$1 and id::text=$2 and status in ('pending','approved') returning id",
          [tenant, id],
        );
      else
        changed = await t.query<any>(
          "update channel_requests m set status='submitting',updated=now() from destinations d join contacts c on c.id=d.contact and c.tenant=d.tenant where m.destination=d.id and m.tenant=d.tenant and m.tenant=$1 and m.id::text=$2 and m.status='approved' and not d.revoked and not c.blocked returning m.id,d.channel,d.address,m.template,m.parameters",
          [tenant, id],
        );
      const row = changed.rows[0];
      if (!row) return null;
      await t.query("insert into audit(actor,action) values($1,$2)", [
        u.id,
        "channel " + action + " " + row.id,
      ]);
      return row;
    });
    if (!result) return r.sendStatus(409);
    if (action !== "submit") return r.sendStatus(204);
    let receipt: string | null = null;
    try {
      receipt = await gateway!(result);
    } catch {}
    await db.query(
      "update channel_requests set status=$1,external_id=$2,updated=now() where id=$3 and tenant=$4",
      [receipt ? "accepted" : "unknown", receipt, id, u.tenant],
    );
    r.sendStatus(receipt ? 204 : 502);
  });
}
