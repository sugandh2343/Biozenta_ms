import { configured } from "./delivery";
import { worker } from "./worker";
const mail = configured();
if (!mail) throw Error("Pilot delivery disabled or missing SMTP configuration");
const stop = new AbortController();
process.once("SIGINT", () => stop.abort());
process.once("SIGTERM", () => stop.abort());
worker(process.env.BMC_DATABASE_URL || "", mail, stop.signal).catch(() => {
  console.error("Worker stopped with an error");
  process.exitCode = 1;
});
