import type { Express } from "express";
import type { Database } from "./database";
export type Node = {id:string;kind:"trigger"|"condition"|"tag"|"task"|"delay";value:string;minutes:number;x:number;y:number;next?:string;no?:string};
export function validGraph(nodes:unknown):nodes is Node[]{
  if(!Array.isArray(nodes)||nodes.length<2||nodes.length>50)return false;
  const ids=new Set<string>();
  for(const n of nodes){
    if(!n||typeof n.id!=="string"||!/^[a-z0-9_-]{1,40}$/.test(n.id)||ids.has(n.id)||
      !["trigger","condition","tag","task","delay"].includes(n.kind)||
      typeof n.value!=="string"||n.value.length>150||
      !Number.isInteger(n.minutes)||n.minutes<0||n.minutes>525600||
      !Number.isFinite(n.x)||!Number.isFinite(n.y)||n.x<0||n.x>4000||n.y<0||n.y>4000||
      (["condition","tag","task"].includes(n.kind)&&!n.value.trim())||
      (n.next!==undefined&&typeof n.next!=="string")||
      (n.kind==="condition" ? typeof n.no!=="string"||!n.next : n.no!==undefined))return false;
    ids.add(n.id);
  }
  const root=nodes.find(n=>n.kind==="trigger");
  if(!root||nodes[0]!==root||nodes.filter(n=>n.kind==="trigger").length!==1||!root.next)return false;
  const visiting=new Set<string>(),visited=new Set<string>();
  const list=nodes as Node[];
  function visit(id:string):boolean{
    if(visiting.has(id))return false;
    if(visited.has(id))return true;
    const n=list.find(x=>x.id===id);
    if(!n||(n.kind==="trigger"&&id!==root.id))return false;
    visiting.add(id);
    for(const target of [n.next,n.no])if(target!==undefined&&(!ids.has(target)||!visit(target)))return false;
    visiting.delete(id);visited.add(id);return true;
  }
  return visit(root.id)&&visited.size===nodes.length;
}
export function graphRoutes(api:Express,db:Database){
  api.post("/api/graph",async(req,r)=>{
    const {label,nodes,workflow,revision,segment}=req.body,u=r.locals.u;
    if(u.role!=="admin")return r.sendStatus(403);
    if(typeof label!=="string"||!label.trim()||label.length>150||!validGraph(nodes)||
      (segment!=null&&!Number.isSafeInteger(segment))||
      (workflow!==undefined&&(!Number.isSafeInteger(workflow)||!Number.isSafeInteger(revision))))return r.sendStatus(400);
    const ok=await db.transaction(async t=>{
      if(segment!=null&&!(await t.query("select id from segments where tenant=$1 and id=$2",[u.tenant,segment])).rows.length)return false;
      const result=workflow===undefined?
        await t.query("insert into workflows(tenant,label,segment,action,value,delay_minutes,steps,graph) values($1,$2,$3,'tag','graph',0,'[]',$4::jsonb) on conflict do nothing returning id",[u.tenant,label.trim(),segment??null,JSON.stringify(nodes)]):
        await t.query("update workflows set graph=$1::jsonb,segment=$2,revision=revision+1 where tenant=$3 and id=$4 and revision=$5 and label=$6 returning id",[JSON.stringify(nodes),segment??null,u.tenant,workflow,revision,label.trim()]);
      if(!result.rows.length)return false;
      await t.query("insert into audit(actor,action) values($1,$2)",[u.id,"Published visual workflow "+label.trim()]);
      return true;
    });
    r.sendStatus(ok?204:409);
  });
}
