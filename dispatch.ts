import type { Database } from "./database";
import type { SendMailOptions } from "nodemailer";
export interface Transport {
  from: string;
  allow: Set<string>;
  base: string;
  send: (message: SendMailOptions) => Promise<boolean>;
}
export function format(
  subject: string,
  text: string,
  blocks?: Block[] | null,
  unsubscribe?: string,
) {
  const escape = (x: string) =>
    x.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return {
    subject,
    text,
    html:
      '<div style="font:16px Arial;line-height:1.6;color:#142e4d;max-width:600px;margin:auto">' +
      (blocks ? markup(blocks) : escape(text).replaceAll("\n", "<br>")) +
      (blocks && unsubscribe
        ? '<p><a href="' + escape(unsubscribe) + '">Unsubscribe</a></p>'
        : "") +
      "</div>",
  };
}
export async function reserve(db: Pick<Database, "query">, from: string) {
  const limit = Number(process.env.BMC_DAILY_LIMIT ?? 100);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000000)
    return false;
  return !!(
    await db.query(
      "insert into sender_budget(sender,day,used) values($1,(now() at time zone 'UTC')::date,1) on conflict(sender,day) do update set used=sender_budget.used+1 where sender_budget.used<$2 returning used",
      [from, limit],
    )
  ).rows.length;
}
export async function dispatch(db: Database, mail: Transport) {
  const [m] = (
    await db.query<any>(`update deliveries m set status='submitting',attempts=attempts+1
from contacts c where m.contact=c.id and m.tenant=c.tenant and m.status='queued' and m.id=(
select j.id from deliveries j join drafts d on j.tenant=d.tenant and d.id=j.draft
where j.status='queued' and not d.paused and j.due<=now() and d.approved_by is not null order by j.due,j.id limit 1)
returning m.*,c.email,c.proof,c.blocked`)
  ).rows;
  if (!m) return;
  let status = "excluded",
    reason = "Eligibility changed";
  if (
    m.sender === mail.from &&
    m.recipient === m.email &&
    mail.allow.has(m.email) &&
    m.proof &&
    !m.blocked
  ) {
    if (!(await reserve(db, mail.from))) {
      await db.query(
        "update deliveries set status='queued',attempts=attempts-1,due=now()+interval '5 minutes',reason='Daily sender limit' where id=$1",
        [m.id],
      );
      return;
    }
    const url = mail.base + "/unsubscribe/" + m.token;
    try {
      const accepted = await mail.send({
        from: m.sender,
        to: m.email,
        ...format(m.subject, m.body + "\n\nUnsubscribe: " + url, m.blocks, url),
        headers: {
          "X-BMC-Delivery": m.id,
          "List-Unsubscribe": "<" + url + ">",
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
      });
      status = accepted ? "accepted" : "rejected";
      reason = accepted ? "SMTP accepted" : "Recipient rejected";
    } catch (error: any) {
      const code = Number(error?.responseCode);
      if (Number.isInteger(code) && code >= 400 && code < 600) {
        status = code < 500 && m.attempts < 3 ? "queued" : "rejected";
        reason = "SMTP " + code;
      } else {
        status = "unknown";
        reason = "Unconfirmed submission — reconcile before resending";
      }
    }
  }
  await db.query(
    "update deliveries set status=$1,reason=$2,processed=now(),due=now()+attempts*interval '1 minute' where id=$3",
    [status, reason, m.id],
  );
}

import { markup, type Block } from "./blocks";
