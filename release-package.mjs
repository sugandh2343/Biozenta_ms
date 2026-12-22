import {readdir,mkdir,copyFile,cp,readFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {join} from "node:path";
const out="release-candidate-mobile";
await mkdir(out,{recursive:true});
for(const item of await readdir(".",{withFileTypes:true})){
  if(!item.isFile()||item.name==="staging.ts")continue;
  if(/\.(ts|tsx|sql|css|html)$/.test(item.name)||["package.json","package-lock.json","tsconfig.json","DEPLOYMENT_GUIDE.md","RELEASE_NOTES.md","RECOVERY_AUDIT.md","production.env.example"].includes(item.name)){
    await copyFile(item.name,join(out,item.name));
  }
}
await cp("public",join(out,"public"),{recursive:true});
await cp("staging-build",join(out,"dist"),{recursive:true});
async function inventory(dir,relative=""){
  const entries=[];
  for(const item of await readdir(dir,{withFileTypes:true})){
    const path=join(dir,item.name),name=join(relative,item.name);
    if(item.isDirectory())entries.push(...await inventory(path,name));
    else if(item.name!=="manifest.json")entries.push({file:name,sha256:createHash("sha256").update(await readFile(path)).digest("hex")});
  }
  return entries;
}
await writeFile(join(out,"manifest.json"),JSON.stringify(await inventory(out),null,2));
console.log("Prepared "+out);
