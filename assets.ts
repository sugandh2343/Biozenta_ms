import type {Express} from "express";
import type {Database} from "./database";
export function assetRoutes(api:Express,db:Database){
  api.get("/api/assets",async(_,r)=>{
    const u=r.locals.u;
    if(!["admin","reviewer"].includes(u.role))return r.sendStatus(403);
    r.json((await db.query("select id,title,url,category,status,requester,reviewer,comment,created,(requester<>$3) can_review from marketing_assets where tenant=$1 and ($2='admin' or (status='pending' and requester<>$3)) order by id desc",[u.tenant,u.role,u.id])).rows);
  });
  api.post("/api/assets",async(req,r)=>{
    const u=r.locals.u,{title,url,category}=req.body;
    if(u.role!=="admin")return r.sendStatus(403);
    let parsed:URL;
    try{parsed=new URL(url)}catch{return r.sendStatus(400)}
    if(typeof title!=="string"||!title.trim()||title.length>150||typeof url!=="string"||url.length>2000||
      parsed.protocol!=="https:"||parsed.username||parsed.password||!["Brochure","Presentation","Image","Document"].includes(category))return r.sendStatus(400);
    await db.transaction(async t=>{
      await t.query("insert into marketing_assets(tenant,title,url,category,requester) values($1,$2,$3,$4,$5)",[u.tenant,title.trim(),url,category,u.id]);
      await t.query("insert into audit(actor,action) values($1,$2)",[u.id,"Submitted asset "+title.trim()]);
    });
    r.sendStatus(204);
  });
  api.post("/api/asset-decision",async(req,r)=>{
    const u=r.locals.u,{id,status,comment}=req.body;
    if(!["admin","reviewer"].includes(u.role))return r.sendStatus(403);
    if(!Number.isSafeInteger(id)||!["approved","changes"].includes(status)||typeof comment!=="string"||!comment.trim()||comment.length>1000)return r.sendStatus(400);
    const ok=await db.transaction(async t=>{
      const result=await t.query("update marketing_assets set status=$1,reviewer=$2,comment=$3,decided=now() where tenant=$4 and id=$5 and requester<>$2 and status='pending' returning id",[status,u.id,comment.trim(),u.tenant,id]);
      if(!result.rows.length)return false;
      await t.query("insert into audit(actor,action) values($1,$2)",[u.id,"Asset "+id+" "+status]);return true;
    });
    r.sendStatus(ok?204:409);
  });
}
