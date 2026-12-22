import {chromium} from "playwright";
import {readdir,readFile} from "node:fs/promises";
const browser=await chromium.launch({channel:"chrome"});
try{
  const page=await browser.newPage({viewport:{width:1200,height:900}});
  for(const width of [390,768,1440]){
    const files=(await readdir("responsive-screenshots")).filter(f=>f.startsWith(width+"-")&&f.endsWith(".png"));
    const cards=await Promise.all(files.map(async f=>'<div><b>'+f+'</b><img src="data:image/png;base64,'+(await readFile("responsive-screenshots/"+f)).toString("base64")+'"></div>'));
    await page.setContent('<style>body{font:14px system-ui;background:#e6edf3;display:grid;grid-template-columns:repeat(5,1fr);gap:10px}div{background:white;padding:8px}img{display:block;width:100%;height:auto;margin-top:5px}</style>'+cards.join(""));
    await page.screenshot({path:"responsive-screenshots/review-"+width+".png",fullPage:true});
  }
}finally{await browser.close()}
