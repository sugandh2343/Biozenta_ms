import React,{useEffect,useState} from "react";
import {api} from "./ui";
export function Business({calendar,admin}:{calendar:boolean;admin:boolean}){
  const [rows,set]=useState<any[]>([]),[error,warn]=useState(""),[filter,choose]=useState("All");
  const endpoint=calendar?"calendar":"business";
  const load=()=>api(endpoint).then(set).catch(e=>warn(e.message));
  useEffect(()=>{load();choose("All")},[calendar]);
  return <main><small>{calendar?"MARKETING / PLANNING":"BUSINESS / DIRECTORY"}</small>
    <h1>{calendar?"Marketing calendar":"Business accounts"}</h1>
    <p>{calendar?"Campaign schedules, follow-ups and planning events.":"Manage distributors, customers and healthcare institutions."}</p>
    {admin&&<details><summary>{calendar?"Add planning event":"Add business account"}</summary>
      <form onSubmit={async e=>{
        e.preventDefault();const f=e.currentTarget,v=Object.fromEntries(new FormData(f));
        if(calendar)v.starts=new Date(String(v.starts)).toISOString();
        try{await api(endpoint,v);f.reset();warn("");await load()}catch(e:any){warn(e.message)}
      }}>
        {calendar?<><label>Event title<input required name="title" maxLength={150}/></label>
        <label>Start time<input required type="datetime-local" name="starts"/></label></>:
        <><label>Account type<select name="kind"><option value="distributor">Distributor</option><option value="customer">Customer</option><option value="institution">Institution</option></select></label>
        <label>Account name<input required name="name" maxLength={150}/></label>
        <label>Territory code (optional)<input name="territory" maxLength={40}/></label></>}
        <button>Save record</button>
      </form>
    </details>}
    <strong>{error}</strong>
    <label>Filter<select value={filter} onChange={e=>choose(e.target.value)}>
      {(calendar?["All","Event","Campaign","Follow-up"]:["All","distributor","customer","institution"]).map(k=><option key={k}>{k}</option>)}
    </select></label>
    {calendar?<CalendarView rows={rows.filter(x=>filter==="All"||x.kind===filter)}/>:<article><div className="mobile-records">
      {rows.filter(x=>filter==="All"||x.kind===filter).map(x=><div key={x.id}><small>{x.kind}</small><h3>{x.name}</h3><p>Territory · {x.territory||"Unassigned"}</p></div>)}
    </div><table className="business-table"><thead><tr><th>{calendar?"Item":"Account"}</th><th>Type</th><th>{calendar?"Start":"Territory"}</th></tr></thead>
      <tbody>{rows.filter(x=>filter==="All"||x.kind===filter).map((x,i)=><tr key={x.id??i}><td>{x.name??x.title}</td><td>{x.kind}</td><td>{calendar?new Date(x.starts).toLocaleString():x.territory||"Unassigned"}</td></tr>)}</tbody>
    </table>{!rows.length&&<p>No records yet.</p>}</article>}
  </main>
}
function CalendarView({rows}:{rows:any[]}){
  const [date,select]=useState(()=>new Date()),[view,setView]=useState<"Month"|"Week"|"Agenda">(()=>window.innerWidth<=600?"Agenda":"Month");
  const day=(d:Date)=>new Date(d.getFullYear(),d.getMonth(),d.getDate());
  const first=new Date(date.getFullYear(),date.getMonth(),1);
  const start=view==="Month"?new Date(first.getFullYear(),first.getMonth(),1-first.getDay()):new Date(date.getFullYear(),date.getMonth(),date.getDate()-date.getDay());
  const days=Array.from({length:view==="Month"?42:7},(_,i)=>new Date(start.getFullYear(),start.getMonth(),start.getDate()+i));
  function move(n:number){select(d=>view==="Month"?new Date(d.getFullYear(),d.getMonth()+n,1):new Date(d.getFullYear(),d.getMonth(),d.getDate()+n*7))}
  const events=rows.filter(x=>Number.isFinite(Date.parse(x.starts))).sort((a,b)=>Date.parse(a.starts)-Date.parse(b.starts));
  return <article><nav aria-label="Calendar views">{(["Month","Week","Agenda"] as const).map(v=><button key={v} aria-pressed={view===v} onClick={()=>setView(v)}>{v}</button>)}</nav>
    <h2>{date.toLocaleDateString(undefined,{month:"long",year:"numeric"})}</h2>
    <nav><button onClick={()=>move(-1)}>Previous</button><button onClick={()=>select(new Date())}>Today</button><button onClick={()=>move(1)}>Next</button></nav>
    {view==="Agenda"?<div className="calendar-agenda">{events.filter(x=>day(new Date(x.starts))>=day(date)).map((x,i)=><p key={i}><b>{x.title}</b><br/>{new Date(x.starts).toLocaleString()} · {x.kind}</p>)}
      {!events.some(x=>day(new Date(x.starts))>=day(date))&&<p>No upcoming entries.</p>}</div>:
      <div className="calendar-grid">{days.map(d=>{
        const matching=events.filter(x=>+day(new Date(x.starts))===+day(d));
        return <div key={d.toISOString()}><button onClick={()=>{select(d);setView("Agenda")}} aria-label={d.toLocaleDateString()}>{d.getDate()}</button>
          {matching.map((x,i)=><p key={i}>{x.title}</p>)}</div>
      })}</div>}
  </article>
}
