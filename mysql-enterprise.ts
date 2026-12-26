import type { Pool, PoolConnection } from "mysql2/promise";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { enqueueContact } from "./mysql-flow-runtime";
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
const str=(v:any,n=200)=>typeof v==="string"?v.trim().slice(0,n):"";
const email=(s:string)=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)&&s.length<=254;
export async function initEnterprise(db:PoolConnection) {
  for(const sql of [
    "create table if not exists bmc_demo_assets (id char(36) primary key,name varchar(200) not null,mime varchar(60) not null,content longblob not null,status varchar(24) not null,author_id int not null,reviewer_id int null,created_at timestamp default current_timestamp) engine=InnoDB",
    "create table if not exists bmc_demo_forms (id char(36) primary key,slug varchar(80) not null unique,draft longtext not null,published longtext null,author_id int not null,updated_at timestamp default current_timestamp on update current_timestamp) engine=InnoDB",
    "create table if not exists bmc_demo_form_submissions (id char(36) primary key,form_id char(36) not null,email varchar(254) not null,consent boolean not null,contact_id bigint unsigned not null,created_at timestamp default current_timestamp) engine=InnoDB",
    "create table if not exists bmc_demo_product_links (product_id bigint unsigned not null,business_id bigint unsigned not null,primary key(product_id,business_id)) engine=InnoDB",
    "create table if not exists bmc_demo_org_settings (id int primary key,organization varchar(200) not null,plan varchar(100) not null,subscription_status varchar(40) not null) engine=InnoDB",
    "create table if not exists bmc_demo_api_keys (id char(36) primary key,label varchar(100) not null,hash char(64) not null unique,revoked boolean not null default false,created_at timestamp default current_timestamp) engine=InnoDB"
  ])await db.execute(sql);
}
async function audit(db:Pool|PoolConnection,action:string) {
  await db.execute("insert into bmc_demo_audit(action) values(?)",[action.slice(0,200)]);
}
export async function workspaceSuspended(db:Pool|PoolConnection) {
  const [rows]=await db.execute<any[]>("select subscription_status from bmc_demo_org_settings where id=1");
  return !!rows.length&&["Suspended","Cancelled"].includes(rows[0].subscription_status);
}
export async function saveAsset(pool:Pool,actor:number,b:any) {
  const name=str(b.name),mime=str(b.mime,60),encoded=str(b.content,1000000);
  if(!name||!["image/png","image/jpeg","application/pdf"].includes(mime)||!encoded||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))return 400;
  const content=Buffer.from(encoded,"base64");
  const valid=mime==="image/png"?content.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex")):
    mime==="image/jpeg"?content.subarray(0,3).equals(Buffer.from("ffd8ff","hex")):content.subarray(0,5).toString()==="%PDF-";
  if(!valid||content.length>700000)return 400;
  await pool.execute("insert into bmc_demo_assets(id,name,mime,content,status,author_id) values(?,?,?,?,'Pending',?)",[randomUUID(),name,mime,content,actor]);
  await audit(pool,"Uploaded asset for review");return 204;
}
export async function reviewAsset(pool:Pool,id:string,actor:number,approve:boolean) {
  const db=await pool.getConnection();
  try {
    await db.beginTransaction();
    const [roles]=await db.execute<any[]>("select role from bmc_demo_user_roles where user_id=? and active=true",[actor]);
    const [rows]=await db.execute<any[]>("select author_id,status from bmc_demo_assets where id=? for update",[id]);
    if(roles[0]?.role!=="reviewer"||!rows.length||Number(rows[0].author_id)===actor)return 403;
    if(rows[0].status!=="Pending")return 409;
    await db.execute("update bmc_demo_assets set status=?,reviewer_id=? where id=?",[approve?"Approved":"Rejected",actor,id]);
    await audit(db,"Asset "+(approve?"approved":"rejected"));await db.commit();return 204;
  }catch(e){await db.rollback();throw e;}finally{try{await db.rollback();}finally{db.release();}}
}
export async function saveForm(pool:Pool,actor:number,b:any) {
  const slug=str(b.slug,80).toLowerCase(),title=str(b.title),description=str(b.description,2000),list=str(b.list);
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)||!title||!list)return 400;
  const draft={title,description,list,campaignId:Number(b.campaignId)||null};
  if(draft.campaignId&&!Number.isSafeInteger(draft.campaignId))return 400;
  if(draft.campaignId) {
    const [c]=await pool.execute<any[]>("select id from bmc_demo_records where id=? and kind='campaign'",[draft.campaignId]);
    if(!c.length)return 400;
  }
  try {
    if(b.id) {
      const [r]=await pool.execute<any>("update bmc_demo_forms set draft=? where id=? and slug=?",[JSON.stringify(draft),str(b.id,36),slug]);
      if(!r.affectedRows)return 404;
    } else await pool.execute("insert into bmc_demo_forms(id,slug,draft,author_id) values(?,?,?,?)",[randomUUID(),slug,JSON.stringify(draft),actor]);
  }catch(e:any){if(e.code==="ER_DUP_ENTRY")return 409;throw e;}
  await audit(pool,"Saved form draft");return 204;
}
export async function publishForm(pool:Pool,id:string) {
  const [r]=await pool.execute<any>("update bmc_demo_forms set published=draft where id=?",[id]);
  if(!r.affectedRows)return 404;
  await audit(pool,"Published form");return 204;
}
const escape=(s:string)=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
export async function formPage(pool:Pool,slug:string) {
  const [rows]=await pool.execute<any[]>("select published from bmc_demo_forms where slug=? and published is not null",[slug]);
  if(!rows.length)return null;
  const f=JSON.parse(rows[0].published);
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(f.title)}</title>
  <body><main><h1>${escape(f.title)}</h1><p>${escape(f.description)}</p><form method="post">
  <p><label>Name <input name="name" required maxlength="200"></label></p><p><label>Email <input type="email" name="email" required maxlength="254"></label></p>
  <p><label><input type="checkbox" name="consent" value="yes"> I agree to receive marketing emails.</label></p><button>Submit</button></form></main></body></html>`;
}
export async function submitForm(pool:Pool,slug:string,b:any) {
  const name=str(b.name),address=str(b.email,254).toLowerCase(),consent=b.consent==="yes";
  if(!name||!email(address))return 400;
  const db=await pool.getConnection();
  try {
    await db.beginTransaction();
    if(await workspaceSuspended(db))return 423;
    const [forms]=await db.execute<any[]>("select id,published from bmc_demo_forms where slug=? and published is not null for update",[slug]);
    if(!forms.length)return 404;
    const f=JSON.parse(forms[0].published);
    const [existing]=await db.execute<any[]>("select id from bmc_demo_records where kind='contact' and unique_key=? for update",[address]);
    let contact=Number(existing[0]?.id);
    if(!contact) {
      const data={name,email:address,list:f.list,consent:consent?"Opted in":"Unknown",sourceForm:forms[0].id,sourceCampaign:f.campaignId};
      const [r]=await db.execute<any>("insert into bmc_demo_records(kind,unique_key,data) values('contact',?,?)",[address,JSON.stringify(data)]);
      contact=Number(r.insertId);await enqueueContact(db,contact);
    }
    // An existing contact's consent is never silently changed by a form submission.
    await db.execute("insert into bmc_demo_form_submissions(id,form_id,email,consent,contact_id) values(?,?,?,?,?)",[randomUUID(),forms[0].id,address,consent,contact]);
    await audit(db,"Received form submission");await db.commit();return 204;
  }catch(e:any){await db.rollback();if(e.code==="ER_DUP_ENTRY")return 409;throw e;}finally{try{await db.rollback();}finally{db.release();}}
}
export async function linkProduct(pool:Pool,product:number,business:number) {
  const [rows]=await pool.execute<any[]>("select id,kind from bmc_demo_records where id in (?,?)",[product,business]);
  if(!rows.some(r=>Number(r.id)===product&&r.kind==="product")||!rows.some(r=>Number(r.id)===business&&r.kind==="business"))return 400;
  await pool.execute("insert into bmc_demo_product_links(product_id,business_id) values(?,?) on duplicate key update product_id=values(product_id)",[product,business]);
  await audit(pool,"Linked product and business account");return 204;
}
export async function createApiKey(pool:Pool,label:string) {
  if(!label)return null;
  const id=randomUUID(),key=randomBytes(32).toString("hex");
  await pool.execute("insert into bmc_demo_api_keys(id,label,hash) values(?,?,?)",[id,label,hash(key)]);
  await audit(pool,"Created read-only reporting API key");return {id,key};
}
export async function validApiKey(pool:Pool,key:string) {
  if(!/^[a-f0-9]{64}$/.test(key))return false;
  const [rows]=await pool.execute<any[]>("select id from bmc_demo_api_keys where hash=? and revoked=false",[hash(key)]);return !!rows.length;
}
