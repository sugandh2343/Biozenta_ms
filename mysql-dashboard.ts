export type DemoRow = {id:number;kind:string;data:any;createdAt:Date|string;updatedAt?:Date|string};
export type DateRange = {from:string;to:string};
export function parseDashboardRange(from:unknown,to:unknown,now=new Date()):DateRange {
  const day=(d:Date)=>d.toISOString().slice(0,10);
  const end=day(now), start=day(new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()-29)));
  const a=from===undefined?start:String(from), b=to===undefined?end:String(to);
  const valid=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&day(new Date(s))===s;
  if(!valid(a)||!valid(b)||a>b||Date.parse(b)-Date.parse(a)>366*86400000) throw Error("Invalid date range");
  return {from:a,to:b};
}
export function dashboardSummary(rows:DemoRow[],range:DateRange,now=new Date()) {
  const day=(value:any)=>{const d=new Date(value);return Number.isNaN(d.getTime())?"":d.toISOString().slice(0,10);};
  const within=(value:any)=>{const d=day(value);return d>=range.from&&d<=range.to;};
  const kind=(k:string)=>rows.filter(r=>r.kind===k);
  const contacts=kind("contact").filter(r=>within(r.createdAt)),
    campaigns=kind("campaign").filter(r=>within(r.createdAt)),
    deals=kind("deal").filter(r=>within(r.createdAt));
  const trend=new Map<string,number>();
  for(const r of contacts) {
    const d=day(r.createdAt);
    const index=Math.floor((Date.parse(d)-Date.parse(range.from))/86400000/7);
    const bucket=day(Date.parse(range.from)+index*7*86400000);
    trend.set(bucket,(trend.get(bucket)||0)+1);
  }
  const buckets:{date:string;count:number}[]=[];
  for(let t=Date.parse(range.from);t<=Date.parse(range.to);t+=7*86400000)
    buckets.push({date:day(t),count:trend.get(day(t))||0});
  const stages=["New","Qualified","Proposal","Won","Lost"].map(stage=>{
    const matches=deals.filter(r=>r.data.stage===stage);
    return {stage,count:matches.length,value:matches.reduce((n,r)=>n+(Number(r.data.amount)||0),0)};
  });
  const statuses=["Draft","Pending approval","Approved","Scheduled"].map(status=>({status,count:campaigns.filter(r=>r.data.status===status).length}));
  const territories=new Map<string,{name:string;contacts:number;opportunities:number;value:number}>();
  const territory=(name:string)=>{
    if(!territories.has(name)) territories.set(name,{name,contacts:0,opportunities:0,value:0});
    return territories.get(name)!;
  };
  for(const r of contacts) territory(r.data.territory||"Unassigned").contacts++;
  for(const r of deals) {
    const t=territory(r.data.territory||"Unassigned");
    t.opportunities++; t.value+=Number(r.data.amount)||0;
  }
  const salespeople=new Map<string,{name:string;opportunities:number;won:number;lost:number;wonValue:number}>();
  for(const r of deals) {
    const name=r.data.owner||"Unassigned";
    if(!salespeople.has(name))salespeople.set(name,{name,opportunities:0,won:0,lost:0,wonValue:0});
    const s=salespeople.get(name)!;s.opportunities++;
    if(r.data.stage==="Won"){s.won++;s.wonValue+=Number(r.data.amount)||0;}
    if(r.data.stage==="Lost")s.lost++;
  }
  const won=stages.find(s=>s.stage==="Won")!.count,lost=stages.find(s=>s.stage==="Lost")!.count;
  const upcoming=(k:string,dateKey:string)=>kind(k).filter(r=>r.data.status!=="Completed"&&r.data[dateKey]&&day(r.data[dateKey])>=day(now))
    .sort((a,b)=>String(a.data[dateKey]).localeCompare(String(b.data[dateKey]))).slice(0,6)
    .map(r=>({id:r.id,name:r.data.name,date:r.data[dateKey]}));
  return {
    range,totals:{contacts:contacts.length,campaigns:campaigns.length,opportunities:deals.length,
      pipelineValue:stages.filter(s=>s.stage!=="Won"&&s.stage!=="Lost").reduce((n,s)=>n+s.value,0),
      pendingApprovals:statuses.find(s=>s.status==="Pending approval")!.count,workflows:kind("workflow").length},
    audienceTrend:buckets,campaignStatuses:statuses,stages,territories:[...territories.values()].sort((a,b)=>b.value-a.value),
    salespeople:[...salespeople.values()],conversion:{won,lost,rate:won+lost?won/(won+lost):null},
    upcomingCampaigns:upcoming("campaign","scheduled"),followups:upcoming("followup","date"),
    recent:rows.filter(r=>within(r.updatedAt||r.createdAt)).sort((a,b)=>new Date(b.updatedAt||b.createdAt).getTime()-new Date(a.updatedAt||a.createdAt).getTime())
      .slice(0,8).map(r=>({id:r.id,kind:r.kind,name:r.data.name,date:r.updatedAt||r.createdAt}))
  };
}
