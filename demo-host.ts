import { Pool } from "pg";
import { start } from "./server";
import { seedDemonstration } from "./demo-seed";

async function run() {
  const env = process.env;
  if (!env.BMC_DATABASE_URL?.startsWith("postgresql://") ||
      env.BMC_DEMO_DATABASE_CONFIRM !== "isolated" ||
      !env.BMC_ORIGIN?.startsWith("https://") ||
      !env.ADMIN_EMAIL || !env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 14)
    throw Error("Set an isolated PostgreSQL URL, HTTPS origin, demo confirmation and administrator credentials");
  const port = Number(env.PORT || 3100);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("Invalid PORT");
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
  await start(env.BMC_DATABASE_URL, port, seedDemonstration);
  console.log("Authenticated demonstration listening on loopback port " + port);
}
run().catch(() => {
  console.error("Demonstration startup failed. Check database and environment configuration.");
  process.exitCode = 1;
});
