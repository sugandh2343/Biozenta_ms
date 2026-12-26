import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
const origin="https://biozentams.essivery.in";
const browser=await chromium.launch({channel:"chrome"});
const results=[];
try {
  await mkdir("verification-screenshots",{recursive:true});
  for(const width of [360,390,414,768,1024,1440]) {
    const context=await browser.newContext({viewport:{width,height:850},isMobile:width<500,hasTouch:width<500,deviceScaleFactor:1});
    const page=await context.newPage(), errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    const response=await page.goto(origin,{waitUntil:"networkidle",timeout:30000});
    await page.getByText("Public demo · Read-only").waitFor({timeout:15000});
    await page.getByRole("heading",{name:"Overview"}).waitFor();
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth);
    const ready=await page.request.get(origin+"/ready");
    const privateAccess=await page.request.get(origin+"/api/demo/records");
    if(width===390){await page.getByRole("button",{name:"Open navigation"}).click();await page.getByRole("button",{name:"Contacts",exact:true}).click();await page.getByRole("heading",{name:"Contacts"}).waitFor();}
    await page.screenshot({path:"verification-screenshots/hosted-readonly-"+width+".png",fullPage:true});
    results.push({width,homepage:response?.status(),ready:ready.status(),privateAccess:privateAccess.status(),overflow,errors});
    await context.close();
  }
} finally {await browser.close();}
await writeFile("verification-screenshots/hosted-readonly-results.json",JSON.stringify(results,null,2));
console.log(JSON.stringify(results));
