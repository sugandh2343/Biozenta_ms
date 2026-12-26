import assert from "node:assert/strict";
import { dashboardSummary, parseDashboardRange } from "./mysql-dashboard";
import { normalizeFlow, simulateFlow } from "./mysql-workflows";
import { normalizeBlocks } from "./mysql-marketing";
const now=new Date("2030-03-15T12:00:00Z");
assert.deepEqual(parseDashboardRange(undefined,undefined,now),{from:"2030-02-14",to:"2030-03-15"});
for(const pair of [["2030-02-30","2030-03-01"],["2030-03-16","2030-03-15"],["2028-01-01","2030-01-01"]])
  assert.throws(()=>parseDashboardRange(pair[0],pair[1],now));
const rows:any[]=[
  {id:1,kind:"contact",createdAt:"2030-03-01",data:{name:"A",territory:"North"}},
  {id:2,kind:"contact",createdAt:"2030-02-01",data:{name:"B"}},
  {id:3,kind:"deal",createdAt:"2030-03-02",data:{name:"C",stage:"Qualified",amount:100,territory:"North"}},
  {id:4,kind:"deal",createdAt:"2030-03-02",data:{name:"D",stage:"Won",amount:500}},
  {id:5,kind:"campaign",createdAt:"2030-03-03",data:{name:"E",status:"Pending approval",scheduled:"2030-03-18"}},
  {id:6,kind:"followup",createdAt:"2030-03-03",data:{name:"F",date:"2030-03-20"}}
];
const result=dashboardSummary(rows,{from:"2030-03-01",to:"2030-03-15"},now);
assert.equal(result.totals.contacts,1);
assert.equal(result.totals.pipelineValue,100);
assert.equal(result.totals.pendingApprovals,1);
assert.equal(result.audienceTrend.reduce((n,b)=>n+b.count,0),1);
assert.equal(result.territories.find(t=>t.name==="North")?.value,100);
assert.equal(result.upcomingCampaigns[0].id,5);
assert.equal(result.followups[0].id,6);
const flow=normalizeFlow([
  {id:"t",type:"trigger",label:"New",x:0,y:0,next:"c"},
  {id:"c",type:"condition",label:"Match",x:100,y:0,next:"a",otherwise:"b"},
  {id:"a",type:"action",label:"Yes",x:200,y:0},
  {id:"b",type:"action",label:"No",x:200,y:100}
]);
assert.equal(simulateFlow(flow,false).at(-1)?.id,"b");
assert.equal(simulateFlow(flow,true).at(-1)?.id,"a");
assert.throws(()=>normalizeFlow(flow.map(n=>n.id==="a"?{...n,next:"c"}:n)));
assert.throws(()=>normalizeFlow(flow.map(n=>n.id==="c"?{...n,otherwise:"missing"}:n)));
assert.throws(()=>normalizeBlocks([{type:"button",text:"Bad",url:"javascript:alert(1)"}]));
console.log("Dashboard range and persisted-record aggregation unit tests PASS");
