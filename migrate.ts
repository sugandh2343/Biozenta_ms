import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import type { Database } from "./database";
// Append new SQL files in deployment order. Applied files are immutable.
const files = [
  "schema.sql",
  "outbox.sql",
  "pilot.sql",
  "history.sql",
  "audience-v2.sql",
  "workflows.sql",
  "experiments.sql",
  "catalog.sql",
  "departments.sql",
  "reviews.sql",
  "forms.sql",
  "provenance.sql",
  "blocks.sql",
  "sequence.sql",
  "deals.sql",
  "channels.sql",
  "insights.sql",
  "operations.sql",
  "territories.sql",
  "versions.sql",
  "stages.sql",
  "landing.sql",
  "business.sql",
  "graph.sql",
  "assets.sql",
];
export async function migrate(db: Database) {
  await db.exec(
    "create table if not exists bmc_migrations(version int primary key,filename text not null,checksum text not null,applied timestamptz default now())",
  );
  for (const [index, file] of files.entries()) {
    const sql = readFileSync(file, "utf8").replaceAll("\r\n", "\n").trim();
    const digest = createHash("sha256").update(sql).digest("hex");
    const [prev] = (
      await db.query<any>("select * from bmc_migrations where version=$1", [
        index + 1,
      ])
    ).rows;
    if (prev) {
      if (prev.filename !== file || prev.checksum !== digest)
        throw Error("Migration mismatch: " + file);
      continue;
    }
    await db.exec(
      "BEGIN;\n" +
        sql +
        "\ninsert into bmc_migrations(version,filename,checksum) values(" +
        (index + 1) +
        ",'" +
        file +
        "','" +
        digest +
        "');COMMIT;",
    );
  }
}
