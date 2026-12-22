import {spawn} from "node:child_process";
import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {chromium} from "playwright";
import assert from "node:assert/strict";
const password=randomUUID(),origin="http://127.0.0.1:3197";
const child=spawn(process.execPath,["--import","tsx","staging.ts"],{
  env:{...process.env,STAGING_ADMIN_PASSWORD:password,BMC_STAGING_TEST:"true"},stdio:["ignore","pipe","pipe"]
});
let errors="",browser;
child.stderr.on("data",b=>errors+=b);
const pages=["Overview","Audience","Segments","Directory","Campaigns","Channels","Assets","Automation","Visual canvas","Calendar","Forms","AI drafts","Pipeline","Follow-ups","Business accounts","Reports","Security","Team","Integrations"];
const widths=[320,360,375,390,414,768,1024,1280,1440,1920],results=[];
try{
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error("Startup timeout "+errors.slice(-500))),45000);
    child.stdout.on("data",b=>{if(String(b).includes("Local staging:")){clearTimeout(timer);resolve()}});
    child.once("exit",code=>{clearTimeout(timer);reject(Error("Startup failed "+code+" "+errors.slice(-500)))});
  });
  browser=await chromium.launch({channel:"chrome"});
  await mkdir("responsive-screenshots",{recursive:true});
  for(const width of widths){
    const touch=width<=768;
    const context=await browser.newContext({viewport:{width,height:width<=600?844:900},deviceScaleFactor:1,hasTouch:touch,isMobile:touch});
    const page=await context.newPage();
    const activate=async locator=>touch?locator.tap():locator.click();
    await page.goto(origin);
    await page.getByLabel("Email",{exact:true}).fill("demo@example.invalid");
    await page.getByLabel("Password",{exact:true}).fill(password);
    await activate(page.getByRole("button",{name:"Continue"}));
    await page.getByRole("heading",{name:"Biozenta Demonstration"}).waitFor();
    const navigate=async name=>{
      if(width<=1024)await activate(page.getByRole("button",{name:"Open navigation"}));
      await activate(page.getByRole("navigation").getByRole("button",{name,exact:true}));
      await page.locator(".loading-workspace").waitFor({state:"hidden"});
      await page.locator("main").waitFor();
      await page.waitForTimeout(120);
    };
    for(const name of pages){
      if(name!=="Overview")await navigate(name);
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1);
      results.push({width,page:name,overflow});
      if([390,768,1440].includes(width)){
        await page.screenshot({path:"responsive-screenshots/"+width+"-"+name.toLowerCase().replaceAll(" ","-")+".png"});
      }
    }
    if(width===390){
      await navigate("Audience");
      await activate(page.getByRole("button",{name:"+ Add contact"}));
      await page.getByLabel("Email address").fill("mobile@example.invalid");
      await page.getByLabel("Full name").fill("Mobile sample");
      await activate(page.getByRole("button",{name:"Save",exact:true}));
      await page.getByRole("status").getByText(/1 added/).waitFor();
      await navigate("Campaigns");
      await activate(page.getByRole("button",{name:"New draft"}));
      await page.getByLabel("Subject").fill("Mobile campaign");
      await activate(page.getByRole("button",{name:"Continue"}));
      await page.getByLabel("Message").fill("Mobile preview");
      await activate(page.getByRole("button",{name:"Continue"}));
      await activate(page.getByRole("button",{name:"Save draft"}));
      await page.getByRole("heading",{name:"Mobile campaign"}).waitFor();
      await navigate("Pipeline");
      await activate(page.getByRole("button",{name:"List view"}));
      await navigate("Calendar");
      await activate(page.getByRole("button",{name:"Week",exact:true}));
      await activate(page.getByRole("button",{name:"Agenda",exact:true}));
      await navigate("Visual canvas");
      const node=page.locator(".graph-node").first();
      await node.scrollIntoViewIfNeeded();
      const box=await node.boundingBox();
      assert.ok(box);
      const before=await node.getAttribute("style");
      const cdp=await context.newCDPSession(page);
      const point={x:Math.round(box.x+30),y:Math.round(box.y+25)};
      await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point]});
      await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:point.x+25,y:point.y+15}]});
      await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
      await cdp.detach();
      assert.notEqual(await node.getAttribute("style"),before,"Touch drag should move the node");
      await activate(page.getByRole("button",{name:"Zoom in"}));
      await activate(page.getByRole("button",{name:"Reset zoom"}));
      const post=(path,data)=>page.request.post(origin+"/api/"+path,{headers:{origin},data});
      assert.equal((await post("assets",{title:"Sample brochure",url:"https://example.invalid/brochure",category:"Brochure"})).status(),204);
      const assets=await (await page.request.get(origin+"/api/assets")).json();
      const asset=assets.find(a=>a.title==="Sample brochure");
      assert.equal((await post("asset-decision",{id:asset.id,status:"approved",comment:"Self review"})).status(),409);
      const reviewer={email:"reviewer@example.invalid",password:randomUUID(),role:"reviewer"};
      assert.equal((await post("team",reviewer)).status(),204);
      const reviewContext=await browser.newContext();
      try{
        const req=reviewContext.request;
        assert.equal((await req.post(origin+"/api/login",{headers:{origin},data:reviewer})).status(),204);
        assert.equal((await req.get(origin+"/api/business")).status(),403);
        assert.equal((await req.post(origin+"/api/asset-decision",{headers:{origin},data:{id:asset.id,status:"approved",comment:"Reviewed"}})).status(),204);
      }finally{await reviewContext.close()}
    }
    await context.close();
  }
  await writeFile("responsive-screenshots/results.json",JSON.stringify(results,null,2));
  const failures=results.filter(r=>r.overflow);
  assert.deepEqual(failures,[],"Page overflow detected");
  console.log("Responsive checks passed:",results.length,"layouts");
}finally{await browser?.close();child.kill()}
