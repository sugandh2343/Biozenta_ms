import type { Express } from "express";
import type { Database } from "./database";
const tasks = {
  email: "Draft a marketing email",
  subject: "Propose five subject lines",
  plan: "Draft a campaign plan",
  social: "Draft a social post",
  followup: "Draft a follow-up",
  analysis:
    "Explain only the provided aggregate outcomes. Do not infer inbox delivery or conversions from acceptance.",
};
export type Assistant = (
  kind: keyof typeof tasks,
  brief: string,
) => Promise<{ model: string; output: string }>;
export function aiClient(url: string, token: string, model: string): Assistant {
  return async (kind, brief) => {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      redirect: "error",
      signal: AbortSignal.timeout(30000),
      body: JSON.stringify({
        model,
        messages: [
          {
            role: "system",
            content:
              tasks[kind] +
              ". Human review required. Use only supplied facts. Do not invent medical claims, clinical evidence, financial results or personal data.",
          },
          { role: "user", content: brief },
        ],
      }),
    });
    if (!response.ok) throw Error("AI unavailable");
    const result = await response.json(),
      output = result.choices?.[0]?.message?.content;
    if (typeof output !== "string" || !output.trim() || output.length > 20000)
      throw Error("Invalid response");
    return { output, model };
  };
}
export function configuredAI() {
  const {
    BMC_AI_ENDPOINT: url,
    BMC_AI_TOKEN: key,
    BMC_AI_MODEL: model,
  } = process.env;
  if (
    url?.startsWith("https://") &&
    key &&
    model &&
    process.env.BMC_AI_ENABLE === "true"
  )
    return aiClient(url, key, model);
}
export function insights(api: Express, db: Database, client?: Assistant) {
  api.get("/api/assistant", async (_, r) => {
    const u = r.locals.u;
    const rows = await db.query(
      "select id,kind,model,output,created from ai_outputs where tenant=$1 and actor=$2 order by id desc limit 25",
      [u.tenant, u.id],
    );
    r.json({ ready: !!client, history: rows.rows });
  });
  api.post("/api/assistant", async (req, r) => {
    if (!client) return r.sendStatus(503);
    const kind = req.body.kind as keyof typeof tasks,
      u = r.locals.u;
    if (!Object.hasOwn(tasks, kind)) return r.sendStatus(400);
    let brief = req.body.brief;
    if (kind === "analysis") {
      const result = await db.query(
        "select status,count(*)::int messages from deliveries where tenant=$1 group by status",
        [u.tenant],
      );
      if (!result.rows.length) return r.sendStatus(409);
      brief = JSON.stringify(result.rows);
    }
    if (
      typeof brief !== "string" ||
      !brief.trim() ||
      brief.length > 3000 ||
      /@|\d{8,}/.test(brief)
    )
      return r.sendStatus(400);
    const cap = Number(process.env.BMC_AI_DAILY_LIMIT ?? 20);
    if (!Number.isSafeInteger(cap) || cap < 1 || cap > 10000)
      return r.sendStatus(503);
    const usage = await db.query(
      "insert into ai_usage(tenant,day,requests) values($1,(now() at time zone 'UTC')::date,1) on conflict(tenant,day) do update set requests=ai_usage.requests+1 where ai_usage.requests<$2 returning requests",
      [u.tenant, cap],
    );
    if (!usage.rows.length) return r.sendStatus(429);
    await db.query("insert into audit(actor,action) values($1,$2)", [
      u.id,
      "AI request " + kind,
    ]);
    try {
      const { model, output } = await client(kind, brief);
      await db.query(
        "insert into ai_outputs(tenant,actor,kind,model,output) values($1,$2,$3,$4,$5)",
        [u.tenant, u.id, kind, model, output],
      );
      r.sendStatus(204);
    } catch {
      r.sendStatus(502);
    }
  });
}
