import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { configuredProvider, httpChannelAdapter, testAdapter, verifyEvent, smtpAdapter } from "./mysql-communications";
import { httpAssistant, testAssistant } from "./mysql-assistant";
async function run() {
const message={id:randomUUID(),channel:"sms" as const,sender:"Demo",address:"+15555550100",subject:"",body:"Test",template:"test",token:""};
assert.equal((await testAdapter(message)).test,true);
assert.equal(configuredProvider("email",{}),undefined);
assert.throws(()=>smtpAdapter({host:"",port:25,user:"",pass:"",origin:"http://example.invalid"}));
assert.throws(()=>httpChannelAdapter("http://example.invalid","x".repeat(32)));
let sent:any;
const gateway=httpChannelAdapter("https://example.invalid/gateway","x".repeat(32),(async (_url,init)=>{
  sent=init;return new Response(JSON.stringify({accepted:true,id:"fixture"}),{status:200});
}) as typeof fetch);
assert.equal((await gateway(message)).id,"fixture");
assert.equal(sent.headers["Idempotency-Key"],message.id);
const limited=httpChannelAdapter("https://example.invalid/gateway","x".repeat(32),(async()=>new Response("",{status:429})) as typeof fetch);
await assert.rejects(()=>limited(message),(e:any)=>e.responseCode===429);
const raw=Buffer.from('{"event":"fixture"}'),time=String(Date.now()),key="k".repeat(32);
const sig=createHmac("sha256",key).update(time+".").update(raw).digest("hex");
assert.equal(verifyEvent(raw,time,sig,key),true);
assert.equal(verifyEvent(Buffer.from("changed"),time,sig,key),false);
const input={contacts:3,campaigns:2,opportunities:1,pendingApprovals:1,pipelineValue:100};
assert.match(await testAssistant(input),/3 contacts/);
const assistant=httpAssistant("https://example.invalid/assistant","x".repeat(32),(async()=>new Response(JSON.stringify({text:"Fixture response"}))) as typeof fetch);
assert.equal(await assistant(input),"Fixture response");
console.log("Controlled communication and AI adapter contracts PASS");
}
run().catch(e=>{console.error(e);process.exitCode=1;});
