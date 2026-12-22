import express, { type Express } from "express";
import helmet from "helmet";
import { createPool } from "mysql2/promise";
import argon from "argon2";
import { createHash, randomBytes } from "node:crypto";
import { resolve } from "node:path";
import type { RequestListener } from "node:http";
import { parse } from "csv-parse/sync";

const kinds = ["contact","list","segment","campaign","workflow","deal","business","product","territory","event","followup"] as const;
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
    return {name,email:address,list:text(input.list),description};
  }
  if (kind === "segment") {
    const field = input.field === "list" ? "list" : "email";
    const value = text(input.value);
    if (!value) throw Error("INVALID");
    return {name,field,value};
  }
  if (kind === "campaign") return {name,subject:text(input.subject),body:text(input.body,50000),list:text(input.list),scheduled:text(input.scheduled,40),status:"Draft"};
  if (kind === "workflow") {
    const nodes = Array.isArray(input.nodes) ? input.nodes.slice(0,30).map((n:any) => ({
      type:text(n.type,20),label:text(n.label),minutes:Math.max(0,Math.min(525600,Number(n.minutes)||0))
    })) : [];
    if (nodes[0]?.type !== "trigger" || !nodes.some((n:any)=>n.type==="action") ||
      nodes.some((n:any)=>!["trigger","condition","action","delay"].includes(n.type) || !n.label)) throw Error("INVALID");
    return {name,nodes,status:"Configured"};
  }
  if (kind === "deal") {
    const stage = stages.includes(input.stage) ? input.stage : "New";
    const amount = Number(input.amount || 0);
    if (!Number.isFinite(amount) || amount < 0) throw Error("INVALID");
    return {name,stage,amount,description};
  }
  if (kind === "business") {
    if (!["Distributor","Customer","Institution"].includes(input.type)) throw Error("INVALID");
    return {name,type:input.type,territory:text(input.territory),description};
  }
  if (kind === "event" || kind === "followup") {
    const date = text(input.date,40);
    if (!date || Number.isNaN(Date.parse(date))) throw Error("INVALID");
    return {name,date,description,status:"Open"};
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
    const users = await query("select id,email,secret from bmc_demo_users limit 2");
    if (!users.length) await query("insert into bmc_demo_users(email,secret) values(?,?)",[adminEmail,await argon.hash(password)]);
    else if (users.length !== 1 || users[0].email !== adminEmail) throw Error("Database belongs to another demo account");
    else if (!await argon.verify(users[0].secret,password)) {
      const secret=await argon.hash(password);
      await init.beginTransaction();
      try {
        await init.execute("update bmc_demo_users set secret=? where id=?",[secret,users[0].id]);
        await init.execute("delete from bmc_demo_sessions where user_id=?",[users[0].id]);
        await init.execute("insert into bmc_demo_audit(action) values('Administrator credential rotated')");
        await init.commit();
      } catch(e) { await init.rollback(); throw e; }
    }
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
    } finally {
      try { if (locked) await init.execute("select release_lock(?)",[lockName]); }
      finally { init.release(); }
    }
    const app: Express = express();
    app.disable("x-powered-by");
    app.use(helmet(),express.json({limit:"1mb"}));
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
      const rows=await query("select id,secret from bmc_demo_users where email=?",[key]);
      if (!rows.length || !await argon.verify(rows[0].secret,String(req.body?.password||""))) return res.sendStatus(401);
      const token=randomBytes(32).toString("hex");
      await query("insert into bmc_demo_sessions(hash,user_id,expires) values(?,?,date_add(utc_timestamp(),interval 8 hour))",[hash(token),rows[0].id]);
      res.cookie("bmc_sid",token,{httpOnly:true,secure:origin.startsWith("https:"),sameSite:"strict",path:"/",maxAge:28800000});
      return res.sendStatus(204);
    });
    app.use("/api",async(req,res,next)=>{
      const token=(req.headers.cookie||"").match(/(?:^|; )bmc_sid=([a-f0-9]{64})(?:;|$)/)?.[1];
      if (!token || !(await query("select user_id from bmc_demo_sessions where hash=? and expires>utc_timestamp()",[hash(token)])).length) return res.sendStatus(401);
      res.locals.session=hash(token); next();
    });
    app.get("/api/me",(_,res)=>res.json({email:adminEmail,role:"admin",demonstration:true}));
    app.post("/api/logout",async(_,res)=>{
      await query("delete from bmc_demo_sessions where hash=?",[res.locals.session]);
      res.clearCookie("bmc_sid",{path:"/"}); res.sendStatus(204);
    });
    app.get("/api/demo/records",async(_,res)=>{
      const rows=await query("select id,kind,data,created_at as createdAt,updated_at as updatedAt from bmc_demo_records order by id");
      res.json(rows.map((r:any)=>({...r,id:Number(r.id),data:JSON.parse(r.data)})));
    });
    app.post("/api/demo/records",async(req,res)=>{
      const kind=req.body?.kind as Kind;
      if (!kinds.includes(kind)) return res.sendStatus(400);
      let data:Record<string,unknown>;
      try { data=validate(kind,req.body.data); } catch { return res.sendStatus(400); }
      const id=Number(req.body.id||0);
      if (id && (!Number.isSafeInteger(id)||id<1)) return res.sendStatus(400);
      const unique=kind==="contact"?data.email:kind==="list"?String(data.name).toLowerCase():null;
      try {
        if (id) {
          const rows=await query("select data from bmc_demo_records where id=? and kind=?",[id,kind]);
          if (!rows.length) return res.sendStatus(404);
          const old=JSON.parse(rows[0].data);
          if (kind==="campaign" && old.status!=="Draft") return res.sendStatus(409);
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
      const connection=await pool.getConnection();
      let added=0, duplicates=0;
      try {
        await connection.beginTransaction();
        for (const c of contacts) {
          try {
            await connection.execute("insert into bmc_demo_records(kind,unique_key,data) values('contact',?,?)",[String(c.email),JSON.stringify(c)]);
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
      const rows=await query("select data from bmc_demo_records where id=? and kind='campaign'",[id]);
      if (!rows.length) return res.sendStatus(404);
      const data=JSON.parse(rows[0].data);
      if (data.status!=="Draft" || !data.subject || !data.body) return res.sendStatus(409);
      data.status="Pending approval";
      await query("update bmc_demo_records set data=? where id=?",[JSON.stringify(data),id]);
      await query("insert into bmc_demo_audit(action) values('Submitted campaign for approval')");
      res.sendStatus(204);
    });
    app.get("/",(_,res)=>res.sendFile(resolve(process.env.BMC_ASSET_DIR || "dist","mysql-demo.html")));
    app.get("/favicon.ico",(_,res)=>res.redirect(302,"/assets/biozenta-icon.svg"));
    app.use("/assets",express.static(resolve(process.env.BMC_ASSET_DIR || "dist","assets"),{index:false}));
    app.use((err:any,_req:any,res:any,_next:any)=>res.sendStatus(err?.status===413?413:500));
    attach(app as unknown as RequestListener);
    return async()=>{ await pool.end(); };
  } catch(e) { await pool.end(); throw e; }
}
