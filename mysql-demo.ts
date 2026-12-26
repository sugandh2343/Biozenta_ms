import express, { type Express } from "express";
import helmet from "helmet";
import { createPool } from "mysql2/promise";
import type { ResultSetHeader } from "mysql2";
import argon from "argon2";
import { createHash, randomBytes } from "node:crypto";
import { resolve } from "node:path";
import type { RequestListener } from "node:http";
import { parse } from "csv-parse/sync";
import { dashboardSummary, parseDashboardRange } from "./mysql-dashboard";
import { seedDashboardV2 } from "./mysql-demo-seed";
import { initMarketing, normalizeBlocks, saveCampaign, submitCampaign, reviewCampaign, recordSuppression } from "./mysql-marketing";
import { initWorkflows, normalizeFlow, saveWorkflow, simulateFlow, setWorkflowState } from "./mysql-workflows";
import { enqueueContact, startWorkflowWorker } from "./mysql-flow-runtime";
import { initDemoRoles } from "./mysql-identity";
import { regionalRows, regionalWrite } from "./mysql-region-policy";
import { demoAssistant } from "./mysql-assistant";
import { initEnterprise, workspaceSuspended, saveAsset, reviewAsset, saveForm, publishForm, formPage, submitForm,
  linkProduct, createApiKey, validApiKey } from "./mysql-enterprise";
import { initCommunications, registerSender, registerDestination, prepareMessage, queueApprovedCampaign,
  decideMessage, startCommunicationWorker, verifyEvent, reconcileEvent, unsubscribeMessage } from "./mysql-communications";

