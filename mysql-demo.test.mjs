import { chromium } from "playwright";
import { cp, mkdtemp, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import mysql from "mysql2/promise";

if (!process.env.BMC_MYSQL_URL) throw Error("Set BMC_MYSQL_URL to a dedicated test database");
const url=new URL(process.env.BMC_MYSQL_URL);
if (url.hostname!=="127.0.0.1" || !url.pathname.endsWith("_test")) throw Error("Use a loopback database ending in _test");
const admin=await mysql.createConnection(process.env.BMC_MYSQL_URL);
const name="bmc_"+randomUUID().replaceAll("-","")+"_test";
await admin.query("create database `"+name+"` character set utf8mb4");
url.pathname="/"+name;
const testUrl=url.toString();
const folder=await mkdtemp(join(tmpdir(),"biozenta-mysql-"));
const origin="http://127.0.0.1:3199", email="admin@example.invalid";
let password=randomUUID();
let child, browser, logs="";
const launch=()=>{
  const p=spawn(process.execPath,[join(folder,"server-entry.js")],{cwd:folder,env:{...process.env,
    PORT:"3199",BMC_DB_DRIVER:"",BMC_MYSQL_URL:"",DATABASE_URL:testUrl,BMC_DEMO_DATABASE_CONFIRM:"isolated",BMC_ORIGIN:origin,
    ADMIN_EMAIL:email,ADMIN_PASSWORD:password},stdio:["ignore","pipe","pipe"]});
  p.stdout.on("data",x=>logs+=x);p.stderr.on("data",x=>logs+=x);return p;
};
const wait=async()=>{for(let i=0;i<120;i++){try{if((await fetch(origin+"/ready")).status===204)return;}catch{} await new Promise(r=>setTimeout(r,500));}throw Error("Readiness timed out: "+logs.slice(-400));};
try {
  await cp("dist",folder,{recursive:true});
  child=launch();
  let early;
  for(let i=0;i<100;i++){
    try { early=await fetch(origin+"/api/login",{method:"POST",headers:{"Content-Type":"application/json",Origin:origin},body:JSON.stringify({email,password})});break; }
    catch { await new Promise(r=>setTimeout(r,100)); }
  }
  assert.equal(early?.status,204,"cold-start login");
  await wait();
  for(const path of ["/server-entry.js","/schema.sql","/node_modules/argon2/package.json"])
    assert.equal((await fetch(origin+path)).status,404,path);
  const post=async(path,data,cookie="")=>fetch(origin+"/api/"+path,{method:"POST",headers:{"Content-Type":"application/json",Origin:origin,Cookie:cookie},body:JSON.stringify(data)});
  const publicResponse=await fetch(origin+"/api/demo/public");
  assert.equal(publicResponse.status,200);
  const publicDemo=await publicResponse.json();
  assert.equal(publicDemo.enabled,true);
  assert.ok(publicDemo.records.some(x=>x.kind==="contact"));
  assert.ok(!JSON.stringify(publicDemo).includes(email));
  assert.equal((await post("demo/records",{kind:"list",data:{name:"Unauthorized"}})).status,401);
  assert.equal((await fetch(origin+"/api/demo/records")).status,401);
  assert.equal((await fetch(origin+"/api/login",{method:"POST",headers:{"Content-Type":"application/json",Origin:"https://other.invalid"},body:JSON.stringify({email,password})})).status,403);
  const login=await post("login",{email,password});assert.equal(login.status,204);
  const cookie=login.headers.get("set-cookie").split(";")[0];
  const id=randomUUID();
  for(const [kind,data] of [
    ["contact",{name:"Sample "+id,email:id+"@example.invalid",list:"Clinicians"}],
    ["segment",{name:"Clinician segment",field:"list",value:"Clinicians"}],
    ["campaign",{name:"Sample draft",subject:"Preview",body:"Hello",list:"Clinicians"}],
    ["workflow",{name:"Follow-up flow",nodes:[{type:"trigger",label:"New contact"},{type:"action",label:"Create follow-up"}]}],
    ["deal",{name:"Sample opportunity",stage:"Qualified",amount:1200}],
    ["business",{name:"Sample distributor",type:"Distributor"}],
    ["event",{name:"Sample meeting",date:"2030-01-01"}]
  ]) assert.equal((await post("demo/records",{kind,data},cookie)).status,204,kind);
  assert.equal((await post("demo/import",{csv:"name,email,list\nImported sample,"+randomUUID()+"@example.invalid,Clinicians"},cookie)).status,200);
  const records=await (await fetch(origin+"/api/demo/records",{headers:{Cookie:cookie}})).json();
  assert.ok(!JSON.stringify(await (await fetch(origin+"/api/demo/public")).json()).includes(id),"private records must not appear publicly");
  const campaign=records.filter(x=>x.kind==="campaign").at(-1);
  assert.equal((await post("demo/campaign-submit",{id:campaign.id},cookie)).status,204);
  const deal=records.filter(x=>x.kind==="deal").at(-1);
  assert.equal((await post("demo/records",{kind:"deal",id:deal.id,data:{...deal.data,stage:"Proposal"}},cookie)).status,204);
  const db=await mysql.createConnection(testUrl);
  try {const [rows]=await db.execute("select count(*) n from bmc_demo_records where unique_key=?",[id+"@example.invalid"]);assert.equal(Number(rows[0].n),1);}finally{await db.end();}
  browser=await chromium.launch({channel:"chrome"});
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const browserErrors=[];page.on("pageerror",e=>browserErrors.push(e.message));
  const home=await page.goto(origin);
  try { await page.getByRole("heading",{name:"Overview"}).waitFor({timeout:10000}); }
  catch { throw Error("Public home unavailable: HTTP "+home.status()+"; "+(await page.locator("body").innerText()).slice(0,200)+"; "+browserErrors.join("; ")); }
  await page.getByText("Public demo · Read-only").waitFor();
  await mkdir("verification-screenshots",{recursive:true});
  await page.screenshot({path:"verification-screenshots/mysql-public-home.png",fullPage:true});
  await page.getByRole("button",{name:"Contacts",exact:true}).click();
  await page.getByRole("button",{name:"View",exact:true}).first().click();
  assert.equal(await page.getByRole("button",{name:"Save record"}).count(),0);
  await page.getByRole("button",{name:"Close",exact:true}).click();
  await page.getByRole("button",{name:"Workspace sign in"}).click();
  await page.getByLabel("Email").waitFor();
  await page.getByLabel("Email").fill(email);await page.getByLabel("Password").fill(password);
  await page.getByRole("button",{name:"Sign in"}).click();await page.getByRole("heading",{name:"Overview"}).waitFor();
  await mkdir("verification-screenshots",{recursive:true});await page.screenshot({path:"verification-screenshots/mysql-desktop.png",fullPage:true});
  await page.getByRole("button",{name:"Contacts",exact:true}).click();await page.getByText("Sample "+id).waitFor();
  await page.setViewportSize({width:390,height:844});await page.getByRole("button",{name:"Open navigation"}).click();
  await page.getByRole("button",{name:"Campaigns",exact:true}).click();await page.getByText("Pending approval").last().waitFor();
  await page.screenshot({path:"verification-screenshots/mysql-mobile.png",fullPage:true});
  await page.getByRole("button",{name:"Sign out"}).click();await page.getByRole("heading",{name:"Overview"}).waitFor();
  await page.getByText("Public demo · Read-only").waitFor();
  assert.equal((await post("logout",{},cookie)).status,204);
  const oldPassword=password;
  child.kill();await once(child,"exit");password=randomUUID();
  child=launch();await wait();
  assert.equal((await post("login",{email,password:oldPassword})).status,401);
  assert.equal((await post("login",{email,password})).status,204);
  console.log("MySQL standalone startup, auth, access controls, persistence, import, campaign, workflow, CRM, business, calendar and Chrome PASS");
} finally {
  if(browser)await browser.close();
  if(child&&!child.killed)child.kill();
  await new Promise(r=>setTimeout(r,300));
  await rm(folder,{recursive:true,force:true});
  await admin.query("drop database `"+name+"`");
  await admin.end();
}
