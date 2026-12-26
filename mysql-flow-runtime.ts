import type { Pool, PoolConnection } from "mysql2/promise";
import { normalizeFlow, type FlowNode } from "./mysql-workflows";

// Capture the eligible published versions when the contact is created.
export async function enqueueContact(db:PoolConnection,contactId:number) {
  const [flows]=await db.execute<any[]>(`select r.id,r.data,v.id version_id from bmc_demo_records r
    join bmc_demo_flow_versions v on v.workflow_id=r.id
    where r.kind='workflow' and v.id=(select max(v2.id) from bmc_demo_flow_versions v2 where v2.workflow_id=r.id)`);
  const versions=flows.filter(f=>JSON.parse(f.data).status==="Configured").map(f=>({workflow:Number(f.id),version:Number(f.version_id)}));
  await db.execute("insert into bmc_demo_flow_events(contact_id,event_type,versions) values(?,'contact.created',?) on duplicate key update contact_id=values(contact_id)",
    [contactId,JSON.stringify(versions)]);
}
function matches(node:FlowNode,contact:any) {
  const actual=String(contact[node.field||"list"]||""), expected=node.value||"";
  return node.operator==="equals"?actual===expected:node.operator==="not-equals"?actual!==expected:!!actual;
}
async function enrollOne(pool:Pool) {
  const db=await pool.getConnection();
  try {
    await db.beginTransaction();
    const [events]=await db.execute<any[]>("select * from bmc_demo_flow_events where state='waiting' order by id limit 1 for update");
    if(!events.length){await db.commit();return false;}
    const event=events[0];
    const [contacts]=await db.execute<any[]>("select data from bmc_demo_records where id=? and kind='contact'",[event.contact_id]);
    if(contacts.length) {
      const contact=JSON.parse(contacts[0].data);
      const [suppressed]=await db.execute<any[]>("select email from bmc_demo_suppressions where email=?",[contact.email]);
      if(contact.consent!=="Opted out"&&!suppressed.length)for(const v of JSON.parse(event.versions)) {
        const [versions]=await db.execute<any[]>("select definition from bmc_demo_flow_versions where id=? and workflow_id=?",[v.version,v.workflow]);
        const [flows]=await db.execute<any[]>("select data from bmc_demo_records where id=? and kind='workflow'",[v.workflow]);
        if(!versions.length||!flows.length||JSON.parse(flows[0].data).status!=="Configured")continue;
        const nodes=normalizeFlow(JSON.parse(versions[0].definition).nodes), trigger=nodes[0];
        if((trigger.list&&trigger.list!==contact.list)||(trigger.territory&&trigger.territory!==contact.territory))continue;
        await db.execute("insert into bmc_demo_flow_jobs(event_id,workflow_id,version_id,contact_id,node_id,due) values(?,?,?,?,?,utc_timestamp(3)) on duplicate key update event_id=values(event_id)",
          [event.id,v.workflow,v.version,event.contact_id,trigger.id]);
      }
    }
    await db.execute("update bmc_demo_flow_events set state='completed' where id=?",[event.id]);
    await db.commit();return true;
  } catch(e){await db.rollback();throw e;}finally{db.release();}
}
async function advanceOne(pool:Pool) {
  const db=await pool.getConnection();
  try {
    await db.beginTransaction();
    const [jobs]=await db.execute<any[]>("select * from bmc_demo_flow_jobs where state in ('waiting','paused') and due<=utc_timestamp(3) order by due,id limit 1 for update");
    if(!jobs.length){await db.commit();return false;}
    const job=jobs[0];
    await db.query("savepoint step");
    try {
      const [flows]=await db.execute<any[]>("select data from bmc_demo_records where id=? and kind='workflow' for update",[job.workflow_id]);
      if(!flows.length)throw Error("Workflow missing");
      if(JSON.parse(flows[0].data).status==="Paused") {
        await db.execute("update bmc_demo_flow_jobs set state='paused',due=date_add(utc_timestamp(3),interval 5 second) where id=?",[job.id]);
        await db.commit();return true;
      }
      const [contacts]=await db.execute<any[]>("select data from bmc_demo_records where id=? and kind='contact' for update",[job.contact_id]);
      const [versions]=await db.execute<any[]>("select definition from bmc_demo_flow_versions where id=? and workflow_id=?",[job.version_id,job.workflow_id]);
      if(!versions.length)throw Error("Version missing");
      const nodes=normalizeFlow(JSON.parse(versions[0].definition).nodes), node=nodes.find(n=>n.id===job.node_id);
      if(!node)throw Error("Node missing");
      const contact=contacts.length?JSON.parse(contacts[0].data):null;
      const [blocked]=contact?await db.execute<any[]>("select email from bmc_demo_suppressions where email=?",[contact.email]):[[]];
      const excluded=!contact||contact.consent==="Opted out"||blocked.length>0;
      let next=node.next,result=excluded?"excluded":"executed";
      if(!excluded) {
        if(node.type==="condition"){const yes=matches(node,contact);next=yes?node.next:node.otherwise;result=yes?"match":"otherwise";}
        if(node.type==="action") {
          if(node.action==="set-owner"||node.action==="set-territory") {
            contact[node.action==="set-owner"?"owner":"territory"]=node.value;
            await db.execute("update bmc_demo_records set data=? where id=?",[JSON.stringify(contact),job.contact_id]);
          } else {
            const task={name:node.value||node.label,date:new Date().toISOString().slice(0,10),status:"Open",
              description:"Workflow follow-up for "+contact.name,contactId:Number(job.contact_id)};
            await db.execute("insert into bmc_demo_records(kind,unique_key,data) values('followup',?,?) on duplicate key update unique_key=values(unique_key)",
              ["flow:"+job.id+":"+node.id,JSON.stringify(task)]);
          }
        }
      }
      await db.execute("insert into bmc_demo_flow_steps(job_id,node_id,result) values(?,?,?)",[job.id,node.id,result]);
      if(excluded||!next)await db.execute("update bmc_demo_flow_jobs set state=?,attempts=0 where id=?",[excluded?"excluded":"completed",job.id]);
      else await db.execute("update bmc_demo_flow_jobs set node_id=?,state='waiting',attempts=0,last_error='',due=date_add(utc_timestamp(3),interval ? second) where id=?",
        [next,node.type==="delay"?(node.minutes||0)*60:0,job.id]);
      await db.commit();return true;
    } catch(e) {
      await db.query("rollback to savepoint step");
      const attempts=Number(job.attempts)+1;
      await db.execute("update bmc_demo_flow_jobs set attempts=?,state=?,last_error='STEP_FAILED',due=date_add(utc_timestamp(3),interval ? second) where id=?",
        [attempts,attempts>=5?"failed":"waiting",Math.min(300,2**attempts),job.id]);
      await db.commit();return true;
    }
  } catch(e){await db.rollback();throw e;}finally{db.release();}
}
export async function workflowTick(pool:Pool) {
  const [org]=await pool.execute<any[]>("select subscription_status from bmc_demo_org_settings where id=1");
  if(org.length&&["Suspended","Cancelled"].includes(org[0].subscription_status))return;
  for(let i=0;i<25;i++)if(!await enrollOne(pool))break;
  for(let i=0;i<50;i++)if(!await advanceOne(pool))break;
}
export function startWorkflowWorker(pool:Pool) {
  let running:Promise<void>|undefined,stopped=false;
  const tick=()=>{
    if(stopped||running)return;
    running=workflowTick(pool).catch(()=>console.error("MySQL workflow worker tick failed")).finally(()=>{running=undefined;});
  };
  const timer=setInterval(tick,1000);timer.unref();tick();
  return async()=>{stopped=true;clearInterval(timer);await running;};
}
