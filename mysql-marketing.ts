import type { Pool, PoolConnection } from "mysql2/promise";
import { createHash, randomUUID } from "node:crypto";

export type EmailBlock = {id:string;type:"heading"|"text"|"button";text:string;url?:string};
export function normalizeBlocks(input:unknown):EmailBlock[] {
  if(!Array.isArray(input)||input.length>40)throw Error("Invalid blocks");
  return input.map((b:any)=>{
    if(!b||!["heading","text","button"].includes(b.type)||typeof b.text!=="string"||b.text.length>5000)
      throw Error("Invalid block");
    let url:string|undefined;
    if(b.type==="button") {
      try {const u=new URL(String(b.url));if(u.protocol!=="https:")throw Error();url=u.toString();} catch {throw Error("Invalid link");}
    }
    return {id:typeof b.id==="string"&&/^[\w-]{1,80}$/.test(b.id)?b.id:randomUUID(),type:b.type,text:b.text,...(url?{url}:{})};
  });
}
export async function initMarketing(db:PoolConnection) {
  await db.execute("create table if not exists bmc_demo_suppressions (email varchar(254) primary key,reason varchar(40) not null,created_at timestamp default current_timestamp) engine=InnoDB");
  await db.execute("create table if not exists bmc_demo_reviews (id bigint unsigned primary key auto_increment,campaign_id bigint unsigned not null,status varchar(30) not null,recipients longtext not null,note varchar(500) not null default '',created_at timestamp default current_timestamp, key campaign_idx(campaign_id)) engine=InnoDB");
  await db.execute("create table if not exists bmc_demo_campaign_versions (id bigint unsigned primary key auto_increment,campaign_id bigint unsigned not null,author_id int not null,content longtext not null,content_hash char(64) not null,created_at timestamp(3) default current_timestamp(3),key campaign_idx(campaign_id,id)) engine=InnoDB");
  await db.execute("create table if not exists bmc_demo_review_context (review_id bigint unsigned primary key,version_id bigint unsigned not null,submitted_by int not null,reviewed_by int null,decided_at timestamp null) engine=InnoDB");
  const [versions]=await db.execute<any[]>("select version from bmc_demo_seed_versions where version='marketing-v3'");
  if(versions.length)return;
  const templates=[
    {name:"Clinical education update",subject:"Your education update",blocks:[
      {id:"intro",type:"heading",text:"Clinical education update"},
      {id:"body",type:"text",text:"Hello {{name}},\nHere is your latest educational update."}]},
    {name:"Institutional follow-up",subject:"Following up on our discussion",blocks:[
      {id:"intro",type:"heading",text:"Thank you for your time"},
      {id:"body",type:"text",text:"Hello {{name}},\nWe look forward to continuing our discussion."}]}
  ];
  await db.beginTransaction();
  try {
    for(const [i,t] of templates.entries()) {
      await db.execute("insert into bmc_demo_records(kind,unique_key,data) values('template',?,?)",["seed-v3:"+i,JSON.stringify(t)]);
      await db.execute("insert into bmc_demo_public_records(seed_key,kind,data) values(?,'template',?)",["marketing-v3:"+i,JSON.stringify(t)]);
    }
    const [campaigns]=await db.execute<any[]>("select id,data from bmc_demo_records where kind='campaign'");
    const [contacts]=await db.execute<any[]>("select data from bmc_demo_records where kind='contact'");
    const [blocked]=await db.execute<any[]>("select email from bmc_demo_suppressions");
    const suppressed=new Set(blocked.map(b=>b.email.toLowerCase()));
    for(const c of campaigns) {
      const data=JSON.parse(c.data);
      if(data.name!=="Demo South education campaign"||data.status!=="Pending approval")continue;
      const recipients=contacts.map(c=>JSON.parse(c.data)).filter(c=>c.list===data.list&&c.consent==="Opted in"&&!suppressed.has(String(c.email).toLowerCase()))
        .map(c=>({email:c.email,name:c.name}));
      await db.execute("insert into bmc_demo_reviews(campaign_id,status,recipients,note) values(?,'Pending approval',?,'Synthetic seed review')",[c.id,JSON.stringify(recipients)]);
    }
    await db.execute("insert into bmc_demo_seed_versions(version) values('marketing-v3')");
    await db.commit();
  } catch(e){await db.rollback();throw e;}
}
function contentHash(data:any) {
  const {status,...content}=data;
  return createHash("sha256").update(JSON.stringify(content)).digest("hex");
}
async function addVersion(db:PoolConnection,id:number,author:number,data:any) {
  const [r]=await db.execute<any>("insert into bmc_demo_campaign_versions(campaign_id,author_id,content,content_hash) values(?,?,?,?)",
    [id,author,JSON.stringify({...data,status:"Draft"}),contentHash(data)]);
  return Number(r.insertId);
}
export async function saveCampaign(pool:Pool,id:number|undefined,author:number,data:any) {
  const db=await pool.getConnection();
  try {
    await db.beginTransaction();
    let key=id;
    if(key) {
      const [rows]=await db.execute<any[]>("select data from bmc_demo_records where id=? and kind='campaign' for update",[key]);
      if(!rows.length)return 404;
      await db.execute("update bmc_demo_reviews set status='Superseded' where campaign_id=? and status in ('Pending approval','Approved','Scheduled')",[key]);
      await db.execute("update bmc_demo_messages set status='excluded',reason='Campaign superseded' where campaign_id=? and status='queued'",[key]);
      await db.execute("update bmc_demo_records set data=? where id=?",[JSON.stringify({...data,status:"Draft"}),key]);
    } else {
      const [r]=await db.execute<any>("insert into bmc_demo_records(kind,data) values('campaign',?)",[JSON.stringify({...data,status:"Draft"})]);
      key=Number(r.insertId);
    }
    await addVersion(db,key,author,data);
    await db.execute("insert into bmc_demo_audit(action) values('Saved campaign version')");
    await db.commit();return 204;
  } catch(e){await db.rollback();throw e;}
  finally {try{await db.rollback();}finally{db.release();}}
}
export async function submitCampaign(pool:Pool,id:number,author:number) {
  const db=await pool.getConnection();
  try {
    await db.beginTransaction();
    const [rows]=await db.execute<any[]>("select data from bmc_demo_records where id=? and kind='campaign' for update",[id]);
    if(!rows.length)return 404;
    const data=JSON.parse(rows[0].data);
    if(data.status!=="Draft"||!data.subject||!data.body||!data.list)return 409;
    const [versions]=await db.execute<any[]>("select id,content_hash from bmc_demo_campaign_versions where campaign_id=? order by id desc limit 1",[id]);
    const version=versions.length&&versions[0].content_hash===contentHash(data)?Number(versions[0].id):await addVersion(db,id,author,data);
    const [contacts]=await db.execute<any[]>("select data from bmc_demo_records where kind='contact'");
    const [suppressed]=await db.execute<any[]>("select email from bmc_demo_suppressions");
    const blocked=new Set(suppressed.map(s=>s.email.toLowerCase()));
    const recipients=contacts.map(c=>JSON.parse(c.data)).filter(c=>c.list===data.list&&c.consent==="Opted in"&&!blocked.has(String(c.email).toLowerCase()))
      .map(c=>({email:c.email,name:c.name,variant:data.variantSubject?
        (createHash("sha256").update(id+":"+String(c.email).toLowerCase()).digest()[0]<128?"A":"B"):"A"}));
    const [review]=await db.execute<any>("insert into bmc_demo_reviews(campaign_id,status,recipients) values(?,'Pending approval',?)",[id,JSON.stringify(recipients)]);
    await db.execute("insert into bmc_demo_review_context(review_id,version_id,submitted_by) values(?,?,?)",[review.insertId,version,author]);
    data.status="Pending approval";
    await db.execute("update bmc_demo_records set data=? where id=?",[JSON.stringify(data),id]);
    await db.execute("insert into bmc_demo_audit(action) values('Submitted campaign for approval with recipient snapshot')");
    await db.commit();return 204;
  } catch(e){await db.rollback();throw e;}
  finally {try{await db.rollback();}finally{db.release();}}
}
export async function reviewCampaign(pool:Pool,id:number,decision:string,note:string,actor:number) {
  const db=await pool.getConnection();
  try {
    await db.beginTransaction();
    const [roles]=await db.execute<any[]>("select role from bmc_demo_user_roles where user_id=? and active=true",[actor]);
    if(roles[0]?.role!=="reviewer")return 403;
    const [rows]=await db.execute<any[]>("select data from bmc_demo_records where id=? and kind='campaign' for update",[id]);
    if(!rows.length)return 404;
    const data=JSON.parse(rows[0].data);
    if(data.status!=="Pending approval")return 409;
    if(decision==="approve"&&data.scheduled&&data.scheduled<=new Date().toISOString().slice(0,10))return 409;
    const [reviews]=await db.execute<any[]>(`select r.id,c.submitted_by,v.content_hash from bmc_demo_reviews r
      join bmc_demo_review_context c on c.review_id=r.id join bmc_demo_campaign_versions v on v.id=c.version_id
      where r.campaign_id=? and r.status='Pending approval' order by r.id desc limit 1 for update`,[id]);
    if(!reviews.length)return 409;
    if(Number(reviews[0].submitted_by)===actor)return 403;
    if(reviews[0].content_hash!==contentHash(data))return 409;
    const status=decision==="reject"?"Rejected":data.scheduled?"Scheduled":"Approved";
    data.status=decision==="reject"?"Draft":status;
    await db.execute("update bmc_demo_reviews set status=?,note=? where id=?",[status,note.slice(0,500),reviews[0].id]);
    await db.execute("update bmc_demo_review_context set reviewed_by=?,decided_at=utc_timestamp() where review_id=?",[actor,reviews[0].id]);
    await db.execute("update bmc_demo_records set data=? where id=?",[JSON.stringify(data),id]);
    await db.execute("insert into bmc_demo_audit(action) values(?)",["Demo campaign review: "+status]);
    await db.commit();return 204;
  } catch(e){await db.rollback();throw e;}
  finally {try{await db.rollback();}finally{db.release();}}
}
export async function recordSuppression(pool:Pool,email:string,reason:string) {
  await pool.execute("insert into bmc_demo_suppressions(email,reason) values(?,?) on duplicate key update reason=values(reason)",[email,reason]);
}
