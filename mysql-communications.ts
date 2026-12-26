import type { Pool, PoolConnection } from "mysql2/promise";
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import nodemailer from "nodemailer";
export type Channel="email"|"sms"|"whatsapp";
type Message={id:string;channel:Channel;sender:string;address:string;subject:string;body:string;template:string;token:string};
type Receipt={id:string;test:boolean};
export type Adapter=(message:Message)=>Promise<Receipt>;
const digest=(s:string)=>createHash("sha256").update(s).digest("hex");
const channelOk=(s:string):s is Channel=>["email","sms","whatsapp"].includes(s);
const addressOk=(c:Channel,s:string)=>c==="email"?/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)&&s.length<=254:/^\+[1-9]\d{7,14}$/.test(s);
const clean=(v:any,n=200)=>typeof v==="string"?v.trim().slice(0,n):"";
const verified=()=>new Set((process.env.BMC_COMM_VERIFIED_SENDERS||"").split(",").map(x=>x.trim()).filter(Boolean));
const approvedTemplate=(channel:string,name:string)=>new Set((process.env.BMC_COMM_APPROVED_TEMPLATES||"").split(",").map(x=>x.trim())).has(channel+":"+name);
export function smtpAdapter(config:{host:string;port:number;user:string;pass:string;origin:string}):Adapter {
  if(!config.host||!config.user||!config.pass||![465,587].includes(config.port)||!/^https:\/\/[a-z0-9.-]+$/i.test(config.origin))
    throw Error("Invalid SMTP configuration");
  const smtp=nodemailer.createTransport({host:config.host,port:config.port,secure:config.port===465,requireTLS:config.port!==465,
    auth:{user:config.user,pass:config.pass},connectionTimeout:10000,socketTimeout:15000});
  return async m=>{
    if(m.channel!=="email")throw Error("Wrong channel");
    const r=await smtp.sendMail({from:m.sender,to:m.address,subject:m.subject,text:m.body+(m.token?"\n\nUnsubscribe: "+config.origin+"/unsubscribe/"+m.token:""),
      headers:{"X-BMC-Message":m.id,...(m.token?{"List-Unsubscribe":"<"+config.origin+"/unsubscribe/"+m.token+">","List-Unsubscribe-Post":"List-Unsubscribe=One-Click"}:{})}});
    if(!r.accepted.length)throw Object.assign(Error("Rejected"),{responseCode:550});
    return {id:String(r.messageId),test:false};
  };
}
export function httpChannelAdapter(url:string,token:string,fetcher:typeof fetch=fetch):Adapter {
  if(new URL(url).protocol!=="https:"||token.length<32)throw Error("Invalid gateway configuration");
  return async m=>{
    const r=await fetcher(url,{method:"POST",redirect:"error",signal:AbortSignal.timeout(10000),
      headers:{Authorization:"Bearer "+token,"Content-Type":"application/json","Idempotency-Key":m.id},
      body:JSON.stringify({id:m.id,channel:m.channel,sender:m.sender,address:m.address,template:m.template,body:m.body})});
    if(r.status===429)throw Object.assign(Error("Rate limited"),{responseCode:429});
    if(!r.ok)throw Error("Unconfirmed gateway result");
    const b:any=await r.json();
    if(b.accepted!==true||typeof b.id!=="string"||!b.id||b.id.length>250)throw Error("Unconfirmed gateway result");
    return {id:b.id,test:false};
  };
}
export const testAdapter:Adapter=async m=>({id:"test:"+m.id,test:true});
// This factory is for a separately authorized production worker. The demo
// worker never calls it, even if provider credentials are present.
export function configuredProvider(channel:Channel,env:NodeJS.ProcessEnv=process.env):Adapter|undefined {
  if(env.BMC_COMM_LIVE_AUTHORIZED!=="true")return;
  if(channel==="email") {
    if(!env.BMC_COMM_SMTP_HOST||!env.BMC_COMM_SMTP_USER||!env.BMC_COMM_SMTP_PASS||!env.BMC_COMM_PUBLIC_ORIGIN)return;
    return smtpAdapter({host:env.BMC_COMM_SMTP_HOST,port:Number(env.BMC_COMM_SMTP_PORT||465),
      user:env.BMC_COMM_SMTP_USER,pass:env.BMC_COMM_SMTP_PASS,origin:env.BMC_COMM_PUBLIC_ORIGIN});
  }
  if(!env.BMC_COMM_GATEWAY_URL||!env.BMC_COMM_GATEWAY_TOKEN)return;
  return httpChannelAdapter(env.BMC_COMM_GATEWAY_URL,env.BMC_COMM_GATEWAY_TOKEN);
}
// The controlled demonstration never dispatches to an external provider.
// Provider adapters are available for separately approved production integration.
export function demoAdapter():Adapter|undefined {
  return process.env.BMC_COMM_MODE==="test"?testAdapter:undefined;
}
export async function initCommunications(db:PoolConnection) {
  for(const sql of [
    "create table if not exists bmc_demo_senders (channel varchar(20) not null,sender varchar(254) not null,primary key(channel,sender)) engine=InnoDB",
    "create table if not exists bmc_demo_destinations (contact_id bigint unsigned not null,channel varchar(20) not null,address varchar(254) not null,proof varchar(500) not null,active boolean not null default true,primary key(contact_id,channel)) engine=InnoDB",
    "create table if not exists bmc_demo_channel_blocks (channel varchar(20) not null,address varchar(254) not null,reason varchar(40) not null,primary key(channel,address)) engine=InnoDB",
    "create table if not exists bmc_demo_messages (id char(36) primary key,source_key varchar(160) not null unique,contact_id bigint unsigned not null,campaign_id bigint unsigned null,version_id bigint unsigned null,channel varchar(20) not null,mode varchar(20) not null,kind varchar(20) not null,sender varchar(254) not null,address varchar(254) not null,payload longtext not null,token varchar(64) not null default '',token_hash char(64) null unique,status varchar(24) not null,author_id int not null,reviewer_id int null,attempts int not null default 0,due datetime(3) not null,lease_until datetime(3) null,receipt varchar(250) not null default '',reason varchar(80) not null default '',created_at timestamp(3) default current_timestamp(3),key queue_idx(status,due)) engine=InnoDB",
    "create table if not exists bmc_demo_delivery_events (event_id varchar(180) primary key,message_id char(36) not null,kind varchar(40) not null,mode varchar(20) not null,created_at timestamp(3) default current_timestamp(3),key message_idx(message_id)) engine=InnoDB"
  ])await db.execute(sql);
}
export async function registerSender(pool:Pool,channel:string,sender:string) {
  if(!channelOk(channel)||!sender||!verified().has(channel+":"+sender))return 400;
  await pool.execute("insert into bmc_demo_senders(channel,sender) values(?,?) on duplicate key update sender=values(sender)",[channel,sender]);return 204;
}
export async function registerDestination(pool:Pool,contact:number,channel:string,address:string,proof:string) {
  if(!Number.isSafeInteger(contact)||!channelOk(channel)||!addressOk(channel,address)||!proof)return 400;
  const [rows]=await pool.execute<any[]>("select id from bmc_demo_records where id=? and kind='contact'",[contact]);
  if(!rows.length)return 404;
  await pool.execute("insert into bmc_demo_destinations(contact_id,channel,address,proof,active) values(?,?,?,?,true) on duplicate key update address=values(address),proof=values(proof),active=true",
    [contact,channel,address,proof.slice(0,500)]);return 204;
}
async function eligible(db:Pool|PoolConnection,contactId:number,channel:Channel,address:string,kind:string) {
  const [contacts]=await db.execute<any[]>("select data from bmc_demo_records where id=? and kind='contact'",[contactId]);
  if(!contacts.length)return false;
  const c=JSON.parse(contacts[0].data);
  if(c.consent==="Opted out")return false;
  const [blocks]=await db.execute<any[]>("select address from bmc_demo_channel_blocks where channel=? and address=?",[channel,address]);
  if(blocks.length)return false;
  if(channel==="email") {
    const [s]=await db.execute<any[]>("select email from bmc_demo_suppressions where email=?",[address]);
    return !s.length&&c.email===address&&(kind==="transactional"||c.consent==="Opted in");
  }
  const [dest]=await db.execute<any[]>("select address from bmc_demo_destinations where contact_id=? and channel=? and active=true",[contactId,channel]);
  return !!dest.length&&dest[0].address===address;
}
export async function prepareMessage(pool:Pool,actor:number,b:any,campaign?:{review:number;contact:number;address:string;subject:string;body:string}) {
  const channel=campaign?"email":clean(b.channel) as Channel,kind=campaign?"marketing":clean(b.kind);
  const sender=clean(b.sender,254),contact=campaign?.contact||Number(b.contact);
  const subject=campaign?.subject||clean(b.subject),body=campaign?.body||clean(b.body,50000),template=clean(b.template);
  if(!channelOk(channel)||!["marketing","transactional"].includes(kind)||!Number.isSafeInteger(contact)||!body||
    (channel==="email"&&!subject)||(channel!=="email"&&(!template||!approvedTemplate(channel,template))))return 400;
  const [senders]=await pool.execute<any[]>("select sender from bmc_demo_senders where channel=? and sender=?",[channel,sender]);
  if(!senders.length||!verified().has(channel+":"+sender))return 409;
  const [contacts]=await pool.execute<any[]>("select data from bmc_demo_records where id=? and kind='contact'",[contact]);
  if(!contacts.length)return 404;
  const c=JSON.parse(contacts[0].data);
  const [dest]=channel==="email"?[[]]:await pool.execute<any[]>("select address from bmc_demo_destinations where contact_id=? and channel=?",[contact,channel]);
  const address=campaign?.address||(channel==="email"?c.email:dest[0]?.address);
  if(!address||!await eligible(pool,contact,channel,address,kind))return 409;
  const id=randomUUID(),token=kind==="marketing"?randomBytes(24).toString("hex"):"";
  const source=campaign?"review:"+campaign.review+":"+contact:"request:"+id;
  try {
    await pool.execute("insert into bmc_demo_messages(id,source_key,contact_id,channel,mode,kind,sender,address,payload,token,token_hash,status,author_id,due) values(?,?,?,?,?,?,?,?,?,?,?,'pending',?,utc_timestamp(3))",
      [id,source,contact,channel,"test",kind,sender,address,JSON.stringify({subject,body,template}),token,token?digest(token):null,actor]);
  } catch(e:any){if(e.code==="ER_DUP_ENTRY")return 409;throw e;}
  return 204;
}
export async function queueApprovedCampaign(pool:Pool,id:number,sender:string,actor:number) {
  if(!verified().has("email:"+sender))return 400;
  const db=await pool.getConnection();
  try {
    await db.beginTransaction();
    const [campaigns]=await db.execute<any[]>("select data from bmc_demo_records where id=? and kind='campaign' for update",[id]);
    if(!campaigns.length)return 404;
    const data=JSON.parse(campaigns[0].data);
    if(!["Approved","Scheduled"].includes(data.status))return 409;
    const [reviews]=await db.execute<any[]>(`select r.id,r.recipients,c.reviewed_by,c.version_id from bmc_demo_reviews r
      join bmc_demo_review_context c on c.review_id=r.id where r.campaign_id=? and r.status in ('Approved','Scheduled') order by r.id desc limit 1`,[id]);
    const [senders]=await db.execute<any[]>("select sender from bmc_demo_senders where channel='email' and sender=?",[sender]);
    if(!reviews.length||!reviews[0].reviewed_by||!senders.length)return 409;
    const review=reviews[0], recipients=JSON.parse(review.recipients);
    const [contacts]=await db.execute<any[]>("select id,data from bmc_demo_records where kind='contact'");
    const byEmail=new Map(contacts.map(c=>[JSON.parse(c.data).email,Number(c.id)]));
    let added=0;
    for(const recipient of recipients) {
      const contact=byEmail.get(recipient.email);
      if(!contact||!await eligible(db,contact,"email",recipient.email,"marketing"))continue;
      const token=randomBytes(24).toString("hex"),subject=recipient.variant==="B"?data.variantSubject:data.subject;
      const payload={subject:String(subject||data.subject).replaceAll("{{name}}",recipient.name),
        body:String(data.body).replaceAll("{{name}}",recipient.name),template:""};
      const [r]=await db.execute<any>("insert into bmc_demo_messages(id,source_key,contact_id,campaign_id,version_id,channel,mode,kind,sender,address,payload,token,token_hash,status,author_id,reviewer_id,due) values(?,?,?,?,?,'email','test','marketing',?,?,?,?,?,'queued',?,?,?) on duplicate key update source_key=values(source_key)",
        [randomUUID(),"review:"+review.id+":"+contact,contact,id,review.version_id,sender,recipient.email,JSON.stringify(payload),token,digest(token),actor,review.reviewed_by,data.scheduled?data.scheduled+" 00:00:00":new Date()]);
      if(r.affectedRows===1)added++;
    }
    await db.execute("insert into bmc_demo_audit(action) values(?)",["Queued approved campaign test messages: "+added]);
    await db.commit();return 204;
  } catch(e){await db.rollback();throw e;}finally{try{await db.rollback();}finally{db.release();}}
}
export async function decideMessage(pool:Pool,id:string,actor:number,approve:boolean) {
  const db=await pool.getConnection();
  try {
    await db.beginTransaction();
    const [role]=await db.execute<any[]>("select role from bmc_demo_user_roles where user_id=? and active=true",[actor]);
    const [rows]=await db.execute<any[]>("select author_id,status from bmc_demo_messages where id=? for update",[id]);
    if(role[0]?.role!=="reviewer"||!rows.length||Number(rows[0].author_id)===actor)return 403;
    if(rows[0].status!=="pending")return 409;
    await db.execute("update bmc_demo_messages set status=?,reviewer_id=? where id=?",[approve?"queued":"rejected",actor,id]);
    await db.execute("insert into bmc_demo_audit(action) values(?)",["Communication "+(approve?"approved":"rejected")]);
    await db.commit();return 204;
  } catch(e){await db.rollback();throw e;}finally{try{await db.rollback();}finally{db.release();}}
}
export async function communicationTick(pool:Pool,adapter:Adapter|undefined) {
  if(!adapter)return false;
  const [org]=await pool.execute<any[]>("select subscription_status from bmc_demo_org_settings where id=1");
  if(org.length&&["Suspended","Cancelled"].includes(org[0].subscription_status))return false;
  // An interrupted submission has an ambiguous outcome and is never retried automatically.
  await pool.execute("update bmc_demo_messages set status='unknown',reason='Interrupted submission' where status='processing' and lease_until<=utc_timestamp(3)");
  const db=await pool.getConnection();let msg:any;
  try {
    await db.beginTransaction();
    const [rows]=await db.execute<any[]>("select * from bmc_demo_messages where status='queued' and due<=utc_timestamp(3) order by due,id limit 1 for update");
    if(!rows.length){await db.commit();return false;}
    msg=rows[0];
    await db.execute("update bmc_demo_messages set status='processing',attempts=attempts+1,lease_until=date_add(utc_timestamp(3),interval 60 second) where id=?",[msg.id]);
    await db.commit();
  } catch(e){await db.rollback();throw e;}finally{db.release();}
  let status="excluded",receipt="",reason="Eligibility changed";
  let current=true;
  if(msg.campaign_id) {
    const [versions]=await pool.execute<any[]>(`select v.id from bmc_demo_campaign_versions v join bmc_demo_review_context c on c.version_id=v.id
      join bmc_demo_reviews r on r.id=c.review_id where v.campaign_id=? and v.id=? and r.status in ('Approved','Scheduled')
      and v.id=(select max(v2.id) from bmc_demo_campaign_versions v2 where v2.campaign_id=v.campaign_id)`,[msg.campaign_id,msg.version_id]);
    current=!!versions.length;
  }
  const payload=JSON.parse(msg.payload);
  if(current&&msg.mode==="test"&&(msg.channel==="email"||approvedTemplate(msg.channel,payload.template))&&await eligible(pool,Number(msg.contact_id),msg.channel,msg.address,msg.kind)&&verified().has(msg.channel+":"+msg.sender)) {
    try {
      const result=await adapter({id:msg.id,channel:msg.channel,sender:msg.sender,address:msg.address,...payload,token:msg.token});
      status=result.test?"test_accepted":"unknown";receipt=result.id;reason=result.test?"Controlled test adapter":"Unexpected live receipt";
    } catch(e:any) {
      const code=Number(e.responseCode);
      status=code>=400&&code<500&&Number(msg.attempts)<2?"queued":code>=500&&code<600?"rejected":"unknown";
      reason=status==="queued"?"Retryable rejection":"Unconfirmed or rejected";
    }
  }
  await pool.execute("update bmc_demo_messages set status=?,receipt=?,reason=?,lease_until=null,due=date_add(utc_timestamp(3),interval 30 second) where id=? and status='processing'",
    [status,receipt.slice(0,250),reason,msg.id]);
  return true;
}
export function startCommunicationWorker(pool:Pool) {
  const adapter=demoAdapter();if(!adapter)return async()=>{};
  let running:Promise<void>|undefined,stopped=false;
  const tick=()=>{if(stopped||running)return;running=(async()=>{for(let i=0;i<50&&!stopped;i++)if(!await communicationTick(pool,adapter))break;})()
    .catch(()=>console.error("MySQL communication worker tick failed")).finally(()=>{running=undefined;});};
  const timer=setInterval(tick,1000);timer.unref();tick();
  return async()=>{stopped=true;clearInterval(timer);await running;};
}
export function verifyEvent(raw:Buffer,time:string,signature:string,key:string) {
  if(key.length<32||!/^\d{13}$/.test(time)||Math.abs(Date.now()-Number(time))>300000||! /^[a-f0-9]{64}$/.test(signature))return false;
  return timingSafeEqual(createHmac("sha256",key).update(time+".").update(raw).digest(),Buffer.from(signature,"hex"));
}
export async function reconcileEvent(pool:Pool,b:any) {
  const event=clean(b.event,180),id=clean(b.message,36),kind=clean(b.kind,40);
  if(!event||!/^[a-f0-9-]{36}$/.test(id)||!["delivered","hard_bounce","soft_bounce","complaint","unsubscribed","opened","clicked"].includes(kind))return 400;
  const db=await pool.getConnection();
  try {
    await db.beginTransaction();
    const [rows]=await db.execute<any[]>("select channel,address,mode,status from bmc_demo_messages where id=? for update",[id]);
    if(!rows.length||!["test_accepted","unknown"].includes(rows[0].status)||b.mode!=="test")return 404;
    const m=rows[0];
    try{await db.execute("insert into bmc_demo_delivery_events(event_id,message_id,kind,mode) values(?,?,?,'test')",[event,id,kind]);}
    catch(e:any){if(e.code==="ER_DUP_ENTRY"){await db.commit();return 204;}throw e;}
    if(["hard_bounce","complaint","unsubscribed"].includes(kind)) {
      await db.execute("insert into bmc_demo_channel_blocks(channel,address,reason) values(?,?,?) on duplicate key update reason=values(reason)",[m.channel,m.address,kind]);
      if(m.channel==="email")await db.execute("insert into bmc_demo_suppressions(email,reason) values(?,?) on duplicate key update reason=values(reason)",[m.address,kind]);
    }
    await db.commit();return 204;
  } catch(e){await db.rollback();throw e;}finally{try{await db.rollback();}finally{db.release();}}
}
export async function unsubscribeMessage(pool:Pool,token:string) {
  if(!/^[a-f0-9]{48}$/.test(token))return;
  const [rows]=await pool.execute<any[]>("select address from bmc_demo_messages where token_hash=? and kind='marketing'",[digest(token)]);
  if(rows.length)await pool.execute("insert into bmc_demo_suppressions(email,reason) values(?,'Unsubscribe') on duplicate key update reason=values(reason)",[rows[0].address]);
}
