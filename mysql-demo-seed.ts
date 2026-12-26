import type { PoolConnection } from "mysql2/promise";

// This versioned seed only adds synthetic records. The public copy is never
// derived from private workspace records.
export async function seedDashboardV2(db:PoolConnection) {
  await db.execute("create table if not exists bmc_demo_seed_versions (version varchar(60) primary key, applied_at timestamp default current_timestamp) engine=InnoDB");
  const [versions]=await db.execute<any[]>("select version from bmc_demo_seed_versions where version='dashboard-v2'");
  if(versions.length) return;
  const now=new Date(), offset=(days:number)=>new Date(now.getTime()+days*86400000);
  const regions=["North","South","East","West"];
  const records:{kind:string;data:any;age:number;unique?:string}[]=[];
  for(const region of regions) {
    records.push({kind:"territory",data:{name:"Demo "+region,description:"Synthetic region"},age:80});
    records.push({kind:"business",data:{name:"Demo "+region+" Care Network",type:"Institution",territory:"Demo "+region},age:60});
    records.push({kind:"business",data:{name:"Demo "+region+" Distribution",type:"Distributor",territory:"Demo "+region},age:55});
    records.push({kind:"product",data:{name:"Demo "+region+" product line",description:"Synthetic catalogue entry"},age:50});
    for(let i=0;i<9;i++) {
      const address=region.toLowerCase()+"."+i+"@example.invalid";
      records.push({kind:"contact",unique:address,age:i*8+regions.indexOf(region),
        data:{name:"Demo "+region+" clinician "+(i+1),email:address,list:"Clinicians",territory:"Demo "+region,consent:"Opted in",
          leadScore:Math.min(100,40+i*7),owner:"Demo team "+region,company:"Demo "+region+" Care Network"}});
    }
    for(const [i,stage] of ["New","Qualified","Proposal","Won"].entries())
      records.push({kind:"deal",age:12+i*5,data:{name:"Demo "+region+" opportunity "+(i+1),
        stage,amount:(i+1)*25000,territory:"Demo "+region,currency:"INR",owner:"Demo team "+region,company:"Demo "+region+" Care Network"}});
    const status=["Draft","Pending approval","Approved","Scheduled"][regions.indexOf(region)];
    records.push({kind:"campaign",age:8+regions.indexOf(region)*4,data:{name:"Demo "+region+" education campaign",
      subject:"Educational update",body:"Synthetic demonstration content.",list:"Clinicians",status,
      scheduled:offset(3+regions.indexOf(region)*2).toISOString().slice(0,10),territory:"Demo "+region}});
    records.push({kind:"followup",age:2,data:{name:"Demo "+region+" follow-up",date:offset(regions.indexOf(region)+1).toISOString().slice(0,10),status:"Open"}});
    records.push({kind:"event",age:2,data:{name:"Demo "+region+" planning review",date:offset(regions.indexOf(region)+2).toISOString().slice(0,10),status:"Open"}});
  }
  await db.beginTransaction();
  try {
    for(const [i,r] of records.entries()) {
      const created=offset(-r.age);
      await db.execute("insert into bmc_demo_records(kind,unique_key,data,created_at,updated_at) values(?,?,?,?,?)",
        [r.kind,r.unique||null,JSON.stringify(r.data),created,created]);
      await db.execute("insert into bmc_demo_public_records(seed_key,kind,data,created_at) values(?,?,?,?)",
        ["dashboard-v2:"+i,r.kind,JSON.stringify(r.data),created]);
    }
    await db.execute("insert into bmc_demo_seed_versions(version) values('dashboard-v2')");
    await db.commit();
  } catch(e) {await db.rollback();throw e;}
}
