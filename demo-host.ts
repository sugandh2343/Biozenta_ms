import { Pool } from "pg";
import { createServer, type RequestListener } from "node:http";
import { start } from "./server";
import { seedDemonstration } from "./demo-seed";
import { startMysqlDemo } from "./mysql-demo";

let startupStage = "PORT";
let startupFailure = "";
async function run() {
  const env = process.env;
  const port = Number(env.PORT || 3100);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("Invalid PORT");
  let handler: RequestListener | undefined;
  const listener = createServer(async (req, res) => {
    // Requests can arrive while Hostinger is starting a fresh worker.
    // Wait for initialization instead of rejecting a sign-in mid-startup.
    if (!handler && req.url !== "/ready") {
      const deadline = Date.now() + 25000;
      while (!handler && !startupFailure && Date.now() < deadline && !res.destroyed)
        await new Promise(resolve => setTimeout(resolve, 50));
    }
    if (res.destroyed) return;
    if (handler) return handler(req, res);
    res.writeHead(503, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
    res.end("Application is not ready." +
      (startupFailure ? "\nSetup reference: " + startupFailure : ""));
  });
  // Hostinger requires a listener before database checks and migrations finish.
  listener.listen(port, "127.0.0.1");
  const attach = (h: RequestListener) => { handler = h; };
  const finish = (stop: () => Promise<void>) => {
    for (const signal of ["SIGTERM", "SIGINT"] as const) {
      process.once(signal, () => {
        listener.close(() => { void stop().finally(() => process.exit(0)); });
      });
    }
    console.log("Authenticated demonstration listening on loopback port " + port);
  };
  const mysqlUrl = env.BMC_MYSQL_URL || env.DATABASE_URL || "";
  if (env.BMC_DB_DRIVER === "mysql" || (!env.BMC_DB_DRIVER && mysqlUrl.startsWith("mysql://"))) {
    startupStage = "BMC_DEMO_DATABASE_CONFIRM";
    if (env.BMC_DEMO_DATABASE_CONFIRM?.trim() !== "isolated") throw Error("Invalid demo confirmation");
    startupStage = "BMC_ORIGIN";
    const origin = (env.BMC_ORIGIN || "").trim();
    if (!origin.startsWith("https://") && !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw Error("Invalid origin");
    if (new URL(origin).origin !== origin) throw Error("Invalid origin");
    startupStage = "ADMIN_EMAIL";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((env.ADMIN_EMAIL || "").trim())) throw Error("Invalid admin email");
    startupStage = "ADMIN_PASSWORD";
    if (!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 14) throw Error("Invalid admin password");
    startupStage = "MYSQL_CONNECTION";
    const url = mysqlUrl;
    if (!url.startsWith("mysql://")) throw Error("Invalid MySQL URL");
    const stop = await startMysqlDemo(url, origin, attach);
    finish(stop);
    return;
  }
  startupStage = "BMC_DATABASE_URL";
  const rawUrl = (env.BMC_DATABASE_URL || "").trim()
    .replace(/^BMC_DATABASE_URL=/, "").replace(/^(['"])(.*)\1$/, "$2");
  env.BMC_DATABASE_URL = rawUrl.replace(/^postgres:\/\//, "postgresql://");
  if (!env.BMC_DATABASE_URL.startsWith("postgresql://")) throw Error("Invalid database URL");
  startupStage = "BMC_DEMO_DATABASE_CONFIRM";
  if (env.BMC_DEMO_DATABASE_CONFIRM?.trim() !== "isolated") throw Error("Invalid demo confirmation");
  startupStage = "BMC_ORIGIN";
  env.BMC_ORIGIN = (env.BMC_ORIGIN || "").trim();
  if (!env.BMC_ORIGIN.startsWith("https://")) throw Error("Invalid origin");
  startupStage = "ADMIN_EMAIL";
  if (!env.ADMIN_EMAIL?.trim()) throw Error("Missing administrator email");
  startupStage = "ADMIN_PASSWORD";
  if (!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 14)
    throw Error("Administrator password must contain at least 14 characters");
  env.ADMIN_EMAIL = env.ADMIN_EMAIL.trim().toLowerCase();
  startupStage = "POSTGRES_CONNECTION";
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
  startupStage = "DATABASE_MIGRATIONS_OR_APPLICATION";
  const stop = await start(env.BMC_DATABASE_URL, port, seedDemonstration,
    undefined, undefined, undefined, attach);
  finish(stop);
}
run().catch((error: unknown) => {
  const references: Record<string, string> = {
    PORT: "BMC-00", BMC_DATABASE_URL: "BMC-01",
    BMC_DEMO_DATABASE_CONFIRM: "BMC-02", BMC_ORIGIN: "BMC-03",
    ADMIN_EMAIL: "BMC-04", ADMIN_PASSWORD: "BMC-05",
    POSTGRES_CONNECTION: "BMC-06",
    MYSQL_CONNECTION: "BMC-08",
    DATABASE_MIGRATIONS_OR_APPLICATION: "BMC-07",
  };
  startupFailure = references[startupStage] || "BMC-99";
  const code = (error as { code?: unknown })?.code;
  const safeCode = typeof code === "string" && /^[A-Z0-9_]{1,32}$/.test(code) ? code : "CONFIG_OR_INITIALIZATION";
  console.error("Demonstration startup failed at " + startupStage + ": " + safeCode);
});
