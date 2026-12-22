import type { Express } from "express";
import type { Database } from "./database";
export function business(api: Express, db: Database) {
  api.get("/api/business", async (_, r) => {
    r.json((await db.query("select * from business_accounts where tenant=$1 order by kind,name",[r.locals.u.tenant])).rows);
  });
  api.post("/api/business", async (req,r) => {
    const u=r.locals.u, {kind,name,territory=""}=req.body;
    if(!["distributor","customer","institution"].includes(kind)||typeof name!=="string"||!name.trim()||name.length>150||typeof territory!=="string"||territory.length>40)return r.sendStatus(400);
    const ok=await db.transaction(async t=>{
      const result=await t.query("insert into business_accounts(tenant,kind,name,territory) select $1,$2,$3,$4 where $4='' or exists(select 1 from catalog where tenant=$1 and kind='territory' and code=$4) on conflict do nothing returning id",[u.tenant,kind,name.trim(),territory]);
      if(!result.rows.length)return false;
      await t.query("insert into audit(actor,action) values($1,$2)",[u.id,"Created "+kind+" "+name.trim()]);
      return true;
    });
    r.sendStatus(ok?204:409);
  });
  api.get("/api/calendar",async(_,r)=>{
    const tenant=r.locals.u.tenant;
    const events=await db.query("select title,starts,'Event' kind from calendar_events where tenant=$1 union all select subject,scheduled_at,'Campaign' from drafts where tenant=$1 and scheduled_at is not null union all select title,due,'Follow-up' from followups where tenant=$1 and due is not null order by 2",[tenant]);
    r.json(events.rows);
  });
  api.post("/api/calendar",async(req,r)=>{
    const u=r.locals.u,{title,starts}=req.body;
    if(typeof title!=="string"||!title.trim()||title.length>150||typeof starts!=="string"||!Number.isFinite(Date.parse(starts)))return r.sendStatus(400);
    await db.transaction(async t=>{
      await t.query("insert into calendar_events(tenant,title,starts,created_by) values($1,$2,$3,$4)",[u.tenant,title.trim(),starts,u.id]);
      await t.query("insert into audit(actor,action) values($1,$2)",[u.id,"Created calendar event "+title.trim()]);
    });
    r.sendStatus(204);
  });
}
