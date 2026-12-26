import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Activity, BarChart3, Building2, CalendarDays, ClipboardList, ContactRound, LayoutDashboard,
  Layers, ListFilter, Mail, Menu, Network, Package, Plus, Search, Settings2, Users, X, Download, LogOut } from "lucide-react";
import "./mysql-demo.css";
import { DemoDashboard } from "./mysql-dashboard-view";
import { EmailEditor, EmailPreview, legacyBlocks } from "./mysql-email-editor";
import { FlowCanvas, editorFlow, starterFlow } from "./mysql-flow-canvas";
import { CommunicationsView, AuditView } from "./mysql-communications-view";
import { EnterpriseView } from "./mysql-enterprise-view";

type RecordItem = { id:number; kind:string; data:Record<string,any>; createdAt:string };
const pages = [
  ["Overview","",LayoutDashboard],["Contacts","contact",Users],["Lists","list",Layers],
  ["Segments","segment",ListFilter],["Campaigns","campaign",Mail],["Automation","workflow",Network],
  ["Pipeline","deal",BarChart3],["Business accounts","business",Building2],
  ["Products","product",Package],["Territories","territory",ContactRound],
  ["Calendar","event",CalendarDays],["Follow-ups","followup",ClipboardList],["Reports","reports",Activity],
  ["Email templates","template",Mail],["Suppressions","suppressions",Settings2],
  ["Communications","communications",Mail],["Audit log","audit",ClipboardList],["Enterprise","enterprise",Settings2]
] as const;
const fields:Record<string,[string,string,string?][]> = {
  contact:[["email","Email","email"],["list","Contact list"],["company","Company"],["owner","Salesperson"],["leadScore","Lead score (0–100)","number"],["territory","Territory"],["consent","Consent","Unknown|Opted in|Opted out"]],
  segment:[["field","Filter field","list|email"],["value","Filter value"]],
  campaign:[["subject","Email subject"],["variantSubject","Alternate subject (A/B draft)"],["list","Audience list"],["scheduled","Planned date","date"]],
  template:[["subject","Default subject"]],
  deal:[["stage","Stage","New|Qualified|Proposal|Won|Lost"],["amount","Value (INR)","number"],["company","Company"],["owner","Salesperson"],["territory","Territory"],["description","Notes","textarea"]],
  business:[["type","Account type","Distributor|Customer|Institution"],["territory","Territory"],["description","Notes","textarea"]],
  event:[["date","Date","date"],["dealId","Linked opportunity","deal"],["description","Notes","textarea"]],
  followup:[["date","Due date","date"],["dealId","Linked opportunity","deal"],["status","Status","Open|Completed"],["description","Notes","textarea"]],
  list:[["description","Description","textarea"]],product:[["description","Description","textarea"]],
  territory:[["description","Description","textarea"]]
};
async function api(path:string, data?:unknown) {
  const r=await fetch("/api/"+path,data===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
  if(!r.ok) throw Error(r.status===401?"Email or password is incorrect.":r.status===503?"The workspace is starting. Please try again shortly.":r.status===409?"This record conflicts with an existing record.":r.status===429?"Please try again in a minute.":"Request failed. Check the fields and try again.");
  return r.status===204?null:r.json();
}
function csvDownload(rows:Record<string,any>[], filename:string) {
  if(!rows.length) return;
  const keys=Array.from(new Set(rows.flatMap(Object.keys)));
  const cell=(x:any)=>{let s=String(x??"");if(/^[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
  const blob=new Blob([[keys.map(cell).join(","),...rows.map(r=>keys.map(k=>cell(r[k])).join(","))].join("\r\n")],{type:"text/csv;charset=utf-8"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url);
}
function App() {
  const [user,setUser]=useState<any>(undefined),[error,setError]=useState(""),[items,setItems]=useState<RecordItem[]>([]);
  const [page,setPage]=useState(0),[drawer,setDrawer]=useState(false),[search,setSearch]=useState("");
  const [editing,setEditing]=useState<{kind:string;id?:number;data:Record<string,any>}|null>(null);
  const [preview,setPreview]=useState(false),[notice,setNotice]=useState("");
  const [publicEnabled,setPublicEnabled]=useState(false);
  const [reviews,setReviews]=useState<any[]>([]),[suppressions,setSuppressions]=useState<any[]>([]),[suppressionEmail,setSuppressionEmail]=useState("");
  const [flowHistory,setFlowHistory]=useState<any>(null),[trace,setTrace]=useState<any[]>([]),[condition,setCondition]=useState(true);
  const canEdit=!!user&&!user.public&&user.role==="admin",canReview=!!user&&user.role==="reviewer";
  const regional=!!user?.regions?.length;
  const available=(k:string)=>!regional||["","contact","deal","business","territory","event","followup","reports"].includes(k);
  const dialog=useRef<HTMLDialogElement>(null);
  const refresh=async()=>setItems(await api("demo/records"));
  const openPublic=async()=>{
    try {
      const result=await api("demo/public");
      setPublicEnabled(!!result.enabled);
      if(result.enabled){setItems(result.records);setUser({public:true});}
      else {setItems([]);setUser(null);}
    } catch {setUser(null);}
  };
  useEffect(()=>{
    if(sessionStorage.getItem("bmc-workspace-session"))
      api("me").then(setUser).catch(()=>{sessionStorage.removeItem("bmc-workspace-session");void openPublic();});
    else void openPublic();
  },[]);
  useEffect(()=>{if(user&&!user.public)refresh().catch(e=>setError(e.message));},[user]);
  useEffect(()=>{if(editing)dialog.current?.showModal();},[!!editing]);
  useEffect(()=>{
    setReviews([]);
    setFlowHistory(null);setTrace([]);setCondition(true);
    if(editing?.kind==="campaign"&&editing.id&&!user?.public)
      api("demo/campaign-reviews/"+editing.id).then(setReviews).catch(e=>setError(e.message));
    if(editing?.kind==="workflow"&&editing.id&&!user?.public)
      api("demo/workflow-history/"+editing.id).then(setFlowHistory).catch(e=>setError(e.message));
  },[editing?.kind,editing?.id,user]);
  useEffect(()=>{
    if(pages[page][1]==="suppressions"&&!user?.public)
      api("demo/suppressions").then(setSuppressions).catch(e=>setError(e.message));
  },[page,user]);
  const kind=pages[page][1], title=pages[page][0];
  const rows=items.filter(x=>x.kind===kind);
  const filtered=rows.filter(x=>JSON.stringify(x.data).toLowerCase().includes(search.toLowerCase()));
  const go=(i:number)=>{if(!available(pages[i][1]))return;setPage(i);setSearch("");setError("");setNotice("");setDrawer(false);};
  const edit=(record?:RecordItem)=>{
    setError("");setPreview(false);
    const defaults:Record<string,any>={deal:{stage:"New",amount:0},business:{type:"Distributor"},segment:{field:"list"},
      contact:{consent:"Unknown"},campaign:{blocks:[]},template:{blocks:[]},
      workflow:{nodes:starterFlow()}};
    const data=record?{...record.data}:{...(defaults[kind]||{})};
    if(!record&&regional&&user.regions.length===1&&["contact","deal","business"].includes(kind))data.territory=user.regions[0];
    if(kind==="campaign"&&!data.blocks)data.blocks=legacyBlocks(data.body||"");
    if(kind==="workflow")data.nodes=editorFlow(data.nodes);
    setEditing({kind,id:record?.id,data});
  };
  const change=(key:string,value:any)=>setEditing(e=>e?{...e,data:{...e.data,[key]:value}}:e);
  const save=async(e:React.FormEvent)=>{
    e.preventDefault();if(!editing||!canEdit)return;
    try {await api("demo/records",editing);setEditing(null);await refresh();setNotice("Record saved.");setError("");}
    catch(e:any){setError(e.message);}
  };
  if(user===undefined)return <div className="center">Loading workspace…</div>;
  if(!user)return <div className="login-bg"><form className="login-card" onSubmit={async e=>{
    e.preventDefault();setError("");try{await api("login",Object.fromEntries(new FormData(e.currentTarget)));const me=await api("me");sessionStorage.setItem("bmc-workspace-session","1");setUser(me);go(0);}catch(e:any){setError(e.message);}
  }}><div className="brand"><span className="mark"><Layers/></span><div>Biozenta<small>Marketing Cloud</small></div></div>
    <h1>Workspace sign in</h1><p>Access your controlled demonstration workspace.</p>
    <label>Email<input name="email" type="email" autoComplete="username" required/></label>
    <label>Password<input name="password" type="password" autoComplete="current-password" required/></label>
    {error&&<p role="alert" className="error">{error}</p>}<button>Sign in</button>
    {publicEnabled&&<button type="button" className="secondary" onClick={()=>{setError("");go(0);void openPublic();}}>View public demo</button>}
    <small>Demonstration environment · No live sending</small>
  </form></div>;
  const nav=<>{pages.map(([label,k,Icon],i)=>!available(k)||(!canEdit&&k==="suppressions")||(user.public&&["communications","audit","enterprise"].includes(k))?null:<button key={label} className={page===i?"active":""} onClick={()=>go(i)}><Icon size={19}/>{label}</button>)}</>;
  const counts=(k:string)=>items.filter(x=>x.kind===k).length;
  const segmentMatch=(c:RecordItem,s:RecordItem)=>String(c.data[s.data.field]||"").toLowerCase().includes(String(s.data.value).toLowerCase());
  return <div className="shell">
    <aside><div className="brand"><span className="mark"><Layers/></span><div>Biozenta<small>Marketing Cloud</small></div></div><div className="nav-label">WORKSPACE</div><nav>{nav}</nav></aside>
    {drawer&&<div className="drawer"><button className="close" onClick={()=>setDrawer(false)}><X/> Close</button><nav>{nav}</nav></div>}
    <section className="content"><header><button className="menu" onClick={()=>setDrawer(true)} aria-label="Open navigation"><Menu/></button>
      <span className="badge">{user.public?"Public demo · Read-only":canReview?"Demo reviewer":"Demo workspace"}</span><div className="account">{user.public?
        <button className="secondary" onClick={()=>{setUser(null);setError("");}}>Workspace sign in</button>:
        <>{user.email}<button aria-label="Sign out" onClick={async()=>{await api("logout",{});sessionStorage.removeItem("bmc-workspace-session");go(0);await openPublic();}}><LogOut size={18}/></button></>}</div>
    </header><main>
      <div className="heading"><div><small>BI O Z E N T A / WORKSPACE</small><h1>{title}</h1>
        <p>{page===0?"Workspace activity and records at a glance.":"Manage demonstration records in your workspace."}</p></div>
        {canEdit&&kind&&!(["reports","suppressions","communications","audit","enterprise"] as string[]).includes(kind)&&<button onClick={()=>edit()}><Plus size={18}/> Add {kind}</button>}
      </div>
      {error&&!editing&&<p role="alert" className="error">{error}</p>}{notice&&<p role="status" className="notice">{notice}</p>}
      {page===0?<DemoDashboard isPublic={!!user.public} restricted={regional} navigate={go}/>:
      kind==="communications"?<CommunicationsView items={items} reviewer={canReview}/>:
      kind==="audit"?<AuditView/>:kind==="enterprise"?<EnterpriseView items={items} reviewer={canReview}/>:kind==="suppressions"?<article>
        <h2>Email suppression list</h2><p>Suppressed addresses are excluded from new recipient snapshots.</p>
        <form className="tools" onSubmit={async e=>{e.preventDefault();try{await api("demo/suppressions",{email:suppressionEmail});
          setSuppressionEmail("");setSuppressions(await api("demo/suppressions"));setNotice("Address suppressed.");}catch(e:any){setError(e.message);}}}>
          <label>Email<input type="email" required value={suppressionEmail} onChange={e=>setSuppressionEmail(e.target.value)}/></label><button>Suppress address</button>
        </form>{suppressions.map(s=><div className="dash-line" key={s.email}><span>{s.email}</span><b>{s.reason}</b></div>)}
      </article>:kind==="reports"?<>
        <div className="metrics">{[["Contacts","contact"],["Campaign drafts","campaign"],["Opportunities","deal"],["Workflows","workflow"]].map(([label,k])=>
          <article key={k}><small>{label}</small><strong>{counts(k)}</strong><span>Workspace records</span></article>)}</div>
        <article><h2>Workspace activity</h2><p>Counts are calculated from saved demonstration records.</p>
          {[["Contacts","contact"],["Campaigns","campaign"],["Opportunities","deal"],["Business accounts","business"]].map(([label,k])=><div className="barrow" key={k}><span>{label}</span><div className="track"><i style={{width:100*counts(k)/Math.max(1,...["contact","campaign","deal","business"].map(counts))+"%"}}/></div><b>{counts(k)}</b></div>)}
        </article><article><h2>Recent records</h2>{items.slice(-8).reverse().map(x=><div className="recent" key={x.id}><b>{x.data.name}</b><span>{x.kind}</span></div>)}</article>
        {kind==="reports"&&<button onClick={()=>csvDownload(items.map(x=>({kind:x.kind,name:x.data.name,created:x.createdAt})),"workspace-report.csv")} disabled={!items.length}><Download size={16}/> Export report</button>}
      </>:<>
        <div className="tools"><label className="search"><Search size={17}/><input placeholder={"Search "+title.toLowerCase()} value={search} onChange={e=>setSearch(e.target.value)}/></label>
          {canEdit&&kind==="contact"&&<label className="file">Import CSV<input type="file" accept=".csv,text/csv" onChange={async e=>{
            const f=e.target.files?.[0];if(!f)return;try{let r=await api("demo/import",{csv:await f.text()});await refresh();setNotice(r.added+" added, "+r.duplicates+" duplicates.");setError("");}catch(e:any){setError(e.message);}e.target.value="";
          }}/></label>}
          {kind==="contact"&&<button className="secondary" onClick={()=>csvDownload(rows.map(x=>x.data),"contacts.csv")} disabled={!rows.length}><Download size={16}/> Export</button>}
        </div>
        {kind==="deal"&&<div className="pipeline">{["New","Qualified","Proposal","Won","Lost"].map(stage=><article key={stage}><h3>{stage}</h3>{filtered.filter(x=>x.data.stage===stage).map(x=><button className="cardlink" key={x.id} onClick={()=>edit(x)}>{x.data.name}<small>{x.data.amount}</small></button>)}</article>)}</div>}
        <article className="tablebox"><table><thead><tr><th>Name</th><th>Details</th><th>Action</th></tr></thead><tbody>
          {filtered.map(x=><tr key={x.id}><td><b>{x.data.name}</b></td><td>{x.data.email||x.data.status||x.data.stage||x.data.type||x.data.date||x.data.description||"—"}</td><td>
            <button className="secondary" onClick={()=>edit(x)}>{!canEdit?"View":kind==="campaign"&&x.data.status!=="Draft"?"New version":"Edit"}</button>
            {canEdit&&kind==="campaign"&&x.data.status==="Draft"&&<button className="secondary" onClick={async()=>{try{await api("demo/campaign-submit",{id:x.id});await refresh();setNotice("Submitted for approval.");}catch(e:any){setError(e.message);}}}>Submit</button>}
          </td></tr>)}
        </tbody></table>{!filtered.length&&<p className="empty">No matching records. Add one to get started.</p>}</article>
        {kind==="segment"&&rows.map(s=><article key={s.id}><h3>{s.data.name}</h3><p>{items.filter(c=>c.kind==="contact"&&segmentMatch(c,s)).length} matching contacts</p></article>)}
      </>}
    </main></section>
    {editing&&<dialog ref={dialog} className={editing.kind==="workflow"?"flow-dialog":""} onCancel={()=>{setEditing(null);setError("");}}><form onSubmit={save}>
      <div className="dialoghead"><h2>{!canEdit?"View":editing.id?"Edit":"Add"} {editing.kind}</h2><button type="button" className="secondary" onClick={()=>{setEditing(null);setError("");}}><X size={17}/></button></div>
      <fieldset disabled={!canEdit} className="record-fields">
      <label>Name<input required value={editing.data.name||""} onChange={e=>change("name",e.target.value)}/></label>
      {(fields[editing.kind]||[]).map(([key,label,type])=><label key={key}>{label}
        {type==="textarea"?<textarea value={editing.data[key]||""} onChange={e=>change(key,e.target.value)} rows={key==="body"?6:3}/>:
        type==="deal"?<select value={editing.data[key]||""} onChange={e=>change(key,e.target.value?Number(e.target.value):undefined)}>
          <option value="">None</option>{items.filter(x=>x.kind==="deal").map(x=><option key={x.id} value={x.id}>{x.data.name}</option>)}</select>:
        type?.includes("|")?<select value={editing.data[key]||type.split("|")[0]} onChange={e=>change(key,e.target.value)}>{type.split("|").map(v=><option key={v}>{v}</option>)}</select>:
        <input type={type||"text"} value={editing.data[key]||""} required={["email","date","field","value"].includes(key)} onChange={e=>change(key,e.target.value)}/>}
      </label>)}
      {editing.kind==="campaign"&&<label>Load a template<select defaultValue="" onChange={e=>{
        const t=items.find(x=>x.kind==="template"&&String(x.id)===e.target.value);
        if(t)setEditing(v=>v?{...v,data:{...v.data,subject:t.data.subject,blocks:t.data.blocks}}:v);
      }}><option value="">Choose template</option>{items.filter(x=>x.kind==="template").map(t=><option value={t.id} key={t.id}>{t.data.name}</option>)}</select></label>}
      {(editing.kind==="campaign"||editing.kind==="template")&&<EmailEditor blocks={editing.data.blocks||[]}
        readOnly={!canEdit} onChange={v=>change("blocks",v)}/>}
      </fieldset>
      {editing.kind==="deal"&&editing.id&&<article><h3>Opportunity timeline</h3>
        {items.filter(x=>["followup","event"].includes(x.kind)&&x.data.dealId===editing.id).map(x=><div className="dash-line" key={x.id}>
          <span>{x.data.name}<small>{x.kind} · {x.data.status}</small></span><b>{x.data.date?.slice(0,10)}</b></div>)}
        {!items.some(x=>["followup","event"].includes(x.kind)&&x.data.dealId===editing.id)&&<p>No linked activities yet.</p>}
      </article>}
      {editing.kind==="workflow"&&<FlowCanvas nodes={editing.data.nodes} readOnly={!canEdit} onChange={n=>change("nodes",n)}/>}
      {(editing.kind==="campaign"||editing.kind==="template")&&<><button type="button" className="secondary" onClick={()=>setPreview(!preview)}>{preview?"Hide preview":"Preview email"}</button>
        {preview&&<EmailPreview blocks={editing.data.blocks||[]} subject={editing.data.subject||""} variantSubject={editing.data.variantSubject}/>}</>}
      {editing.kind==="campaign"&&!user.public&&reviews.map(r=><article key={r.id}><h3>Review · {r.status}</h3>
        <p>Recipient snapshot · {r.recipients.length} eligible contacts at submission</p>
        {r.recipients.map((c:any)=><small className="snapshot-row" key={c.email}>{c.name} · {c.email}</small>)}
        {r.note&&<p>{r.note}</p>}</article>)}
      {editing.kind==="campaign"&&canReview&&editing.data.status==="Pending approval"&&reviews.some(r=>r.versionId&&r.status==="Pending approval")&&
        <div className="actions">{["approve","reject"].map(decision=><button type="button" key={decision} className="secondary" onClick={async()=>{
          try{await api("demo/campaign-review",{id:editing.id,decision});setEditing(null);await refresh();setNotice("Demo review recorded.");}catch(e:any){setError(e.message);}
        }}>{decision==="approve"?"Approve demo":"Return to draft"}</button>)}</div>}
      {editing.kind==="workflow"&&canEdit&&editing.id&&<article>
        <h3>Saved workflow execution</h3><p>New contacts enroll in the saved version. Actions create follow-ups or assign contact fields. Simulation does not execute actions.</p>
        <label>Condition outcome<select value={String(condition)} onChange={e=>setCondition(e.target.value==="true")}><option value="true">Match</option><option value="false">Otherwise</option></select></label>
        <div className="quick-links"><button type="button" onClick={async()=>{try{const r=await api("demo/workflow-simulate",{id:editing.id,condition});setTrace(r.trace);setFlowHistory(await api("demo/workflow-history/"+editing.id));}catch(e:any){setError(e.message);}}}>Simulate saved version</button>
          <button type="button" className="secondary" onClick={async()=>{try{const paused=editing.data.status!=="Paused";await api("demo/workflow-state",{id:editing.id,paused});change("status",paused?"Paused":"Configured");await refresh();}catch(e:any){setError(e.message);}}}>{editing.data.status==="Paused"?"Resume":"Pause"}</button></div>
        {trace.map((n:any,i:number)=><div className="dash-line" key={i}>{n.type} · {n.label}</div>)}
        {flowHistory&&<><p>{flowHistory.versions.length} saved versions · {flowHistory.runs.length} simulations shown</p>
          {(flowHistory.jobs||[]).map((j:any)=><div className="dash-line" key={"j"+j.id}><span>Contact {j.contactId} · {j.state}<small>Version {j.versionId} · {j.nodeId} · attempts {j.attempts}</small></span><small>{j.due}</small>
            {j.state==="failed"&&<button type="button" className="secondary" onClick={async()=>{try{await api("demo/workflow-retry",{id:j.id});setFlowHistory(await api("demo/workflow-history/"+editing.id));}catch(e:any){setError(e.message);}}}>Retry</button>}</div>)}
          {flowHistory.versions.map((v:any)=><div className="dash-line" key={"v"+v.id}><span>Version {v.id}</span><small>{v.createdAt}</small></div>)}
          {flowHistory.runs.map((r:any)=><div className="dash-line" key={"r"+r.id}><span>{r.trace.map((n:any)=>n.label).join(" → ")}</span><small>{r.createdAt}</small></div>)}</>}
      </article>}
      {error&&<p role="alert" className="error">{error}</p>}<div className="actions">{canEdit&&<button>Save record</button>}<button type="button" className="secondary" onClick={()=>{setEditing(null);setError("");}}>{!canEdit?"Close":"Cancel"}</button></div>
    </form></dialog>}
  </div>;
}
createRoot(document.getElementById("root")!).render(<App/>);
