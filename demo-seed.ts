import type { Database } from "./database";
export const seedDemonstration = async (db: Database) => {
  await db.transaction(async t => {
    const [u] = (await t.query<{tenant:string}>("select tenant from users where email=$1", [process.env.ADMIN_EMAIL])).rows;
    await t.query("update organizations set name=$1 where tenant=$2", ["Biozenta Demonstration", u.tenant]);
    const exists = await t.query("select id from contacts where tenant=$1 limit 1", [u.tenant]);
    if (!exists.rows.length) {
    for (const [name, email, list] of [
      ["Sample Clinician A", "clinician-a@example.invalid", "Clinicians"],
      ["Sample Distributor B", "distributor-b@example.invalid", "Distributors"],
      ["Sample Institution C", "institution-c@example.invalid", "Institutions"],
    ]) await t.query("insert into contacts(tenant,name,email,bucket,proof) values($1,$2,$3,$4,'')", [u.tenant,name,email,list]);
    await t.query("insert into catalog(tenant,kind,code,label) values($1,'territory','DEMO','Demonstration territory'),($1,'product','SAMPLE','Sample product')", [u.tenant]);
    }
    const seeded=await t.query("select id from pipelines where tenant=$1 and label='Demonstration pipeline'",[u.tenant]);
    if(seeded.rows.length)return;
    const [admin]=(await t.query<{id:number}>("select id from users where tenant=$1 and email=$2",[u.tenant,process.env.ADMIN_EMAIL])).rows;
    for(const [kind,name] of [["distributor","Sample Distribution Network"],["institution","Sample Care Institution"],["customer","Sample Healthcare Customer"]])
      await t.query("insert into business_accounts(tenant,kind,name,territory) values($1,$2,$3,'DEMO') on conflict do nothing",[u.tenant,kind,name]);
    const [pipeline]=(await t.query<{id:number}>("insert into pipelines(tenant,label,stages,currency) values($1,'Demonstration pipeline',array['New','Qualified','Proposal','Won','Lost'],'INR') returning id",[u.tenant])).rows;
    const contacts=(await t.query<{id:number}>("select id from contacts where tenant=$1 order by id limit 3",[u.tenant])).rows;
    for(let i=0;i<contacts.length;i++){
      await t.query("insert into deals(tenant,pipeline,contact,owner,title,amount,stage) values($1,$2,$3,$4,$5,$6,$7)",[u.tenant,pipeline.id,contacts[i].id,admin.id,["Sample institutional enquiry","Sample distributor partnership","Sample product discussion"][i],[25000,42000,18000][i],["New","Qualified","Proposal"][i]]);
      await t.query("insert into followups(tenant,contact,title,due) values($1,$2,$3,now()+$4::int*interval '1 day')",[u.tenant,contacts[i].id,"Sample follow-up "+(i+1),i+1]);
    }
    const [draft]=(await t.query<{id:number}>("insert into drafts(tenant,subject,body,bucket,last_editor) values($1,'Sample product introduction','Draft content for demonstration review.','Clinicians',$2) returning id",[u.tenant,admin.id])).rows;
    await t.query("insert into campaign_reviews(tenant,draft,revision,requester) values($1,$2,1,$3) on conflict do nothing",[u.tenant,draft.id,admin.id]);
    await t.query("insert into workflows(tenant,label,action,value,delay_minutes,steps) values($1,'Sample enquiry follow-up','task','Review new enquiry',0,'[]') on conflict do nothing",[u.tenant]);
    await t.query("insert into calendar_events(tenant,title,starts,created_by) values($1,'Sample planning review',now()+interval '2 days',$2)",[u.tenant,admin.id]);
  });
};