const kinds = ["contact","list","segment","campaign","template","workflow","deal","business","product","territory","event","followup"] as const;
type Kind = typeof kinds[number];
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const text = (v: unknown, n = 200) => typeof v === "string" ? v.trim().slice(0,n) : "";
const stages = ["New","Qualified","Proposal","Won","Lost"];
const email = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 254;
function validate(kind: Kind, input: any): Record<string, unknown> {
  const name = text(input?.name), description = text(input?.description,10000);
  if (!name) throw Error("INVALID");
  if (kind === "contact") {
    const address = text(input.email,254).toLowerCase();
    if (!email(address)) throw Error("INVALID");
    const consent=["Opted in","Opted out","Unknown"].includes(input.consent)?input.consent:"Unknown";
    const score=Number(input.leadScore||0);
    if(!Number.isInteger(score)||score<0||score>100)throw Error("INVALID");
    return {name,email:address,list:text(input.list),territory:text(input.territory),consent,
      company:text(input.company),leadScore:score,owner:text(input.owner),description};
  }
  if (kind === "segment") {
    const field = input.field === "list" ? "list" : "email";
    const value = text(input.value);
    if (!value) throw Error("INVALID");
    return {name,field,value};
  }
  if (kind === "template") return {name,subject:text(input.subject),blocks:normalizeBlocks(input.blocks)};
  if (kind === "campaign") {
    const blocks=input.blocks===undefined?undefined:normalizeBlocks(input.blocks);
    const body=blocks?blocks.map(b=>b.text).join("\n\n"):text(input.body,50000);
    const scheduled=text(input.scheduled,10);
    if(scheduled&&(!/^\d{4}-\d{2}-\d{2}$/.test(scheduled)||Number.isNaN(Date.parse(scheduled))||
      new Date(scheduled).toISOString().slice(0,10)!==scheduled))throw Error("INVALID");
    return {name,subject:text(input.subject),variantSubject:text(input.variantSubject),body,blocks,list:text(input.list),scheduled,status:"Draft"};
  }
  if (kind === "workflow") {
    const nodes=normalizeFlow(input.nodes);
    return {name,nodes,status:"Configured"};
  }
  if (kind === "deal") {
    const stage = stages.includes(input.stage) ? input.stage : "New";
    const amount = Number(input.amount || 0);
    if (!Number.isFinite(amount) || amount < 0) throw Error("INVALID");
    return {name,stage,amount,territory:text(input.territory),currency:"INR",company:text(input.company),owner:text(input.owner),description};
  }
  if (kind === "business") {
    if (!["Distributor","Customer","Institution"].includes(input.type)) throw Error("INVALID");
    return {name,type:input.type,territory:text(input.territory),description};
  }
  if (kind === "event" || kind === "followup") {
    const date = text(input.date,40);
    if (!date || Number.isNaN(Date.parse(date))) throw Error("INVALID");
    const status=kind==="followup"&&input.status==="Completed"?"Completed":"Open";
    const dealId=Number(input.dealId||0);
    if(!Number.isSafeInteger(dealId)||dealId<0)throw Error("INVALID");
    return {name,date,description,status,dealId:dealId||undefined};
  }
  return {name,description};
}
export async function startMysqlDemo(url: string, origin: string, attach: (h: RequestListener)=>void) {
  const parsed = new URL(url);
  if (parsed.protocol !== "mysql:" || !parsed.hostname || !parsed.pathname.slice(1)) throw Error("Invalid MySQL URL");
  const local = ["127.0.0.1","localhost","::1","[::1]"].includes(parsed.hostname);
  const pool = createPool({
    host:parsed.hostname,port:Number(parsed.port || 3306),user:decodeURIComponent(parsed.username),
    password:decodeURIComponent(parsed.password),database:decodeURIComponent(parsed.pathname.slice(1)),
    connectionLimit:4,charset:"utf8mb4",timezone:"Z",
    ...(local ? {} : {ssl:{rejectUnauthorized:true}})
  });
  // MySQL TIMESTAMP values are converted using the session time zone.
  // Keep SQL defaults and JavaScript date ranges on the same UTC calendar.
  pool.on("connection",connection=>{ connection.query("SET time_zone = '+00:00'"); });
  const query = async (sql:string, values:any[] = []) => (await pool.execute(sql,values))[0] as any;
  try {
    const tables = await query("select table_name as name from information_schema.tables where table_schema=database()");
    if (tables.some((t:any)=>!String(t.name).startsWith("bmc_demo_"))) throw Error("Database must be dedicated to Biozenta demo");
    for (const sql of [
      "create table if not exists bmc_demo_users (id int primary key auto_increment,email varchar(254) not null unique,secret text not null) engine=InnoDB default charset=utf8mb4",
      "create table if not exists bmc_demo_sessions (hash char(64) primary key,user_id int not null,expires datetime not null,foreign key(user_id) references bmc_demo_users(id)) engine=InnoDB",
      "create table if not exists bmc_demo_records (id bigint unsigned primary key auto_increment,kind varchar(32) not null,unique_key varchar(254),data longtext not null,created_at timestamp(3) default current_timestamp(3),updated_at timestamp(3) default current_timestamp(3) on update current_timestamp(3),unique key record_unique(kind,unique_key),key kind_idx(kind)) engine=InnoDB default charset=utf8mb4",
      "create table if not exists bmc_demo_public_records (id bigint unsigned primary key auto_increment,seed_key varchar(100) not null unique,kind varchar(32) not null,data longtext not null,created_at timestamp(3) default current_timestamp(3)) engine=InnoDB default charset=utf8mb4",
      "create table if not exists bmc_demo_audit (id bigint unsigned primary key auto_increment,action varchar(200) not null,created_at timestamp(3) default current_timestamp(3)) engine=InnoDB"
    ]) await query(sql);
    const init = await pool.getConnection();
    const lockName = "bmc_demo_" + hash(parsed.pathname).slice(0,32);
    let locked = false;
    const adminEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD || "";
    try {
    const [locks] = await init.execute<any[]>("select get_lock(?,30) as owned",[lockName]);
    if (Number(locks[0].owned)!==1) throw Error("Demo initialization is locked");
    locked = true;
    if (!email(adminEmail) || password.length < 14) throw Error("Invalid admin credentials");
    await initDemoRoles(init,adminEmail,password);
    const seed: [Kind,any][] = [
        ["list",{name:"Clinicians"}],["list",{name:"Distributors"}],
        ["contact",{name:"Sample Clinician",email:"clinician@example.invalid",list:"Clinicians",description:"Synthetic demonstration record"}],
        ["contact",{name:"Sample Distributor",email:"distributor@example.invalid",list:"Distributors",description:"Synthetic demonstration record"}],
        ["business",{name:"Sample Care Institution",type:"Institution",territory:"Demo territory"}],
        ["product",{name:"Sample product category",description:"Synthetic catalog entry"}],
        ["territory",{name:"Demo territory"}],
        ["campaign",{name:"Sample introduction",subject:"Product introduction",body:"Hello,\n\nThis is a demonstration draft.",list:"Clinicians",status:"Draft"}],
        ["deal",{name:"Sample institutional enquiry",stage:"Qualified",amount:25000}],
        ["event",{name:"Sample planning review",date:new Date(Date.now()+86400000*2).toISOString(),status:"Open"}],
        ["segment",{name:"Clinician audience",field:"list",value:"Clinicians"}],
        ["workflow",{name:"New enquiry follow-up",nodes:[{type:"trigger",label:"New contact"},{type:"action",label:"Create follow-up"}],status:"Configured"}],
        ["followup",{name:"Sample review follow-up",date:new Date(Date.now()+86400000*3).toISOString(),status:"Open"}]
      ];
    const count = await query("select count(*) as n from bmc_demo_records");
    if (!Number(count[0].n)) {
      await init.beginTransaction();
      try {
        for (const [kind,data] of seed) await init.execute("insert into bmc_demo_records(kind,unique_key,data) values(?,?,?)",
          [kind,kind==="contact"?data.email:kind==="list"?data.name.toLowerCase():null,JSON.stringify(data)]);
        await init.commit();
      } catch(e) { await init.rollback(); throw e; }
    }
    // Public records are a separate, curated synthetic snapshot. Private edits
    // and imported contacts never become publicly visible.
    if (process.env.BMC_PUBLIC_DEMO !== "false") {
      await init.beginTransaction();
      try {
        for (let i=0;i<seed.length;i++) {
          const [kind,data]=seed[i];
          await init.execute("insert into bmc_demo_public_records(seed_key,kind,data) values(?,?,?) on duplicate key update seed_key=values(seed_key)",
            [kind+":"+i,kind,JSON.stringify(data)]);
        }
        await init.commit();
      } catch(e) { await init.rollback(); throw e; }
    }
    await seedDashboardV2(init);
    await initMarketing(init);
    await initWorkflows(init);
    await initCommunications(init);
    await initEnterprise(init);
    } finally {
      try { if (locked) await init.execute("select release_lock(?)",[lockName]); }
      finally { init.release(); }
    }
    const app: Express = express();
    app.disable("x-powered-by");
    app.use(helmet());
    const formAttempts=new Map<string,{count:number;until:number}>();
    app.get("/forms/:slug",async(req,res)=>{
      const html=await formPage(pool,req.params.slug);
      if(!html)return res.sendStatus(404);
      res.type("html").send(html);
    });
    app.post("/forms/:slug",express.urlencoded({extended:false,limit:"4kb"}),async(req,res)=>{
      const key=req.ip||"unknown",now=Date.now();
      if(formAttempts.size>2000)for(const [k,v] of formAttempts)if(v.until<now)formAttempts.delete(k);
      if(formAttempts.size>2000&&!formAttempts.has(key))return res.sendStatus(429);
      let a=formAttempts.get(key);if(!a||a.until<now){a={count:0,until:now+60000};formAttempts.set(key,a);}
      if(++a.count>30)return res.sendStatus(429);
      const status=await submitForm(pool,req.params.slug,req.body);
      if(status!==204)return res.sendStatus(status);
      res.type("text").send("Thank you. Your submission has been recorded.");
    });
    app.get("/integrations/v1/summary",async(req,res)=>{
      const auth=req.get("authorization")||"";
      if(!auth.startsWith("Bearer "))return res.sendStatus(401);
      const key=auth.slice(7);
      if(!await validApiKey(pool,key))return res.sendStatus(401);
      if(await workspaceSuspended(pool))return res.sendStatus(423);
      const rows=await query("select kind,count(*) n from bmc_demo_records group by kind");
      res.set("Cache-Control","no-store").json({counts:rows.map((r:any)=>({kind:r.kind,count:Number(r.n)}))});
    });
    app.post("/hooks/demo-delivery",express.raw({type:"application/json",limit:"16kb"}),async(req,res)=>{
      const key=process.env.BMC_COMM_EVENT_KEY||"";
      if(!key)return res.sendStatus(503);
      if(!Buffer.isBuffer(req.body)||!verifyEvent(req.body,req.get("x-event-time")||"",req.get("x-event-signature")||"",key))return res.sendStatus(401);
      let body;try{body=JSON.parse(req.body.toString());}catch{return res.sendStatus(400);}
      res.sendStatus(await reconcileEvent(pool,body));
    });
    app.get("/unsubscribe/:token",(_,res)=>res.type("html").send('<form method="post"><button>Unsubscribe from marketing email</button></form>'));
    app.post("/unsubscribe/:token",async(req,res)=>{
      await unsubscribeMessage(pool,req.params.token);
      res.type("text").send("If this link is valid, marketing email has been suppressed.");
    });
    app.use(express.json({limit:"1mb"}));
    app.get("/ready",async(_,res)=>{
      res.set("Cache-Control","no-store");
      try { await query("select 1"); res.sendStatus(204); } catch { res.sendStatus(503); }
    });
    app.use("/api",(req,res,next)=>{
      res.set("Cache-Control","no-store");
      if (req.method !== "GET" && (req.headers.origin !== origin || !req.is("application/json"))) return res.sendStatus(403);
      next();
    });
    app.get("/api/demo/public",async(_,res)=>{
      if (process.env.BMC_PUBLIC_DEMO === "false") return res.json({enabled:false,records:[]});
      const rows=await query("select id,kind,data,created_at as createdAt from bmc_demo_public_records order by id");
      res.json({enabled:true,records:rows.map((r:any)=>({...r,id:Number(r.id),data:JSON.parse(r.data)}))});
    });
    const dashboard = async (req:express.Request,res:express.Response,isPublic:boolean) => {
      let range;
      try { range=parseDashboardRange(req.query.from,req.query.to); }
      catch { return res.sendStatus(400); }
      const table=isPublic?"bmc_demo_public_records":"bmc_demo_records";
      const rows=await query("select id,kind,data,created_at as createdAt,"+
        (isPublic?"created_at":"updated_at")+" as updatedAt from "+table+" order by id");
      const parsed=rows.map((r:any)=>({...r,id:Number(r.id),data:JSON.parse(r.data)}));
      res.json(dashboardSummary(regionalRows(parsed,isPublic?[]:res.locals.actor.regions),range));
    };
    app.get("/api/demo/public-dashboard",async(req,res)=>{
      if(process.env.BMC_PUBLIC_DEMO==="false") return res.sendStatus(404);
      await dashboard(req,res,true);
    });
    const attempts = new Map<string,{n:number;until:number}>();
    app.post("/api/login",async(req,res)=>{
      const key = text(req.body?.email,254).toLowerCase(), now=Date.now();
      if (attempts.size>1000) {
        for (const [k,v] of attempts) if (v.until<now) attempts.delete(k);
        if (attempts.size>1000) return res.sendStatus(429);
      }
      let a=attempts.get(key);
      if (!a || a.until<now) { a={n:0,until:now+60000}; attempts.set(key,a); }
      if (++a.n>10) return res.sendStatus(429);
      const rows=await query("select u.id,u.secret from bmc_demo_users u join bmc_demo_user_roles r on r.user_id=u.id and r.active=true where u.email=?",[key]);
      if (!rows.length || !await argon.verify(rows[0].secret,String(req.body?.password||""))) return res.sendStatus(401);
      const token=randomBytes(32).toString("hex");
      await query("insert into bmc_demo_sessions(hash,user_id,expires) values(?,?,date_add(utc_timestamp(),interval 8 hour))",[hash(token),rows[0].id]);
      res.cookie("bmc_sid",token,{httpOnly:true,secure:origin.startsWith("https:"),sameSite:"strict",path:"/",maxAge:28800000});
      return res.sendStatus(204);
    });
    app.use("/api",async(req,res,next)=>{
      const token=(req.headers.cookie||"").match(/(?:^|; )bmc_sid=([a-f0-9]{64})(?:;|$)/)?.[1];
      if (!token) return res.sendStatus(401);
      const actors=await query("select u.id,u.email,r.role from bmc_demo_sessions s join bmc_demo_users u on u.id=s.user_id join bmc_demo_user_roles r on r.user_id=u.id and r.active=true where s.hash=? and s.expires>utc_timestamp()",[hash(token)]);
      if(!actors.length)return res.sendStatus(401);
      res.locals.session=hash(token);res.locals.actor=actors[0];
      const scopes=await query("select territory from bmc_demo_user_regions where user_id=?",[actors[0].id]);
      res.locals.actor.regions=scopes.map((s:any)=>s.territory);
      if(actors[0].role==="reviewer"&&req.method!=="GET"&&
        !["/logout","/demo/campaign-review","/demo/communications/decision","/demo/enterprise/asset-review"].includes(req.path))return res.sendStatus(403);
      if(actors[0].role!=="admin"&&actors[0].role!=="reviewer")return res.sendStatus(403);
      if(scopes.length&&!((req.method==="GET"&&["/me","/demo/records","/demo/dashboard"].includes(req.path))||
        (req.method==="POST"&&["/logout","/demo/records","/demo/import"].includes(req.path))))return res.sendStatus(403);
      if(req.method!=="GET"&&!["/logout","/demo/enterprise/organization"].includes(req.path)&&await workspaceSuspended(pool))return res.sendStatus(423);
      next();
    });
    app.get("/api/me",(_,res)=>res.json({email:res.locals.actor.email,role:res.locals.actor.role,regions:res.locals.actor.regions,demonstration:true}));
    app.get("/api/demo/dashboard",async(req,res)=>{await dashboard(req,res,false);});
    app.post("/api/logout",async(_,res)=>{
      await query("delete from bmc_demo_sessions where hash=?",[res.locals.session]);
      res.clearCookie("bmc_sid",{path:"/"}); res.sendStatus(204);
    });
    app.get("/api/demo/records",async(_,res)=>{
      const rows=await query("select id,kind,data,created_at as createdAt,updated_at as updatedAt from bmc_demo_records order by id");
      res.json(regionalRows(rows.map((r:any)=>({...r,id:Number(r.id),data:JSON.parse(r.data)})),res.locals.actor.regions));
    });
    app.post("/api/demo/records",async(req,res)=>{
      const kind=req.body?.kind as Kind;
      if (!kinds.includes(kind)) return res.sendStatus(400);
      if(res.locals.actor.regions.length&&!["contact","deal","business","territory","event","followup"].includes(kind))return res.sendStatus(403);
      let data:Record<string,unknown>;
      try { data=validate(kind,req.body.data); } catch { return res.sendStatus(400); }
      const id=Number(req.body.id||0);
      if (id && (!Number.isSafeInteger(id)||id<1)) return res.sendStatus(400);
      const regions:string[]=res.locals.actor.regions;
      if(regions.length) {
        let dealTerritory:string|undefined;
        if(data.dealId) {
          const linked=await query("select data from bmc_demo_records where id=? and kind='deal'",[data.dealId]);
          dealTerritory=linked.length?JSON.parse(linked[0].data).territory:undefined;
        }
        if(!regionalWrite(kind,data,regions,dealTerritory))return res.sendStatus(403);
        if(id) {
          const old=await query("select data from bmc_demo_records where id=? and kind=?",[id,kind]);
          if(!old.length)return res.sendStatus(404);
          const previous=JSON.parse(old[0].data);
          let oldTerritory:string|undefined;
          if(previous.dealId) {
            const linked=await query("select data from bmc_demo_records where id=? and kind='deal'",[previous.dealId]);
            oldTerritory=linked.length?JSON.parse(linked[0].data).territory:undefined;
          }
          if(!regionalWrite(kind,previous,regions,oldTerritory))return res.sendStatus(403);
        }
      }
      if(kind==="workflow")return res.sendStatus(await saveWorkflow(pool,id||undefined,data as any));
      if(kind==="campaign")return res.sendStatus(await saveCampaign(pool,id||undefined,Number(res.locals.actor.id),data));
      if(kind==="contact") {
        const db=await pool.getConnection();
        try {
          await db.beginTransaction();
          if(id) {
            const [existing]=await db.execute<any[]>("select data from bmc_demo_records where id=? and kind='contact' for update",[id]);
            if(!existing.length){await db.rollback();return res.sendStatus(404);}
            const previous=JSON.parse(existing[0].data);
            if(regions.length&&!regionalWrite("contact",previous,regions)){await db.rollback();return res.sendStatus(403);}
            if(previous.sourceForm)data.sourceForm=previous.sourceForm;
            if(previous.sourceCampaign)data.sourceCampaign=previous.sourceCampaign;
            const [result]=await db.execute<ResultSetHeader>("update bmc_demo_records set data=?,unique_key=? where id=? and kind='contact'",[JSON.stringify(data),String(data.email),id]);
            if(!result.affectedRows){await db.rollback();return res.sendStatus(404);}
          } else {
            const [result]=await db.execute<ResultSetHeader>("insert into bmc_demo_records(kind,unique_key,data) values('contact',?,?)",[String(data.email),JSON.stringify(data)]);
            await enqueueContact(db,Number(result.insertId));
          }
          if(data.consent==="Opted out")await db.execute("insert into bmc_demo_suppressions(email,reason) values(?,'Contact opt-out') on duplicate key update reason=values(reason)",[String(data.email)]);
          await db.execute("insert into bmc_demo_audit(action) values(?)",[id?"Updated contact":"Created contact"]);
          await db.commit();return res.sendStatus(204);
        } catch(e:any){await db.rollback();if(e?.code==="ER_DUP_ENTRY")return res.sendStatus(409);throw e;}
        finally{db.release();}
      }
      if((kind==="event"||kind==="followup")&&data.dealId) {
        const links=await query("select id from bmc_demo_records where id=? and kind='deal'",[data.dealId]);
        if(!links.length)return res.sendStatus(400);
      }
      const unique=kind==="list"?String(data.name).toLowerCase():null;
      try {
        if (id) {
          const rows=await query("select data from bmc_demo_records where id=? and kind=?",[id,kind]);
          if (!rows.length) return res.sendStatus(404);
          await query("update bmc_demo_records set data=?,unique_key=? where id=? and kind=?",[JSON.stringify(data),unique,id,kind]);
        } else await query("insert into bmc_demo_records(kind,unique_key,data) values(?,?,?)",[kind,unique,JSON.stringify(data)]);
      } catch(e:any) { if(e?.code==="ER_DUP_ENTRY") return res.sendStatus(409); throw e; }
      await query("insert into bmc_demo_audit(action) values(?)",[(id?"Updated ":"Created ")+kind]);
      res.sendStatus(204);
    });
    app.post("/api/demo/import",async(req,res)=>{
      const csv=text(req.body?.csv,250000);
      let rows:any[];
      try { rows=parse(csv,{columns:true,skip_empty_lines:true,trim:true,bom:true}); }
      catch { return res.sendStatus(400); }
      if (!rows.length || rows.length>500) return res.sendStatus(400);
      let contacts:Record<string,unknown>[];
      try { contacts=rows.map(r=>validate("contact",r)); } catch { return res.sendStatus(400); }
      if(res.locals.actor.regions.length&&contacts.some(c=>!regionalWrite("contact",c,res.locals.actor.regions)))return res.sendStatus(403);
      const connection=await pool.getConnection();
      let added=0, duplicates=0;
      try {
        await connection.beginTransaction();
        for (const c of contacts) {
          try {
            const [result]=await connection.execute<ResultSetHeader>("insert into bmc_demo_records(kind,unique_key,data) values('contact',?,?)",[String(c.email),JSON.stringify(c)]);
            await enqueueContact(connection,Number(result.insertId));
            if(c.consent==="Opted out")await connection.execute("insert into bmc_demo_suppressions(email,reason) values(?,'Contact opt-out') on duplicate key update reason=values(reason)",[String(c.email)]);
            added++;
          } catch(e:any) { if(e?.code==="ER_DUP_ENTRY") duplicates++; else throw e; }
        }
        await connection.execute("insert into bmc_demo_audit(action) values(?)",["Imported "+added+" contacts"]);
        await connection.commit();
      } catch(e) { await connection.rollback(); throw e; }
      finally { connection.release(); }
      res.json({added,duplicates});
    });
    app.post("/api/demo/campaign-submit",async(req,res)=>{
      const id=Number(req.body.id);
      if (!Number.isSafeInteger(id)||id<1) return res.sendStatus(400);
      res.sendStatus(await submitCampaign(pool,id,Number(res.locals.actor.id)));
    });
    app.post("/api/demo/campaign-review",async(req,res)=>{
      const id=Number(req.body.id),decision=req.body.decision;
      if(!Number.isSafeInteger(id)||id<1||!["approve","reject"].includes(decision))return res.sendStatus(400);
      res.sendStatus(await reviewCampaign(pool,id,decision,text(req.body.note,500),Number(res.locals.actor.id)));
    });
    app.get("/api/demo/campaign-reviews/:id",async(req,res)=>{
      const id=Number(req.params.id);
      if(!Number.isSafeInteger(id)||id<1)return res.sendStatus(400);
      const rows=await query("select r.id,r.status,r.recipients,r.note,r.created_at as createdAt,c.version_id as versionId,c.submitted_by as submittedBy,c.reviewed_by as reviewedBy from bmc_demo_reviews r left join bmc_demo_review_context c on c.review_id=r.id where r.campaign_id=? order by r.id desc",[id]);
      res.json(rows.map((r:any)=>({...r,recipients:JSON.parse(r.recipients)})));
    });
    app.get("/api/demo/suppressions",async(_,res)=>{
      res.json(await query("select email,reason,created_at as createdAt from bmc_demo_suppressions order by created_at desc"));
    });
    app.post("/api/demo/suppressions",async(req,res)=>{
      const address=text(req.body.email,254).toLowerCase();
      if(!email(address))return res.sendStatus(400);
      await recordSuppression(pool,address,"Manual suppression");
      await query("insert into bmc_demo_audit(action) values('Added email suppression')");
      res.sendStatus(204);
    });
    app.get("/api/demo/workflow-history/:id",async(req,res)=>{
      const id=Number(req.params.id);
      if(!Number.isSafeInteger(id)||id<1)return res.sendStatus(400);
      const versions=await query("select id,definition,created_at as createdAt from bmc_demo_flow_versions where workflow_id=? order by id desc limit 50",[id]);
      const runs=await query("select id,trace,created_at as createdAt from bmc_demo_flow_runs where workflow_id=? order by id desc limit 50",[id]);
      const jobs=await query("select id,contact_id as contactId,version_id as versionId,state,node_id as nodeId,due,attempts,last_error as lastError from bmc_demo_flow_jobs where workflow_id=? order by id desc limit 50",[id]);
      res.json({versions:versions.map((v:any)=>({...v,definition:JSON.parse(v.definition)})),runs:runs.map((v:any)=>({...v,trace:JSON.parse(v.trace)})),jobs});
    });
    app.post("/api/demo/workflow-simulate",async(req,res)=>{
      const id=Number(req.body.id);
      if(!Number.isSafeInteger(id)||id<1||typeof req.body.condition!=="boolean")return res.sendStatus(400);
      const rows=await query("select data from bmc_demo_records where id=? and kind='workflow'",[id]);
      if(!rows.length)return res.sendStatus(404);
      const data=JSON.parse(rows[0].data);
      if(data.status==="Paused")return res.sendStatus(409);
      let nodes;try{nodes=normalizeFlow(data.nodes);}catch{return res.sendStatus(400);}
      const trace=simulateFlow(nodes,req.body.condition);
      await query("insert into bmc_demo_flow_runs(workflow_id,trace) values(?,?)",[id,JSON.stringify(trace)]);
      res.json({trace});
    });
    app.post("/api/demo/workflow-state",async(req,res)=>{
      const id=Number(req.body.id);
      if(!Number.isSafeInteger(id)||id<1||typeof req.body.paused!=="boolean")return res.sendStatus(400);
      res.sendStatus(await setWorkflowState(pool,id,req.body.paused));
    });
    app.post("/api/demo/workflow-retry",async(req,res)=>{
      const id=Number(req.body.id);if(!Number.isSafeInteger(id)||id<1)return res.sendStatus(400);
      const result=await query("update bmc_demo_flow_jobs set state='waiting',attempts=0,last_error='',due=utc_timestamp(3) where id=? and state='failed'",[id]);
      if(!result.affectedRows)return res.sendStatus(409);
      await query("insert into bmc_demo_audit(action) values('Retried failed workflow job')");res.sendStatus(204);
    });
    app.get("/api/demo/communications",async(_,res)=>{
      const senders=await query("select channel,sender from bmc_demo_senders");
      const destinations=await query("select contact_id as contactId,channel,address,proof,active from bmc_demo_destinations");
      const messages=await query("select id,contact_id as contactId,campaign_id as campaignId,channel,kind,mode,status,attempts,due,reason from bmc_demo_messages order by created_at desc limit 200");
      const events=await query("select event_id as eventId,message_id as messageId,kind,mode,created_at as createdAt from bmc_demo_delivery_events order by created_at desc limit 200");
      const blocks=await query("select channel,address,reason from bmc_demo_channel_blocks");
      res.json({mode:process.env.BMC_COMM_MODE==="test"?"test":"disabled",senders,destinations,messages,events,blocks});
    });
    app.post("/api/demo/communications/sender",async(req,res)=>{
      res.sendStatus(await registerSender(pool,text(req.body.channel,20),text(req.body.sender,254)));
    });
    app.post("/api/demo/communications/destination",async(req,res)=>{
      res.sendStatus(await registerDestination(pool,Number(req.body.contact),text(req.body.channel,20),
        text(req.body.address,254).toLowerCase(),text(req.body.proof,500)));
    });
    app.post("/api/demo/communications/revoke",async(req,res)=>{
      const contact=Number(req.body.contact),channel=text(req.body.channel,20);
      if(!Number.isSafeInteger(contact)||!["sms","whatsapp"].includes(channel))return res.sendStatus(400);
      await query("update bmc_demo_destinations set active=false where contact_id=? and channel=?",[contact,channel]);
      await query("insert into bmc_demo_audit(action) values('Revoked channel consent')");res.sendStatus(204);
    });
    app.post("/api/demo/communications/block",async(req,res)=>{
      const channel=text(req.body.channel,20),address=text(req.body.address,254).toLowerCase();
      if(!["sms","whatsapp"].includes(channel)||!/^\+[1-9]\d{7,14}$/.test(address))return res.sendStatus(400);
      await query("insert into bmc_demo_channel_blocks(channel,address,reason) values(?,?,'Manual suppression') on duplicate key update reason=values(reason)",[channel,address]);
      await query("insert into bmc_demo_audit(action) values('Suppressed channel destination')");res.sendStatus(204);
    });
    app.post("/api/demo/communications/prepare",async(req,res)=>{
      res.sendStatus(await prepareMessage(pool,Number(res.locals.actor.id),req.body));
    });
    app.post("/api/demo/communications/queue-campaign",async(req,res)=>{
      const id=Number(req.body.id);if(!Number.isSafeInteger(id)||id<1)return res.sendStatus(400);
      res.sendStatus(await queueApprovedCampaign(pool,id,text(req.body.sender,254),Number(res.locals.actor.id)));
    });
    app.post("/api/demo/communications/decision",async(req,res)=>{
      if(typeof req.body.approve!=="boolean"||!/^[a-f0-9-]{36}$/.test(String(req.body.id)))return res.sendStatus(400);
      res.sendStatus(await decideMessage(pool,String(req.body.id),Number(res.locals.actor.id),req.body.approve));
    });
    app.get("/api/demo/audit",async(_,res)=>{
      res.json(await query("select id,action,created_at as createdAt from bmc_demo_audit order by id desc limit 200"));
    });
    app.get("/api/demo/enterprise",async(_,res)=>{
      const assets=await query("select id,name,mime,status,created_at as createdAt from bmc_demo_assets order by created_at desc");
      const forms=await query("select id,slug,draft,published from bmc_demo_forms order by updated_at desc");
      const links=await query("select product_id as productId,business_id as businessId from bmc_demo_product_links");
      const org=await query("select organization,plan,subscription_status as subscriptionStatus from bmc_demo_org_settings where id=1");
      const keys=await query("select id,label,revoked,created_at as createdAt from bmc_demo_api_keys order by created_at desc");
      const attribution=await query("select f.slug,count(*) submissions,sum(s.consent) optedIn from bmc_demo_form_submissions s join bmc_demo_forms f on f.id=s.form_id group by f.slug");
      res.json({assets,forms:forms.map((f:any)=>({...f,draft:JSON.parse(f.draft),published:!!f.published})),links,org:org[0]||null,keys,attribution});
    });
    app.post("/api/demo/enterprise/asset",async(_,res)=>{
      res.sendStatus(await saveAsset(pool,Number(res.locals.actor.id),_.body));
    });
    app.post("/api/demo/enterprise/asset-review",async(req,res)=>{
      if(!/^[a-f0-9-]{36}$/.test(String(req.body.id))||typeof req.body.approve!=="boolean")return res.sendStatus(400);
      res.sendStatus(await reviewAsset(pool,String(req.body.id),Number(res.locals.actor.id),req.body.approve));
    });
    app.get("/api/demo/enterprise/assets/:id",async(req,res)=>{
      const rows=await query("select mime,content from bmc_demo_assets where id=?",[req.params.id]);
      if(!rows.length)return res.sendStatus(404);
      res.set("Content-Disposition",'attachment; filename="asset"').type(rows[0].mime).send(rows[0].content);
    });
    app.post("/api/demo/enterprise/form",async(req,res)=>{res.sendStatus(await saveForm(pool,Number(res.locals.actor.id),req.body));});
    app.post("/api/demo/enterprise/publish",async(req,res)=>{res.sendStatus(await publishForm(pool,text(req.body.id,36)));});
    app.post("/api/demo/enterprise/link",async(req,res)=>{res.sendStatus(await linkProduct(pool,Number(req.body.product),Number(req.body.business)));});
    app.post("/api/demo/enterprise/organization",async(req,res)=>{
      const organization=text(req.body.organization),plan=text(req.body.plan,100),status=text(req.body.status,40);
      if(!organization||!plan||!["Trial","Active","Suspended","Cancelled"].includes(status))return res.sendStatus(400);
      await query("insert into bmc_demo_org_settings(id,organization,plan,subscription_status) values(1,?,?,?) on duplicate key update organization=values(organization),plan=values(plan),subscription_status=values(subscription_status)",[organization,plan,status]);
      await query("insert into bmc_demo_audit(action) values('Updated organization subscription record')");res.sendStatus(204);
    });
    app.post("/api/demo/enterprise/key",async(req,res)=>{
      const result=await createApiKey(pool,text(req.body.label,100));
      if(!result)return res.sendStatus(400);res.json(result);
    });
    app.post("/api/demo/enterprise/revoke",async(req,res)=>{
      await query("update bmc_demo_api_keys set revoked=true where id=?",[text(req.body.id,36)]);
      await query("insert into bmc_demo_audit(action) values('Revoked reporting API key')");res.sendStatus(204);
    });
    app.post("/api/demo/enterprise/insight",async(_,res)=>{
      const assistant=demoAssistant();if(!assistant)return res.sendStatus(503);
      const rows=await query("select id,kind,data,created_at as createdAt from bmc_demo_records");
      const parsed=rows.map((r:any)=>({...r,id:Number(r.id),data:JSON.parse(r.data)}));
      const now=new Date(),from=new Date(now.getTime()-29*86400000).toISOString().slice(0,10),to=now.toISOString().slice(0,10);
      const {totals}=dashboardSummary(parsed,{from,to},now);
      const text=await assistant({contacts:totals.contacts,campaigns:totals.campaigns,opportunities:totals.opportunities,
        pendingApprovals:totals.pendingApprovals,pipelineValue:totals.pipelineValue});
      await query("insert into bmc_demo_audit(action) values('Generated controlled aggregate insight')");
      res.json({mode:"test",text});
    });
    app.get("/",(_,res)=>res.sendFile(resolve(process.env.BMC_ASSET_DIR || "dist","mysql-demo.html")));
    app.get("/favicon.ico",(_,res)=>res.redirect(302,"/assets/biozenta-icon.svg"));
    app.use("/assets",express.static(resolve(process.env.BMC_ASSET_DIR || "dist","assets"),{index:false}));
    app.use((err:any,_req:any,res:any,_next:any)=>res.sendStatus(err?.status===413?413:500));
    const stopWorker=process.env.BMC_WORKFLOW_WORKER==="false"?async()=>{}:startWorkflowWorker(pool);
    const stopCommunications=startCommunicationWorker(pool);
    attach(app as unknown as RequestListener);
    return async()=>{await Promise.all([stopWorker(),stopCommunications()]);await pool.end();};
  } catch(e) { await pool.end(); throw e; }
}
