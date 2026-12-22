export function unsubscribe(api: Express, db: Database) {
  api.get("/unsubscribe/:token", (_, r) =>
    r
      .type("html")
      .send(
        '<form method="post"><button>Unsubscribe from marketing emails</button></form>',
      ),
  );
  api.post("/unsubscribe/:token", async (req, r) => {
    await db.query(
      `update contacts c set blocked=true from deliveries d where d.contact=c.id and d.tenant=c.tenant and d.token::text=$1`,
      [req.params.token],
    );
    r.send("If this link is valid, marketing email has been suppressed.");
  });
}

import type { Express } from "express";
import type { Database } from "./database";
