import { Pool } from "pg";
import { createServer, type RequestListener } from "node:http";
import { start } from "./server";
import { seedDemonstration } from "./demo-seed";

async function run() {
  const env = process.env;
  const port = Number(env.PORT || 3100);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("Invalid PORT");
  let handler: RequestListener | undefined;
  const listener = createServer((req, res) => {
    if (handler) return handler(req, res);
    res.writeHead(503, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
    res.end("Application is not ready.");
  });
  // Hostinger requires a listener before database checks and migrations finish.
  listener.listen(port, "127.0.0.1");
  if (!env.BMC_DATABASE_URL?.startsWith("postgresql://") ||
      env.BMC_DEMO_DATABASE_CONFIRM !== "isolated" ||
      !env.BMC_ORIGIN?.startsWith("https://") ||
      !env.ADMIN_EMAIL || !env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 14)
    throw Error("Set an isolated PostgreSQL URL, HTTPS origin, demo confirmation and administrator credentials");
  env.ADMIN_EMAIL = env.ADMIN_EMAIL.toLowerCase();
  const check = new Pool({ connectionString: env.BMC_DATABASE_URL, max: 1 });
  try {
    const exists = await check.query("select to_regclass('public.users') as users, to_regclass('public.organizations') as organizations");
    if (exists.rows[0].users) {
      if (!exists.rows[0].organizations) throw Error("Database is not an initialized demonstration");
      const orgs = await check.query("select name from organizations");
      const admin = await check.query("select id from users where email=$1", [env.ADMIN_EMAIL.toLowerCase()]);
      if (!orgs.rows.length || orgs.rows.some(r => r.name !== "Biozenta Demonstration") || !admin.rows.length)
        throw Error("Refusing to use a non-demonstration database");
    }
  } finally {
    await check.end();
  }
  for (const key of Object.keys(env)) {
    if (/^(SMTP_|PILOT_|BMC_CHANNEL_|BMC_AI_|PUBLIC_URL|VERIFIED_SENDER)/.test(key))
      delete env[key];
  }
  env.BMC_DEMONSTRATION = "true";
  const stop = await start(env.BMC_DATABASE_URL, port, seedDemonstration,
    undefined, undefined, undefined, h => { handler = h; });
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => {
      listener.close(() => { void stop().finally(() => process.exit(0)); });
    });
  }
  console.log("Authenticated demonstration listening on loopback port " + port);
}
run().catch((error: unknown) => {
  const code = (error as { code?: unknown })?.code;
  const safeCode = typeof code === "string" && /^[A-Z0-9_]{1,32}$/.test(code) ? code : "CONFIG_OR_INITIALIZATION";
  console.error("Demonstration startup failed: " + safeCode);
});
