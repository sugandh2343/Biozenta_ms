import type { Pool, PoolConnection } from "mysql2/promise";
export type FlowNode={id:string;type:"trigger"|"condition"|"action"|"delay";label:string;x:number;y:number;next?:string;otherwise?:string;minutes?:number;
  field?:"list"|"territory"|"consent"|"owner";operator?:"equals"|"not-equals"|"is-set";value?:string;
  action?:"create-followup"|"set-owner"|"set-territory";list?:string;territory?:string};
export function normalizeFlow(input:unknown):FlowNode[] {
  if(!Array.isArray(input)||input.length<2||input.length>30)throw Error("Invalid workflow");
  const legacy=input.every(n=>n&&n.id===undefined);
  const nodes:FlowNode[]=input.map((n:any,i)=>{
    if(!n||!["trigger","condition","action","delay"].includes(n.type)||typeof n.label!=="string"||!n.label.trim())throw Error("Invalid node");
    const id=legacy?"n"+i:String(n.id||"");
    if(!/^[a-zA-Z0-9_-]{1,64}$/.test(id))throw Error("Invalid node ID");
    const coordinate=(v:any,fallback:number)=>Number.isFinite(Number(v))?Math.max(0,Math.min(2000,Number(v))):fallback;
    return {id,type:n.type,label:n.label.trim().slice(0,200),x:legacy?30:coordinate(n.x,30),y:legacy?30+i*105:coordinate(n.y,30),
      next:legacy?(i<input.length-1?"n"+(i+1):undefined):n.next||undefined,
      otherwise:legacy&&n.type==="condition"&&i<input.length-1?"n"+(i+1):n.otherwise||undefined,
      minutes:n.type==="delay"?Math.max(0,Math.min(525600,Number(n.minutes)||0)):undefined,
      ...(n.type==="trigger"?{list:String(n.list||"").slice(0,200),territory:String(n.territory||"").slice(0,200)}:{}),
      ...(n.type==="condition"?{field:["list","territory","consent","owner"].includes(n.field)?n.field:"list",
        operator:["equals","not-equals","is-set"].includes(n.operator)?n.operator:"is-set",value:String(n.value||"").slice(0,200)}:{}),
      ...(n.type==="action"?{action:["create-followup","set-owner","set-territory"].includes(n.action)?n.action:"create-followup",
        value:String(n.value||"").slice(0,200)}:{})};
  });
  const map=new Map(nodes.map(n=>[n.id,n]));
  if(map.size!==nodes.length||nodes[0].type!=="trigger"||nodes.slice(1).some(n=>n.type==="trigger")||!nodes.some(n=>n.type==="action"))throw Error("Invalid triggers or actions");
  for(const n of nodes) {
    if((n.next&&!map.has(n.next))||(n.otherwise&&!map.has(n.otherwise))||(n.type==="condition"&&(!n.next||!n.otherwise))||
      (n.type!=="condition"&&n.otherwise))throw Error("Invalid connection");
    if(n.type==="condition"&&n.operator!=="is-set"&&!n.value)throw Error("Condition value required");
    if(n.type==="action"&&n.action!=="create-followup"&&!n.value)throw Error("Action value required");
  }
  const visited=new Set<string>(),active=new Set<string>();
  const visit=(id:string)=>{
    if(active.has(id))throw Error("Workflow cycles are not supported");
    if(visited.has(id))return;
    active.add(id);const n=map.get(id)!;
    for(const next of [n.next,n.otherwise])if(next)visit(next);
    active.delete(id);visited.add(id);
  };
  visit(nodes[0].id);
  if(visited.size!==nodes.length)throw Error("All nodes must be connected to the trigger");
  return nodes;
}
export function simulateFlow(nodes:FlowNode[],condition:boolean) {
  const map=new Map(nodes.map(n=>[n.id,n])), trace:FlowNode[]=[];
  let n:FlowNode|undefined=nodes[0];
  while(n&&trace.length<nodes.length){trace.push(n);n=map.get((n.type==="condition"&&!condition?n.otherwise:n.next)||"");}
  return trace.map(({id,type,label,minutes})=>({id,type,label,minutes}));
}
export async function initWorkflows(db:PoolConnection) {
  await db.execute("create table if not exists bmc_demo_flow_versions (id bigint unsigned primary key auto_increment,workflow_id bigint unsigned not null,definition longtext not null,created_at timestamp default current_timestamp,key flow_idx(workflow_id)) engine=InnoDB");
  await db.execute("create table if not exists bmc_demo_flow_runs (id bigint unsigned primary key auto_increment,workflow_id bigint unsigned not null,trace longtext not null,created_at timestamp default current_timestamp,key flow_idx(workflow_id)) engine=InnoDB");
  await db.execute("create table if not exists bmc_demo_flow_events (id bigint unsigned primary key auto_increment,contact_id bigint unsigned not null,event_type varchar(40) not null,versions longtext not null,state varchar(20) not null default 'waiting',created_at timestamp(3) default current_timestamp(3),unique key event_unique(contact_id,event_type),key event_state(state,id)) engine=InnoDB");
  await db.execute("create table if not exists bmc_demo_flow_jobs (id bigint unsigned primary key auto_increment,event_id bigint unsigned not null,workflow_id bigint unsigned not null,version_id bigint unsigned not null,contact_id bigint unsigned not null,node_id varchar(64) not null,state varchar(20) not null default 'waiting',due datetime(3) not null,attempts int not null default 0,last_error varchar(100) not null default '',created_at timestamp(3) default current_timestamp(3),unique key enrollment(event_id,workflow_id),key due_idx(state,due)) engine=InnoDB");
  await db.execute("create table if not exists bmc_demo_flow_steps (id bigint unsigned primary key auto_increment,job_id bigint unsigned not null,node_id varchar(64) not null,result varchar(40) not null,created_at timestamp(3) default current_timestamp(3),unique key step_once(job_id,node_id)) engine=InnoDB");
  const [flows]=await db.execute<any[]>("select id,data from bmc_demo_records r where kind='workflow' and not exists(select 1 from bmc_demo_flow_versions v where v.workflow_id=r.id)");
  for(const f of flows) {
    const data=JSON.parse(f.data);
    let nodes;try{nodes=normalizeFlow(data.nodes);}catch{continue;}
    await db.execute("insert into bmc_demo_flow_versions(workflow_id,definition) values(?,?)",[f.id,JSON.stringify({name:data.name,nodes})]);
  }
}
export async function saveWorkflow(pool:Pool,id:number|undefined,data:{name:string;nodes:FlowNode[]}) {
  const db=await pool.getConnection();
  try {
    await db.beginTransaction();
    let key=id;
    if(key) {
      const [rows]=await db.execute<any[]>("select data from bmc_demo_records where id=? and kind='workflow' for update",[key]);
      if(!rows.length)return 404;
      const old=JSON.parse(rows[0].data);
      await db.execute("update bmc_demo_records set data=? where id=?",[JSON.stringify({...data,status:old.status||"Configured"}),key]);
    } else {
      const [result]=await db.execute<any>("insert into bmc_demo_records(kind,data) values('workflow',?)",[JSON.stringify({...data,status:"Configured"})]);
      key=Number(result.insertId);
    }
    await db.execute("insert into bmc_demo_flow_versions(workflow_id,definition) values(?,?)",[key,JSON.stringify(data)]);
    await db.execute("insert into bmc_demo_audit(action) values('Saved workflow version')");
    await db.commit();return 204;
  } catch(e){await db.rollback();throw e;}
  finally{try{await db.rollback();}finally{db.release();}}
}
export async function setWorkflowState(pool:Pool,id:number,paused:boolean) {
  const db=await pool.getConnection();
  try {
    await db.beginTransaction();
    const [rows]=await db.execute<any[]>("select data from bmc_demo_records where id=? and kind='workflow' for update",[id]);
    if(!rows.length)return 404;
    const data=JSON.parse(rows[0].data);data.status=paused?"Paused":"Configured";
    await db.execute("update bmc_demo_records set data=? where id=?",[JSON.stringify(data),id]);
    await db.execute("insert into bmc_demo_audit(action) values(?)",["Workflow "+data.status]);
    await db.commit();return 204;
  } catch(e){await db.rollback();throw e;}
  finally{try{await db.rollback();}finally{db.release();}}
}
