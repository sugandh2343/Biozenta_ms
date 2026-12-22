import type {Express} from "express";
export function integrationStatus(api:Express){
  api.get("/api/integration-status",(_,r)=>{
    if(r.locals.u.role!=="admin")return r.sendStatus(403);
    const e=process.env;
    r.json([
      {name:"Email / SMTP",configured:!!(e.PILOT_SEND==="enabled"&&e.SMTP_HOST&&e.SMTP_USER&&e.SMTP_PASS&&e.SMTP_FROM&&e.VERIFIED_SENDER&&e.PUBLIC_URL)},
      {name:"SMS gateway",configured:!!(e.BMC_CHANNEL_ENABLE==="true"&&e.BMC_CHANNEL_ENDPOINT&&e.BMC_CHANNEL_TOKEN&&e.BMC_CHANNEL_TEMPLATES?.split(",").some(x=>x.trim().startsWith("sms:")))},
      {name:"WhatsApp gateway",configured:!!(e.BMC_CHANNEL_ENABLE==="true"&&e.BMC_CHANNEL_ENDPOINT&&e.BMC_CHANNEL_TOKEN&&e.BMC_CHANNEL_TEMPLATES?.split(",").some(x=>x.trim().startsWith("whatsapp:")))},
      {name:"Push gateway",configured:!!(e.BMC_CHANNEL_ENABLE==="true"&&e.BMC_CHANNEL_ENDPOINT&&e.BMC_CHANNEL_TOKEN&&e.BMC_CHANNEL_TEMPLATES?.split(",").some(x=>x.trim().startsWith("push:")))},
      {name:"AI assistant",configured:!!(e.BMC_AI_ENABLE==="true"&&e.BMC_AI_ENDPOINT&&e.BMC_AI_TOKEN&&e.BMC_AI_MODEL)}
    ]);
  });
}
