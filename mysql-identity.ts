import type { PoolConnection } from "mysql2/promise";
import argon from "argon2";
const validEmail=(s:string)=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)&&s.length<=254;
export async function initDemoRoles(db:PoolConnection,adminEmail:string,password:string) {
  await db.execute("create table if not exists bmc_demo_user_roles (user_id int primary key,role varchar(20) not null unique,active boolean not null default true,foreign key(user_id) references bmc_demo_users(id)) engine=InnoDB");
  await db.execute("create table if not exists bmc_demo_user_regions (user_id int not null,territory varchar(200) not null,primary key(user_id,territory),foreign key(user_id) references bmc_demo_users(id)) engine=InnoDB");
  const reviewerEmail=(process.env.REVIEWER_EMAIL||"").trim().toLowerCase(), reviewerPassword=process.env.REVIEWER_PASSWORD||"";
  if((reviewerEmail||reviewerPassword)&&(!validEmail(reviewerEmail)||reviewerPassword.length<14||reviewerEmail===adminEmail||reviewerPassword===password))
    throw Error("Invalid independent reviewer configuration");
  const [users]=await db.execute<any[]>("select id,email,secret from bmc_demo_users order by id");
  if(users.length>2||users.length&&!users.some(u=>u.email===adminEmail)||
    users.some(u=>u.email!==adminEmail&&reviewerEmail&&u.email!==reviewerEmail))throw Error("Database belongs to another demo account");
  const desired=[{email:adminEmail,password,role:"admin"},...(reviewerEmail?[{email:reviewerEmail,password:reviewerPassword,role:"reviewer"}]:[])];
  await db.beginTransaction();
  try {
  for(const account of desired) {
    let user=users.find(u=>u.email===account.email);
    if(!user) {
      const [r]=await db.execute<any>("insert into bmc_demo_users(email,secret) values(?,?)",[account.email,await argon.hash(account.password)]);
      user={id:r.insertId};
    } else if(!await argon.verify(user.secret,account.password)) {
      await db.execute("update bmc_demo_users set secret=? where id=?",[await argon.hash(account.password),user.id]);
      await db.execute("delete from bmc_demo_sessions where user_id=?",[user.id]);
      await db.execute("insert into bmc_demo_audit(action) values('Demo credential rotated')");
    }
    await db.execute("insert into bmc_demo_user_roles(user_id,role,active) values(?,?,true) on duplicate key update active=true",[user.id,account.role]);
    const regions=(process.env[account.role==="admin"?"ADMIN_TERRITORIES":"REVIEWER_TERRITORIES"]||"").split(",").map(s=>s.trim()).filter(Boolean);
    if(regions.some(s=>s.length>200)||regions.length>100)throw Error("Invalid territory configuration");
    await db.execute("delete from bmc_demo_user_regions where user_id=?",[user.id]);
    for(const region of new Set(regions))await db.execute("insert into bmc_demo_user_regions(user_id,territory) values(?,?)",[user.id,region]);
  }
  if(!reviewerEmail) {
    await db.execute("update bmc_demo_user_roles set active=false where role='reviewer'");
    await db.execute("delete s from bmc_demo_sessions s join bmc_demo_user_roles r on r.user_id=s.user_id where r.role='reviewer'");
  }
  await db.commit();
  } catch(e){await db.rollback();throw e;}
}
