import {validBlocks,markup} from "./blocks"
import express, { type Express } from "express";
import type { Database } from "./database";
import { normalize } from "./audience";
function escape(v: string) {
  return v
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
export function capture(
  api: Express,
  db: Database,
  mail?: import("./dispatch").Transport,
) {
  const lookup = async (id: string) =>
    (
      await db.query<any>(
        "select * from lead_forms where active and id::text=$1",
        [id],
      )
    ).rows[0];
  api.get("/forms/:id", async (req, r) => {
    const f = await lookup(req.params.id);
    if (!f) return r.sendStatus(404);
    r.set("Cache-Control", "no-store")
      .type("html")
      .send(
        '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
          escape(f.title) +
          '</title><link rel="stylesheet" href="/capture.css"><main><small>Biozenta</small><h1>' +
          escape(f.title) +
          "</h1><p>" +
          escape(f.description) +
          '</p>'+markup(f.blocks??[])+'<form method="post"><label>Full name<input name="name" required maxlength="120"></label><label>Email address<input type="email" name="email" required maxlength="254"></label>'+f.questions.map((q:any,i:number)=>'<label>'+escape(q.label)+'<input name="answer'+i+'" maxlength="300" '+(q.required?'required':'')+'></label>').join("")+'<label><input type="checkbox" name="consent" value="yes">' +
          escape(f.notice) +
          "</label><button>Submit enquiry</button></form></main></html>",
      );
  });
  let attempts = 0,
    reset = 0;
  api.post(
    "/forms/:id",
    express.urlencoded({ extended: false, limit: "32kb", parameterLimit: 12 }),
    async (req, r) => {
      if (Date.now() > reset) {
        reset = Date.now() + 60000;
        attempts = 0;
      }
      if (++attempts > 30) return r.sendStatus(429);
      const f = await lookup(req.params.id);
      if (!f) return r.sendStatus(404);
      const email = normalize(req.body?.email),
        name = req.body?.name,
        consent = req.body?.consent === "yes";
      if (
        !email ||
        typeof name !== "string" ||
        !name.trim() ||
        name.length > 120
      )
        return r.sendStatus(400);
const answers:string[]=[]
for(const [i,q] of f.questions.entries()){
const value=req.body["answer"+i]??""
if(typeof value!=="string"||value.length>300||(q.required&&!value.trim())||value.includes("\0"))return r.sendStatus(400)
answers.push(value.trim())
}
      const ok = await db.transaction(async (t) => {
        if (
          !(
            await t.query(
              "select id from lead_forms where active and id=$1 for share",
              [f.id],
            )
          ).rows.length
        )
          return false;
        await t.query(
          "insert into contacts(tenant,email,name,bucket,proof) values($1,$2,$3,$4,'') on conflict do nothing",
          [f.tenant, email, name.trim(), f.bucket],
        );
        const result = await t.query<any>(
          "insert into submissions(tenant,form,contact,consented,answers) select tenant,$1,id,$2,$5::jsonb from contacts where tenant=$3 and email=$4 on conflict do nothing returning id",
          [f.id, consent, f.tenant, email,JSON.stringify(answers)],
        );
        return result.rows[0]?.id ?? true;
      });
      if (!ok) return r.sendStatus(404);
      if (consent && typeof ok === "number")
        await invite(db, mail, ok, email).catch(() =>
          console.error("Confirmation submission failed"),
        );
      r.type("text").send("Thank you. Your enquiry has been recorded.");
    },
  );
}
export function forms(
  api: Express,
  db: Database,
  mail?: import("./dispatch").Transport,
) {
  const eligible =
    " from submissions s join lead_forms f on f.id=s.form and f.tenant=s.tenant join contacts c on c.id=s.contact and c.tenant=s.tenant left join confirmations v on v.submission=s.id where s.tenant=$1 and f.active and s.consented and not c.blocked and c.merged_into is null and c.proof='' and v.confirmed is null and (v.expires is null or v.expires<=now())";
  api.get("/api/confirmations", async (_, r) => {
    if (!mail) return r.json([]);
    const data = await db.query<any>(
      "select s.id,s.form,c.email" + eligible + " order by s.id",
      [r.locals.u.tenant],
    );
    r.json(data.rows.filter((x) => mail.allow.has(x.email)));
  });
  api.post("/api/confirmations", async (req, r) => {
    const u = r.locals.u,
      id = req.body.id;
    if (!Number.isSafeInteger(id)) return r.sendStatus(400);
    const [row] = (
      await db.query<any>("select c.email" + eligible + " and s.id=$2", [
        u.tenant,
        id,
      ])
    ).rows;
    if (!row || !mail?.allow.has(row.email)) return r.sendStatus(409);
    await db.query("insert into audit(actor,action) values($1,$2)", [
      u.id,
      "Requested confirmation retry " + id,
    ]);
    try {
      r.sendStatus((await invite(db, mail, id, row.email)) ? 204 : 409);
    } catch {
      r.sendStatus(502);
    }
  });
  api.get("/api/forms", async (_, r) =>
    r.json(
      (
        await db.query(
          "select f.*,count(s.id)::int submissions,count(s.id) filter(where s.consented)::int optins from lead_forms f left join submissions s on s.tenant=f.tenant and s.form=f.id where f.tenant=$1 group by f.id order by f.created desc",
          [r.locals.u.tenant],
        )
      ).rows,
    ),
  );
api.get("/api/forms/:id/responses",async(req,r)=>{
const u=r.locals.u, before=Number(req.query.before??2147483648)
if(!Number.isSafeInteger(before)||before<1||before>2147483648)return r.sendStatus(400)
const rows=await db.query("select s.id,c.email,s.answers,s.submitted from submissions s join contacts c on c.tenant=s.tenant and c.id=s.contact where s.tenant=$1 and s.form::text=$2 and s.id<$3::bigint order by s.id desc limit 51",[u.tenant,req.params.id,before])
await db.query("insert into audit(actor,action) values($1,$2)",[u.id,"Read form responses "+req.params.id.slice(0,36)])
r.json({rows:rows.rows.slice(0,50),more:rows.rows.length>50})
})
  api.post("/api/forms", async (req, r) => {
const {blocks,questions=[]}=req.body
if(!validBlocks(blocks)||!Array.isArray(questions)||questions.length>8||questions.some(q=>typeof q?.label!=="string"||!q.label.trim()||q.label.length>100||typeof q.required!=="boolean")||new Set(questions.map(q=>q.label.trim().toLowerCase())).size!==questions.length)return r.sendStatus(400)
    const { id, active, title, description, bucket, notice } = req.body,
      u = r.locals.u;
    if (
      id
        ? typeof active !== "boolean"
        : ![title, description, bucket, notice].every(
            (v) => typeof v === "string" && v.trim() && v.length <= 500,
          )
    )
      return r.sendStatus(400);
    const ok = await db.transaction(async (t) => {
      const result = id
        ? await t.query(
            "update lead_forms set active=$1 where tenant=$2 and id::text=$3 returning id",
            [active, u.tenant, id],
          )
        : await t.query(
            "insert into lead_forms(tenant,title,description,bucket,notice,blocks,questions) values($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb) returning id",
            [u.tenant, title, description, bucket.trim(), notice,blocks?JSON.stringify(blocks):null,JSON.stringify(questions)],
          );
      if (!result.rows.length) return false;
      await t.query("insert into audit(actor,action) values($1,$2)", [
        u.id,
        "form " +
          (result.rows[0] as any).id +
          (id ? (active ? " enabled" : " paused") : " created"),
      ]);
      return true;
    });
    r.sendStatus(ok ? 204 : 404);
  });
}

import { invite } from "./provenance";
