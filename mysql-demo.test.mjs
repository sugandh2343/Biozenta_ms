import { chromium } from "playwright";
import { cp, mkdtemp, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { createHmac } from "node:crypto";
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
const reviewerEmail="reviewer@example.invalid",reviewerPassword=randomUUID();
const eventKey=randomUUID()+randomUUID(),sender="demo@example.invalid";
let password=randomUUID();
let child, browser, logs="";
const launch=()=>{
  const p=spawn(process.execPath,[join(folder,"server-entry.js")],{cwd:folder,env:{...process.env,
    PORT:"3199",BMC_DB_DRIVER:"",BMC_MYSQL_URL:"",DATABASE_URL:testUrl,BMC_DEMO_DATABASE_CONFIRM:"isolated",BMC_ORIGIN:origin,
    ADMIN_EMAIL:email,ADMIN_PASSWORD:password,REVIEWER_EMAIL:reviewerEmail,REVIEWER_PASSWORD:reviewerPassword,
    BMC_COMM_MODE:"test",BMC_COMM_VERIFIED_SENDERS:"email:"+sender+",sms:DemoSMS,whatsapp:DemoWA",
    BMC_COMM_APPROVED_TEMPLATES:"sms:demo-template,whatsapp:demo-template",BMC_COMM_EVENT_KEY:eventKey,BMC_AI_TEST:"true"},stdio:["ignore","pipe","pipe"]});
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
  const dashboard=await (await fetch(origin+"/api/demo/public-dashboard?from=2000-01-01&to=2000-01-02")).json();
  assert.equal(dashboard.totals.contacts,0);
  const current=await (await fetch(origin+"/api/demo/public-dashboard")).json();
  assert.ok(current.totals.contacts>=12);
  assert.equal(current.audienceTrend.reduce((n,b)=>n+b.count,0),current.totals.contacts);
  assert.equal((await fetch(origin+"/api/demo/public-dashboard?from=2030-02-30&to=2030-03-01")).status,400);
  assert.equal((await fetch(origin+"/api/demo/dashboard")).status,401);
  assert.equal((await post("demo/records",{kind:"list",data:{name:"Unauthorized"}})).status,401);
  assert.equal((await fetch(origin+"/api/demo/records")).status,401);
  assert.equal((await fetch(origin+"/api/login",{method:"POST",headers:{"Content-Type":"application/json",Origin:"https://other.invalid"},body:JSON.stringify({email,password})})).status,403);
  const login=await post("login",{email,password});assert.equal(login.status,204);
  const cookie=login.headers.get("set-cookie").split(";")[0];
  const reviewLogin=await post("login",{email:reviewerEmail,password:reviewerPassword});assert.equal(reviewLogin.status,204);
  const reviewer=reviewLogin.headers.get("set-cookie").split(";")[0];
  assert.equal((await post("demo/records",{kind:"list",data:{name:"Forbidden"}},reviewer)).status,403);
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
  const privateDashboard=await (await fetch(origin+"/api/demo/dashboard",{headers:{Cookie:cookie}})).json();
  assert.equal(privateDashboard.totals.contacts,current.totals.contacts+2);
  const campaign=records.filter(x=>x.kind==="campaign").at(-1);
  assert.equal((await post("demo/campaign-submit",{id:campaign.id},cookie)).status,204);
  const reviewPath=origin+"/api/demo/campaign-reviews/"+campaign.id;
  const snapshots=await (await fetch(reviewPath,{headers:{Cookie:cookie}})).json();
  assert.ok(snapshots[0].recipients.length>0,"eligible synthetic recipients snapshotted");
  assert.equal((await fetch(reviewPath)).status,401);
  const suppressed=snapshots[0].recipients[0].email;
  assert.equal((await post("demo/suppressions",{email:suppressed},cookie)).status,204);
  assert.equal((await post("demo/campaign-review",{id:campaign.id,decision:"approve"},cookie)).status,403);
  assert.equal((await post("demo/campaign-review",{id:campaign.id,decision:"approve"},reviewer)).status,204);
  assert.equal((await post("demo/campaign-review",{id:campaign.id,decision:"approve"},reviewer)).status,409);
  assert.equal((await post("demo/communications/sender",{channel:"email",sender},cookie)).status,204);
  assert.equal((await post("demo/communications/sender",{channel:"sms",sender:"Unverified"},cookie)).status,400);
  assert.equal((await post("demo/communications/queue-campaign",{id:campaign.id,sender},cookie)).status,204);
  assert.equal((await post("demo/communications/queue-campaign",{id:campaign.id,sender},cookie)).status,204);
  let messages=[];
  for(let i=0;i<100;i++){
    messages=(await (await fetch(origin+"/api/demo/communications",{headers:{Cookie:cookie}})).json()).messages.filter(m=>m.campaignId===campaign.id);
    if(messages.length&&messages.every(m=>m.status==="test_accepted"))break;
    await new Promise(r=>setTimeout(r,200));
  }
  assert.ok(messages.length>0&&messages.every(m=>m.status==="test_accepted"&&m.mode==="test"),JSON.stringify(messages.map(m=>({status:m.status,reason:m.reason})))+" "+logs.slice(-500));
  const event=JSON.stringify({event:randomUUID(),message:messages[0].id,kind:"complaint",mode:"test"}),time=String(Date.now());
  const signature=createHmac("sha256",eventKey).update(time+".").update(event).digest("hex");
  const hook=()=>fetch(origin+"/hooks/demo-delivery",{method:"POST",headers:{"Content-Type":"application/json","x-event-time":time,"x-event-signature":signature},body:event});
  assert.equal((await hook()).status,204);assert.equal((await hook()).status,204);
  assert.equal((await fetch(origin+"/hooks/demo-delivery",{method:"POST",headers:{"Content-Type":"application/json"},body:event})).status,401);
  assert.equal((await post("demo/communications/decision",{id:messages[0].id,approve:true},cookie)).status,403);
  const contact=records.find(x=>x.kind==="contact"&&x.data.email===id+"@example.invalid");
  for(const [channel,identity,address] of [["sms","DemoSMS","+15555550101"],["whatsapp","DemoWA","+15555550102"]]) {
    assert.equal((await post("demo/communications/sender",{channel,sender:identity},cookie)).status,204);
    assert.equal((await post("demo/communications/destination",{contact:contact.id,channel,address,proof:"Synthetic consent"},cookie)).status,204);
    assert.equal((await post("demo/communications/prepare",{contact:contact.id,channel,sender:identity,kind:"transactional",template:"demo-template",body:"Synthetic test"},cookie)).status,204);
    const queue=await (await fetch(origin+"/api/demo/communications",{headers:{Cookie:cookie}})).json();
    const pending=queue.messages.find(m=>m.channel===channel&&m.status==="pending");
    assert.ok(pending);
    assert.equal((await post("demo/communications/decision",{id:pending.id,approve:true},reviewer)).status,204);
  }
  const enterprise=async()=>await (await fetch(origin+"/api/demo/enterprise",{headers:{Cookie:cookie}})).json();
  assert.equal((await post("demo/enterprise/asset",{name:"Synthetic PDF",mime:"application/pdf",content:Buffer.from("%PDF-1.4\nTest").toString("base64")},cookie)).status,204);
  let ent=await enterprise(),asset=ent.assets[0];
  assert.equal((await post("demo/enterprise/asset-review",{id:asset.id,approve:true},cookie)).status,403);
  assert.equal((await post("demo/enterprise/asset-review",{id:asset.id,approve:true},reviewer)).status,204);
  assert.equal((await fetch(origin+"/api/demo/enterprise/assets/"+asset.id)).status,401);
  assert.equal((await post("demo/enterprise/form",{slug:"test-landing",title:"Demo landing",description:"Synthetic",list:"Clinicians",campaignId:campaign.id},cookie)).status,204);
  ent=await enterprise();const form=ent.forms[0];
  assert.equal((await fetch(origin+"/forms/test-landing")).status,404);
  assert.equal((await post("demo/enterprise/publish",{id:form.id},cookie)).status,204);
  assert.equal((await fetch(origin+"/forms/test-landing")).status,200);
  assert.equal((await fetch(origin+"/forms/test-landing",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({name:"Form sample",email:"form@example.invalid",consent:"yes"})})).status,200);
  ent=await enterprise();assert.equal(Number(ent.attribution[0].submissions),1);
  const keyResponse=await post("demo/enterprise/key",{label:"Test reporting"},cookie),key=await keyResponse.json();
  assert.equal((await fetch(origin+"/integrations/v1/summary",{headers:{Authorization:"Bearer "+key.key}})).status,200);
  assert.equal((await post("demo/enterprise/revoke",{id:key.id},cookie)).status,204);
  assert.equal((await fetch(origin+"/integrations/v1/summary",{headers:{Authorization:"Bearer "+key.key}})).status,401);
  const insight=await (await post("demo/enterprise/insight",{},cookie)).json();
  assert.equal(insight.mode,"test");
  assert.equal((await post("demo/enterprise/organization",{organization:"Demo",plan:"Test",status:"Suspended"},cookie)).status,204);
  assert.equal((await post("demo/records",{kind:"list",data:{name:"Blocked"}},cookie)).status,423);
  assert.equal((await fetch(origin+"/forms/test-landing",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({name:"Blocked",email:"blocked@example.invalid"})})).status,423);
  assert.equal((await post("demo/enterprise/organization",{organization:"Demo",plan:"Test",status:"Trial"},cookie)).status,204);
  assert.equal((await post("demo/records",{kind:"campaign",id:campaign.id,data:{...campaign.data,name:"Changed"}},cookie)).status,204);
  assert.equal((await post("demo/campaign-review",{id:campaign.id,decision:"approve"},reviewer)).status,409);
  assert.equal((await post("demo/records",{kind:"campaign",data:{name:"Second draft",subject:"Test",variantSubject:"Alternative",body:"Hello",list:"Clinicians",scheduled:"2035-01-01"}},cookie)).status,204);
  const latest=await (await fetch(origin+"/api/demo/records",{headers:{Cookie:cookie}})).json();
  const second=latest.filter(x=>x.kind==="campaign").at(-1);
  assert.equal((await post("demo/campaign-submit",{id:second.id},cookie)).status,204);
  const secondReviews=await (await fetch(origin+"/api/demo/campaign-reviews/"+second.id,{headers:{Cookie:cookie}})).json();
  assert.ok(!secondReviews[0].recipients.some(x=>x.email===suppressed));
  assert.ok(secondReviews[0].recipients.every(x=>["A","B"].includes(x.variant)));
  assert.equal((await post("demo/campaign-review",{id:second.id,decision:"reject"},reviewer)).status,204);
  assert.equal((await post("demo/records",{kind:"template",data:{name:"Invalid",blocks:[{type:"button",text:"Bad",url:"javascript:alert(1)"}]}},cookie)).status,400);
  const flow=records.filter(x=>x.kind==="workflow").at(-1);
  const dealForTask=records.filter(x=>x.kind==="deal").at(-1);
  assert.equal((await post("demo/records",{kind:"followup",data:{name:"Linked follow-up",date:"2035-01-01",dealId:dealForTask.id}},cookie)).status,204);
  assert.equal((await post("demo/records",{kind:"followup",data:{name:"Invalid link",date:"2035-01-01",dealId:99999999}},cookie)).status,400);
  assert.equal((await post("demo/workflow-simulate",{id:flow.id,condition:true},cookie)).status,200);
  assert.equal((await post("demo/workflow-state",{id:flow.id,paused:true},cookie)).status,204);
  assert.equal((await post("demo/workflow-simulate",{id:flow.id,condition:true},cookie)).status,409);
  assert.equal((await post("demo/workflow-state",{id:flow.id,paused:false},cookie)).status,204);
  const history=await (await fetch(origin+"/api/demo/workflow-history/"+flow.id,{headers:{Cookie:cookie}})).json();
  assert.equal(history.versions.length,1);
  assert.equal(history.runs.length,1);
  const deal=records.filter(x=>x.kind==="deal").at(-1);
  assert.equal((await post("demo/records",{kind:"deal",id:deal.id,data:{...deal.data,stage:"Proposal"}},cookie)).status,204);
  const db=await mysql.createConnection(testUrl);
  try {const [rows]=await db.execute("select count(*) n from bmc_demo_records where unique_key=?",[id+"@example.invalid"]);assert.equal(Number(rows[0].n),1);}finally{await db.end();}
  // Exercise the actual durable worker, including restart, pinned versions,
  // pause, retry after a database failure, and exactly-once internal effects.
  const runtimeDb=await mysql.createConnection(testUrl);
  const eventually=async(fn)=>{for(let i=0;i<100;i++){const v=await fn();if(v)return v;await new Promise(r=>setTimeout(r,200));}throw Error("Runtime timed out");};
  try {
    const [tokens]=await runtimeDb.execute("select token,address from bmc_demo_messages where id=?",[messages[1].id]);
    const token=tokens[0].token,address=tokens[0].address;
    const [before]=await runtimeDb.execute("select email from bmc_demo_suppressions where email=?",[address]);
    assert.equal((await fetch(origin+"/unsubscribe/"+token)).status,200);
    const [afterGet]=await runtimeDb.execute("select email from bmc_demo_suppressions where email=?",[address]);
    assert.equal(afterGet.length,before.length,"GET must not unsubscribe");
    assert.equal((await fetch(origin+"/unsubscribe/"+token,{method:"POST"})).status,200);
    const [afterPost]=await runtimeDb.execute("select email from bmc_demo_suppressions where email=?",[address]);
    assert.equal(afterPost.length,1);
    const nodes=[
      {id:"t",type:"trigger",label:"New contact",x:0,y:0,list:"Runtime",next:"c"},
      {id:"c",type:"condition",label:"List match",field:"list",operator:"equals",value:"Runtime",x:200,y:0,next:"d",otherwise:"no"},
      {id:"d",type:"delay",label:"Wait",minutes:1,x:400,y:0,next:"yes"},
      {id:"yes",type:"action",label:"Original follow-up",x:600,y:0},
      {id:"no",type:"action",label:"Other follow-up",x:400,y:100}];
    assert.equal((await post("demo/records",{kind:"workflow",data:{name:"Runtime flow",nodes}},cookie)).status,204);
    const getRecords=async()=>await (await fetch(origin+"/api/demo/records",{headers:{Cookie:cookie}})).json();
    const workflow=(await getRecords()).find(x=>x.data.name==="Runtime flow");
    assert.equal((await post("demo/records",{kind:"contact",data:{name:"Runtime contact",email:"runtime@example.invalid",list:"Runtime",consent:"Opted in"}},cookie)).status,204);
    const job=await eventually(async()=>{const [r]=await runtimeDb.execute("select * from bmc_demo_flow_jobs where workflow_id=? and node_id='yes'",[workflow.id]);return r[0];});
    assert.equal(job.state,"waiting");
    const changed=nodes.map(n=>n.id==="yes"?{...n,label:"New version follow-up"}:n);
    assert.equal((await post("demo/records",{kind:"workflow",id:workflow.id,data:{name:"Runtime flow",nodes:changed}},cookie)).status,204);
    assert.equal((await post("demo/workflow-state",{id:workflow.id,paused:true},cookie)).status,204);
    await runtimeDb.execute("update bmc_demo_flow_jobs set due=utc_timestamp(3) where id=?",[job.id]);
    await eventually(async()=>{const [r]=await runtimeDb.execute("select state from bmc_demo_flow_jobs where id=?",[job.id]);return r[0].state==="paused";});
    child.kill();await once(child,"exit");child=launch();await wait();
    await runtimeDb.query("create trigger bmc_test_fail_flow before insert on bmc_demo_records for each row begin if new.unique_key like 'flow:%' then signal sqlstate '45000' set message_text='test failure'; end if; end");
    await post("demo/workflow-state",{id:workflow.id,paused:false},cookie);
    await runtimeDb.execute("update bmc_demo_flow_jobs set due=utc_timestamp(3) where id=?",[job.id]);
    await eventually(async()=>{const [r]=await runtimeDb.execute("select attempts from bmc_demo_flow_jobs where id=?",[job.id]);return r[0].attempts>0;});
    await runtimeDb.query("drop trigger bmc_test_fail_flow");
    await runtimeDb.execute("update bmc_demo_flow_jobs set due=utc_timestamp(3) where id=?",[job.id]);
    await eventually(async()=>{const [r]=await runtimeDb.execute("select state from bmc_demo_flow_jobs where id=?",[job.id]);return r[0].state==="completed";});
    const [effects]=await runtimeDb.execute("select data from bmc_demo_records where kind='followup' and unique_key like ?",["flow:"+job.id+":%"]);
    assert.equal(effects.length,1);assert.equal(JSON.parse(effects[0].data).name,"Original follow-up");
    const [steps]=await runtimeDb.execute("select count(*) n from bmc_demo_flow_steps where job_id=?",[job.id]);
    assert.equal(Number(steps[0].n),4);
  } finally {try{await runtimeDb.query("drop trigger if exists bmc_test_fail_flow");}finally{await runtimeDb.end();}}
  browser=await chromium.launch({channel:"chrome"});
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const browserErrors=[];page.on("pageerror",e=>browserErrors.push(e.message));
  const home=await page.goto(origin);
  try { await page.getByRole("heading",{name:"Overview"}).waitFor({timeout:10000}); }
  catch { throw Error("Public home unavailable: HTTP "+home.status()+"; "+(await page.locator("body").innerText()).slice(0,200)+"; "+browserErrors.join("; ")); }
  await page.getByText("Public demo · Read-only").waitFor();
  await page.getByRole("heading",{name:"Audience growth"}).waitFor();
  await page.getByLabel("Date range").selectOption("7");
  await page.getByText("Records created in the selected period. Currency in INR.").waitFor();
  await page.getByLabel("Date range").selectOption("30");
  await mkdir("verification-screenshots",{recursive:true});
  await page.screenshot({path:"verification-screenshots/mysql-public-home.png",fullPage:true});
  for(const width of [360,390,414,768,1024,1440]) {
    await page.setViewportSize({width,height:850});
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth);
    assert.equal(overflow,false,"dashboard page overflow at "+width);
    if([360,390,414,768].includes(width))await page.screenshot({path:"verification-screenshots/dashboard-"+width+".png",fullPage:true});
  }
  await page.getByRole("navigation").getByRole("button",{name:"Contacts",exact:true}).click();
  await page.getByRole("button",{name:"View",exact:true}).first().click();
  assert.equal(await page.getByRole("button",{name:"Save record"}).count(),0);
  await page.getByRole("button",{name:"Close",exact:true}).click();
  await page.getByRole("button",{name:"Workspace sign in"}).click();
  await page.getByLabel("Email").waitFor();
  await page.getByLabel("Email").fill(email);await page.getByLabel("Password").fill(password);
  await page.getByRole("button",{name:"Sign in"}).click();await page.getByRole("heading",{name:"Overview"}).waitFor();
  await mkdir("verification-screenshots",{recursive:true});await page.screenshot({path:"verification-screenshots/mysql-desktop.png",fullPage:true});
  await page.getByRole("navigation").getByRole("button",{name:"Contacts",exact:true}).click();await page.getByText("Sample "+id).waitFor();
  await page.getByRole("navigation").getByRole("button",{name:"Campaigns",exact:true}).click();
  await page.getByRole("button",{name:"Add campaign"}).click();
  const modal=page.getByRole("dialog");
  await modal.getByLabel("Load a template").selectOption({label:"Clinical education update"});
  await modal.getByRole("button",{name:"Preview email"}).click();
  await modal.getByRole("button",{name:"Mobile",exact:true}).click();
  await modal.getByText("Clinical education update",{exact:true}).last().waitFor();
  await modal.getByLabel("Name",{exact:true}).fill("Browser campaign");
  await modal.getByLabel("Audience list").fill("Clinicians");
  await modal.getByRole("button",{name:"Save record"}).click();
  await page.getByText("Browser campaign",{exact:true}).waitFor();
  await page.getByRole("row").filter({hasText:"Browser campaign"}).getByRole("button",{name:"Submit"}).click();
  const reviewContext=await browser.newContext({viewport:{width:1280,height:850}}),reviewPage=await reviewContext.newPage();
  await reviewPage.goto(origin);await reviewPage.getByRole("button",{name:"Workspace sign in"}).click();
  await reviewPage.getByLabel("Email").fill(reviewerEmail);await reviewPage.getByLabel("Password").fill(reviewerPassword);
  await reviewPage.getByRole("button",{name:"Sign in",exact:true}).click();
  await reviewPage.getByRole("navigation").getByRole("button",{name:"Campaigns",exact:true}).click();
  await reviewPage.getByRole("row").filter({hasText:"Browser campaign"}).getByRole("button",{name:"View"}).click();
  await reviewPage.getByRole("button",{name:"Approve demo"}).click();
  await reviewContext.close();
  await page.getByRole("navigation").getByRole("button",{name:"Enterprise",exact:true}).click();
  await page.getByRole("heading",{name:"Forms and landing pages"}).waitFor();
  await page.screenshot({path:"verification-screenshots/mysql-enterprise.png",fullPage:true});
  await page.getByRole("navigation").getByRole("button",{name:"Automation",exact:true}).click();
  await page.getByRole("button",{name:"Add workflow"}).click();
  await modal.getByLabel("Name",{exact:true}).fill("Browser branch");
  await modal.getByRole("button",{name:"Use branching template"}).click();
  await modal.getByRole("button",{name:"Save record"}).click();
  await page.getByRole("row").filter({hasText:"Browser branch"}).getByRole("button",{name:"Edit"}).click();
  await modal.getByLabel("Condition outcome").selectOption("false");
  await modal.getByRole("button",{name:"Simulate saved version"}).click();
  await modal.getByText("action · Record review task").waitFor();
  await modal.getByRole("button",{name:"Pause",exact:true}).click();
  await modal.getByRole("button",{name:"Resume",exact:true}).waitFor();
  await modal.getByRole("button",{name:"Resume",exact:true}).click();
  await modal.getByRole("button",{name:"Cancel"}).click();
  for(const width of [360,390,414,768,1024,1440]) {
    await page.setViewportSize({width,height:850});
    for(const module of ["Overview","Contacts","Campaigns","Automation","Pipeline","Business accounts","Calendar","Reports","Communications","Enterprise","Audit log"]) {
      const menu=page.getByRole("button",{name:"Open navigation"});
      if(await menu.isVisible())await menu.click();
      await page.getByRole("navigation").getByRole("button",{name:module,exact:true}).click();
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth);
      assert.equal(overflow,false,module+" page overflow at "+width);
      if(width===390&&["Communications","Enterprise"].includes(module))
        await page.screenshot({path:"verification-screenshots/mysql-"+module.toLowerCase()+"-390.png",fullPage:true});
    }
  }
  await page.setViewportSize({width:390,height:844});await page.getByRole("button",{name:"Open navigation"}).click();
  await page.getByRole("button",{name:"Campaigns",exact:true}).click();await page.getByText("Pending approval").last().waitFor();
  await page.screenshot({path:"verification-screenshots/mysql-mobile.png",fullPage:true});
  await page.getByRole("button",{name:"Sign out"}).click();await page.getByRole("heading",{name:"Overview"}).waitFor();
  await page.getByText("Public demo · Read-only").waitFor();
  const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const touch=await mobile.newPage();
  await touch.goto(origin);
  await touch.getByRole("button",{name:"Workspace sign in"}).tap();
  await touch.getByLabel("Email").fill(email);await touch.getByLabel("Password").fill(password);
  await touch.getByRole("button",{name:"Sign in",exact:true}).tap();
  await touch.getByRole("button",{name:"Open navigation"}).tap();
  await touch.getByRole("button",{name:"Automation",exact:true}).tap();
  await touch.getByRole("row").filter({hasText:"Browser branch"}).getByRole("button",{name:"Edit"}).tap();
  await touch.getByRole("button",{name:"Zoom in"}).tap();
  await touch.screenshot({path:"verification-screenshots/mysql-touch-canvas.png"});
  await mobile.close();
  assert.equal((await post("logout",{},cookie)).status,204);
  const oldPassword=password;
  child.kill();await once(child,"exit");password=randomUUID();
  child=launch();await wait();
  assert.equal((await post("login",{email,password:oldPassword})).status,401);
  assert.equal((await post("login",{email,password})).status,204);
  child.kill();await once(child,"exit");
  process.env.ADMIN_TERRITORIES="Demo North";
  child=launch();await wait();
  const scopedLogin=await post("login",{email,password}),scoped=scopedLogin.headers.get("set-cookie").split(";")[0];
  const scopedRecords=await (await fetch(origin+"/api/demo/records",{headers:{Cookie:scoped}})).json();
  assert.ok(scopedRecords.length>0);
  assert.ok(scopedRecords.every(r=>r.kind==="territory"?r.data.name==="Demo North":
    ["contact","deal","business"].includes(r.kind)?r.data.territory==="Demo North":["event","followup"].includes(r.kind)));
  assert.equal((await post("demo/records",{kind:"contact",data:{name:"Other region",email:"other@example.invalid",territory:"Demo South"}},scoped)).status,403);
  assert.equal((await post("demo/records",{kind:"workflow",data:{name:"Forbidden",nodes:[]}},scoped)).status,403);
  assert.equal((await fetch(origin+"/api/demo/communications",{headers:{Cookie:scoped}})).status,403);
  console.log("MySQL standalone startup, auth, access controls, persistence, import, campaign, workflow, CRM, business, calendar and Chrome PASS");
} finally {
  if(browser)await browser.close();
  if(child&&!child.killed)child.kill();
  await new Promise(r=>setTimeout(r,300));
  await rm(folder,{recursive:true,force:true});
  await admin.query("drop database `"+name+"`");
  await admin.end();
}
