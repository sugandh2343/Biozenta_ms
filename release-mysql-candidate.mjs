import { readdir, mkdir, copyFile, cp, readFile, writeFile, access } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
const out="release-candidate-mysql";
try {await access(out);throw Error("Output already exists. Preserve it or choose a new output directory.");}
catch(e){if(e.code!=="ENOENT")throw e;}
await mkdir(out);
const explicit=new Set(["package.json","package-lock.json","tsconfig.json","server-entry.js","prepare-server-entry.cjs",
  "mysql-demo.test.mjs","hosted-readonly-check.mjs","release-mysql-candidate.mjs","MYSQL_RELEASE_CANDIDATE.md",
  "MYSQL_DEMO_SETUP.md","CURRENT_STATE.md","PROJECT_ROADMAP.md","RECOVERY_AUDIT.md","TEST_REPORT.md",
  "DEVELOPMENT_PROGRESS.md","CHANGELOG.md","PENDING_INTEGRATIONS.md","DEPLOYMENT_GUIDE.md",".gitignore"]);
for(const f of await readdir(".",{withFileTypes:true})) {
  if(!f.isFile()||f.name.startsWith(".env")||/\.(pem|key|p12|pfx|log)$/i.test(f.name))continue;
  if(explicit.has(f.name)||/\.(ts|tsx|sql|css|html)$/i.test(f.name))
    await copyFile(f.name,join(out,f.name));
}
await cp("public",join(out,"public"),{recursive:true});
async function inventory(dir,relative="") {
  const result=[];
  for(const f of await readdir(dir,{withFileTypes:true})) {
    const path=join(dir,f.name),name=join(relative,f.name);
    if(f.isDirectory())result.push(...await inventory(path,name));
    else if(f.name!=="manifest.json")result.push({file:name.replaceAll("\\","/"),sha256:createHash("sha256").update(await readFile(path)).digest("hex")});
  }
  return result;
}
const manifest=await inventory(out);
await writeFile(join(out,"manifest.json"),JSON.stringify(manifest,null,2));
console.log("Prepared "+out+" with "+manifest.length+" files.");
