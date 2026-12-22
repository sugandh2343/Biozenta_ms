import { seedDemonstration } from "./demo-seed";
import { start } from "./server";

// Dedicated local database. Never connect this fixture to a production database.
if (!process.env.STAGING_ADMIN_PASSWORD || process.env.STAGING_ADMIN_PASSWORD.length < 14)
  throw Error("Set STAGING_ADMIN_PASSWORD to at least 14 characters");
for (const key of Object.keys(process.env)) {
  if (/^(SMTP_|PILOT_|BMC_CHANNEL_|BMC_AI_|PUBLIC_URL|VERIFIED_SENDER)/.test(key))
    delete process.env[key];
}
process.env.ADMIN_EMAIL = "demo@example.invalid";
process.env.ADMIN_PASSWORD = process.env.STAGING_ADMIN_PASSWORD;
process.env.BMC_ASSET_DIR = "staging-build";
process.env.BMC_DEMONSTRATION = "true";
delete process.env.BMC_ORIGIN;
start(process.env.BMC_STAGING_TEST === "true" ? "memory://" : "./.data-staging", 3197, seedDemonstration).then(() => console.log("Local staging: http://127.0.0.1:3197"));
