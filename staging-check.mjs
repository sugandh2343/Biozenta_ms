import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const password = randomUUID();
// Use a fresh isolated database for each test run.
const child = spawn(process.execPath, ["--import", "tsx", "staging.ts"], {
  env: { ...process.env, STAGING_ADMIN_PASSWORD: password, BMC_STAGING_TEST: "true" },
  stdio: ["ignore", "pipe", "pipe"],
});
let output = "";
child.stderr.on("data", b => output += b);
let browser;
try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("Startup timed out: " + output.slice(-500))), 45000);
    child.stdout.on("data", b => {
      if (String(b).includes("Local staging:")) { clearTimeout(timer); resolve(); }
    });
    child.once("exit", code => { clearTimeout(timer); reject(Error("Startup exited " + code + " " + output.slice(-500))); });
  });
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto("http://127.0.0.1:3197");
  await page.getByLabel("Email", {exact:true}).fill("demo@example.invalid");
  await page.getByLabel("Password", {exact:true}).fill(password);
  await page.getByRole("button",{name:"Continue"}).click();
  await page.getByText("Biozenta Demonstration",{exact:true}).waitFor();
  await mkdir("verification-screenshots", {recursive:true});
  await page.screenshot({path:"verification-screenshots/overview.png",fullPage:true});
  for (const name of ["Audience","Segments","Campaigns","Automation","Visual canvas","Pipeline","Directory","Business accounts","Calendar","Reports","Forms","Team","Integrations"]) {
    await page.getByRole("navigation").getByRole("button",{name,exact:true}).click();
    await page.locator("main").waitFor();
    await page.screenshot({path:"verification-screenshots/"+name.toLowerCase()+".png",fullPage:true});
  }
  await page.setViewportSize({width:1024,height:768});
  await page.getByRole("navigation").getByRole("button",{name:"Overview",exact:true}).click();
  await page.screenshot({path:"verification-screenshots/tablet-overview.png",fullPage:true});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  await page.setViewportSize({width:1440,height:900});
  for(const endpoint of ["business","calendar","deals","workflows","drafts"]){
    const response=await page.request.get("http://127.0.0.1:3197/api/"+endpoint);
    assert.equal(response.status(),200,endpoint);
  }
  await page.getByRole("navigation").getByRole("button",{name:"Audience",exact:true}).click();
  await page.getByRole("button",{name:"+ Add contact"}).click();
  await page.getByLabel("Email address").fill("browser-test@example.invalid");
  await page.getByLabel("Full name").fill("Synthetic Browser Contact");
  await page.getByRole("button",{name:"Save",exact:true}).click();
  await page.getByRole("status").getByText(/added/).waitFor();
  await page.reload();
  await page.getByRole("navigation").getByRole("button",{name:"Audience",exact:true}).click();
  const contacts = await (await page.request.get("http://127.0.0.1:3197/api/contacts")).json();
  assert.ok(contacts.some(c => c.email === "browser-test@example.invalid"));
  const nav = name => page.getByRole("navigation").getByRole("button",{name,exact:true}).click();
  await nav("Audience");
  await page.getByRole("button",{name:"Import CSV"}).click();
  await page.locator("input[type=file]").setInputFiles({
    name:"sample.csv",mimeType:"text/csv",
    buffer:Buffer.from("email,name,list,proof\nimported@example.invalid,Sample Import,Clinicians,\n")
  });
  await page.getByRole("button",{name:"Save",exact:true}).click();
  await page.getByRole("status").getByText(/1 added/).waitFor();
  await nav("Segments");
  await page.getByLabel("Segment name").fill("Browser segment");
  await page.getByLabel("Contact list").selectOption("Clinicians");
  await page.getByRole("button",{name:"Save segment"}).click();
  await page.getByRole("heading",{name:"Browser segment"}).waitFor();
  const policy=await page.request.post("http://127.0.0.1:3197/api/review-policy",{
    headers:{origin:"http://127.0.0.1:3197"},data:{required:true}
  });
  assert.equal(policy.status(),204);
  await nav("Campaigns");
  await page.getByRole("button",{name:"New draft"}).click();
  await page.getByLabel("Recipient list or segment").selectOption({label:"Segment · Browser segment"});
  await page.getByLabel("Subject").fill("Browser campaign");
  await page.getByRole("button",{name:"Continue"}).click();
  await page.getByLabel("Message").fill("Synthetic campaign content");
  await page.getByRole("button",{name:"Continue"}).click();
  await page.getByText("Synthetic campaign content").last().waitFor();
  await page.getByRole("button",{name:"Save draft"}).click();
  await page.getByRole("heading",{name:"Browser campaign"}).waitFor();
  const campaign=page.locator("article").filter({has:page.getByRole("heading",{name:"Browser campaign"})});
  await campaign.getByRole("button",{name:"Submit for review"}).click();
  await campaign.getByText(/Content review · pending/).waitFor();
  await nav("Automation");
  await page.getByLabel("Workflow name").fill("Browser workflow");
  await page.getByLabel("Tag name").fill("Browser tag");
  await page.getByRole("button",{name:"Activate workflow"}).click();
  await page.getByRole("heading",{name:"Browser workflow"}).waitFor();
  await nav("Visual canvas");
  await page.getByLabel("Workflow name").fill("Browser graph");
  await page.getByRole("button",{name:"Validate and publish"}).click();
  await page.getByText("Workflow published",{exact:true}).waitFor();
  const post=async(path,data)=>page.request.post("http://127.0.0.1:3197/api/"+path,{
    headers:{origin:"http://127.0.0.1:3197"},data
  });
  const node=(id,kind,value,next,no)=>({id,kind,value,next,no,minutes:0,x:20,y:20});
  const nodes=[
    node("start","trigger","New contact","check"),
    node("check","condition","Qualified","tag","task"),
    node("tag","tag","Reviewed"),
    node("task","task","Review contact")
  ];
  assert.equal((await post("graph",{label:"Invalid graph",nodes:[...nodes.slice(0,2)]})).status(),400);
  assert.equal((await post("graph",{label:"Branch test",nodes})).status(),204);
  assert.equal((await post("contacts",{email:"graph-contact@example.invalid",list:"Clinicians"})).status(),200);
  await page.getByRole("button",{name:"Pause",exact:true}).first().waitFor();
  let workflows;
  for(let attempt=0;attempt<20;attempt++){
    workflows=await (await page.request.get("http://127.0.0.1:3197/api/workflows")).json();
    if(workflows.runs.some(r=>r.label==="Branch test"&&r.state==="completed"))break;
    await page.waitForTimeout(1000);
  }
  assert.ok(workflows.runs.some(r=>r.label==="Branch test"&&r.state==="completed"&&r.trace.some(t=>t.includes("condition"))));
  const graph=workflows.items.find(w=>w.label==="Branch test");
  assert.equal((await post("workflows",{workflow:graph.id,enabled:false})).status(),204);
  assert.equal((await post("workflows",{workflow:graph.id,enabled:true})).status(),204);
  await nav("Pipeline");
  await page.getByText("New opportunity").click();
  await page.getByLabel("Deal title").fill("Browser opportunity");
  await page.locator('select[name="contact"]').selectOption({label:"browser-test@example.invalid"});
  await page.getByLabel("Value in INR").fill("1200");
  await page.getByRole("button",{name:"Create deal"}).click();
  const deal=page.locator("article").filter({has:page.getByRole("heading",{name:"Browser opportunity"})});
  await deal.getByLabel("Move to").selectOption("Qualified");
  await deal.getByRole("button",{name:"Update deal"}).click();
  await page.getByRole("heading",{name:"Qualified · 2"}).waitFor();
  await nav("Reports");
  await page.locator("main").waitFor();
  await page.getByRole("button",{name:"Collapse sidebar"}).click();
  await page.getByRole("button",{name:"Expand sidebar"}).click();
  console.log("Staging sign-in, navigation and screenshots passed");
} finally {
  await browser?.close();
  child.kill();
}
