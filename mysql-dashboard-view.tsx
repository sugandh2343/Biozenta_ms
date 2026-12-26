import React, { useEffect, useState } from "react";
import { ArrowUpRight, CalendarDays, CircleDollarSign, ClipboardCheck, Users } from "lucide-react";

const date = (d:Date) => d.toISOString().slice(0,10);
const rangeFor = (days:number) => ({from:date(new Date(Date.now()-(days-1)*86400000)),to:date(new Date())});
const money = (n:number) => new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(n);
const formatDay = (s:string) => new Date(s.slice(0,10)+"T00:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",timeZone:"UTC"});

export function DemoDashboard({isPublic,restricted=false,navigate}:{isPublic:boolean;restricted?:boolean;navigate:(page:number)=>void}) {
  const [preset,setPreset]=useState("30"),[range,setRange]=useState(rangeFor(30));
  const [summary,setSummary]=useState<any>(null),[error,setError]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    setError("");setSummary(null);
    const path=isPublic?"public-dashboard":"dashboard";
    fetch("/api/demo/"+path+"?"+new URLSearchParams(range),{signal:controller.signal})
      .then(r=>{if(!r.ok)throw Error(r.status===400?"Choose a valid range of up to 366 days.":"Unable to load dashboard.");return r.json();})
      .then(setSummary).catch(e=>{if(e.name!=="AbortError")setError(e.message);});
    return ()=>controller.abort();
  },[isPublic,range]);
  const changePreset=(value:string)=>{
    setPreset(value);
    if(value!=="custom")setRange(rangeFor(Number(value)));
  };
  const maxTrend=Math.max(1,...(summary?.audienceTrend||[]).map((x:any)=>x.count));
  const maxStage=Math.max(1,...(summary?.stages||[]).map((x:any)=>x.count));
  return <div className="demo-dashboard">
    <div className="dash-filters">
      <label>Date range<select value={preset} onChange={e=>changePreset(e.target.value)}>
        <option value="7">Last 7 days</option><option value="30">Last 30 days</option>
        <option value="90">Last 90 days</option><option value="custom">Custom range</option>
      </select></label>
      {preset==="custom"&&<><label>From<input type="date" value={range.from} onChange={e=>setRange({...range,from:e.target.value})}/></label>
        <label>To<input type="date" value={range.to} onChange={e=>setRange({...range,to:e.target.value})}/></label></>}
      <span className="dash-note">Synthetic demo data · No delivery metrics</span>
    </div>
    {error&&<p role="alert" className="error">{error}</p>}
    {!summary&&!error&&<p role="status">Loading dashboard…</p>}
    {summary&&<>
      <p className="dash-caption">Records created in the selected period. Currency in INR.</p>
      <div className="metrics dash-metrics">
        {([[Users,"New contacts",summary.totals.contacts,1],[ClipboardCheck,"Campaigns",summary.totals.campaigns,4],
          [CircleDollarSign,"Open pipeline",money(summary.totals.pipelineValue),6],[CalendarDays,"Pending approvals",summary.totals.pendingApprovals,4]] as any[])
          .filter(([, , ,target])=>!restricted||[1,6].includes(target))
          .map(([Icon,label,value,target]:any)=><button key={label} className="dash-kpi" onClick={()=>navigate(target)}>
            <span className="dash-icon"><Icon size={20}/></span><small>{label}</small><strong>{value}</strong><ArrowUpRight className="dash-arrow" size={16}/>
          </button>)}
      </div>
      <div className="dash-grid">
        <article><h2>Audience growth</h2><p>New contacts by week in the selected period</p>
          <div className="trend-chart" role="img" aria-label={summary.audienceTrend.map((b:any)=>formatDay(b.date)+": "+b.count).join(", ")}>
            {summary.audienceTrend.map((b:any)=><div className="trend-col" key={b.date}><b>{b.count}</b><i style={{height:(b.count/maxTrend*100)+"px"}}/><small>{formatDay(b.date)}</small></div>)}
          </div>
        </article>
        {!restricted&&<article><h2>Campaign status</h2><p>Campaigns created in the selected period</p>
          {summary.campaignStatuses.map((x:any)=><div className="dash-line" key={x.status}><span>{x.status}</span><b>{x.count}</b></div>)}
        </article>}
        <article><h2>Opportunities by stage</h2><p>Open and closed opportunities in the selected period</p>
          {summary.stages.map((x:any)=><div className="barrow" key={x.stage}><span>{x.stage}</span><div className="track"><i style={{width:100*x.count/maxStage+"%"}}/></div><b>{x.count}</b></div>)}
        </article>
        <article><h2>Territory performance</h2><p>Opportunity value and contacts in the selected period</p>
          {summary.territories.length?summary.territories.map((x:any)=><div className="dash-line" key={x.name}>
            <span>{x.name}<small>{x.contacts} contacts · {x.opportunities} opportunities</small></span><b>{money(x.value)}</b></div>):<p>No territory records in this period.</p>}
        </article>
        <article><h2>Sales conversion</h2><p>Closed opportunities in the selected period</p>
          <div className="dash-line"><span>Win rate</span><b>{summary.conversion.rate===null?"No closed deals":Math.round(summary.conversion.rate*100)+"%"}</b></div>
          {summary.salespeople.map((s:any)=><div className="dash-line" key={s.name}><span>{s.name}<small>{s.opportunities} opportunities · {s.won} won · {s.lost} lost</small></span><b>{money(s.wonValue)}</b></div>)}
        </article>
        {[["Upcoming campaigns",summary.upcomingCampaigns,4],["Follow-up reminders",summary.followups,11]].filter(([, ,target]:any)=>!restricted||target===11).map(([label,rows,target]:any)=>
          <article key={label}><h2>{label}</h2><p>Next scheduled records, regardless of date filter</p>
            {rows.length?rows.map((r:any)=><div className="dash-line" key={r.id}><span>{r.name}</span><b>{formatDay(r.date)}</b></div>):<p>Nothing scheduled.</p>}
            <button className="secondary dash-link" onClick={()=>navigate(target)}>View all</button>
          </article>)}
        <article><h2>Recent activity</h2><p>Recently created or updated records</p>
          {summary.recent.length?summary.recent.map((r:any)=><div className="dash-line" key={r.id}><span>{r.name}<small>{r.kind}</small></span><b>{formatDay(r.date)}</b></div>):<p>No activity in this period.</p>}
        </article>
        <article><h2>Quick navigation</h2><p>Open a workspace module</p><div className="quick-links">
          {[["Contacts",1],["Campaigns",4],["Pipeline",6],["Calendar",10],["Reports",12]].filter(([,target]:any)=>!restricted||target!==4).map(([label,target]:any)=>
            <button className="secondary" key={label} onClick={()=>navigate(target)}>{label}<ArrowUpRight size={15}/></button>)}
        </div></article>
      </div>
    </>}
  </div>;
}
