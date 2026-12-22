import { Client } from "pg";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { dispatch, type Transport } from "./dispatch";
import { database } from "./database";
export async function worker(
  url: string,
  mail: Transport,
  signal: AbortSignal,
  once = false,
) {
  if (!url.startsWith("postgresql://"))
    throw Error("Worker requires dedicated PostgreSQL");
  const lock = new Client({ connectionString: url });
  let lost = false;
  lock.on("error", () => {
    lost = true;
  });
  await lock.connect();
  const db = database(url);
  try {
    const result = await lock.query(
      "select pg_try_advisory_lock(71281511) owned",
    );
    if (!result.rows[0].owned) throw Error("Worker already running");
    await db.exec(readFileSync("recovery.sql", "utf8"));
    while (!signal.aborted && !lost) {
      await dispatch(db, mail);
      if (once) break;
      await sleep(3000);
    }
    if (lost) throw Error("Worker lock lost");
  } finally {
    await db.close();
    await lock.end();
  }
}
