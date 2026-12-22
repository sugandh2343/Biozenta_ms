import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Activity, BarChart3, Building2, CalendarDays, ClipboardList, ContactRound, LayoutDashboard,
  Layers, ListFilter, Mail, Menu, Network, Package, Plus, Search, Settings2, Users, X, Download, LogOut } from "lucide-react";
import "./mysql-demo.css";

type RecordItem = { id:number; kind:string; data:Record<string,any>; createdAt:string };
const pages = [
  ["Overview","",LayoutDashboard],["Contacts","contact",Users],["Lists","list",Layers],
  ["Segments","segment",ListFilter],["Campaigns","campaign",Mail],["Automation","workflow",Network],
  ["Pipeline","deal",BarChart3],["Business accounts","business",Building2],
  ["Products","product",Package],["Territories","territory",ContactRound],
  ["Calendar","event",CalendarDays],["Follow-ups","followup",ClipboardList],["Reports","reports",Activity]
] as const;
const fields:Record<string,[string,string,string?][]> = {
  contact:[["email","Email","email"],["list","Contact list"]],
  segment:[["field","Filter field","list|email"],["value","Filter value"]],
  campaign:[["subject","Email subject"],["list","Audience list"],["scheduled","Planned date","date"],["body","Email content","textarea"]],
  deal:[["stage","Stage","New|Qualified|Proposal|Won|Lost"],["amount","Value","number"],["description","Notes","textarea"]],
  business:[["type","Account type","Distributor|Customer|Institution"],["territory","Territory"],["description","Notes","textarea"]],
  event:[["date","Date","date"],["description","Notes","textarea"]],
  followup:[["date","Due date","date"],["description","Notes","textarea"]],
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
  const kind=pages[page][1], title=pages[page][0];
  const rows=items.filter(x=>x.kind===kind);
  const filtered=rows.filter(x=>JSON.stringify(x.data).toLowerCase().includes(search.toLowerCase()));
  const go=(i:number)=>{setPage(i);setSearch("");setError("");setNotice("");setDrawer(false);};
  const edit=(record?:RecordItem)=>{
    setError("");setPreview(false);
    const defaults:Record<string,any>={deal:{stage:"New",amount:0},business:{type:"Distributor"},segment:{field:"list"},
      workflow:{nodes:[{type:"trigger",label:"New contact"},{type:"action",label:"Create follow-up"}]}};
    setEditing({kind,id:record?.id,data:record?{...record.data}:{...(defaults[kind]||{})}});
  };
  const change=(key:string,value:any)=>setEditing(e=>e?{...e,data:{...e.data,[key]:value}}:e);
  const save=async(e:React.FormEvent)=>{
    e.preventDefault();if(!editing||user?.public)return;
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
  const nav=<>{pages.map(([label,,Icon],i)=><button key={label} className={page===i?"active":""} onClick={()=>go(i)}><Icon size={19}/>{label}</button>)}</>;
  const counts=(k:string)=>items.filter(x=>x.kind===k).length;
  const segmentMatch=(c:RecordItem,s:RecordItem)=>String(c.data[s.data.field]||"").toLowerCase().includes(String(s.data.value).toLowerCase());
  return <div className="shell">
    <aside><div className="brand"><span className="mark"><Layers/></span><div>Biozenta<small>Marketing Cloud</small></div></div><div className="nav-label">WORKSPACE</div><nav>{nav}</nav></aside>
    {drawer&&<div className="drawer"><button className="close" onClick={()=>setDrawer(false)}><X/> Close</button><nav>{nav}</nav></div>}
    <section className="content"><header><button className="menu" onClick={()=>setDrawer(true)} aria-label="Open navigation"><Menu/></button>
      <span className="badge">{user.public?"Public demo · Read-only":"Demo workspace"}</span><div className="account">{user.public?
        <button className="secondary" onClick={()=>{setUser(null);setError("");}}>Workspace sign in</button>:
        <>{user.email}<button aria-label="Sign out" onClick={async()=>{await api("logout",{});sessionStorage.removeItem("bmc-workspace-session");go(0);await openPublic();}}><LogOut size={18}/></button></>}</div>
    </header><main>
      <div className="heading"><div><small>BI O Z E N T A / WORKSPACE</small><h1>{title}</h1>
        <p>{page===0?"Workspace activity and records at a glance.":"Manage demonstration records in your workspace."}</p></div>
        {!user.public&&kind&&kind!=="reports"&&<button onClick={()=>edit()}><Plus size={18}/> Add {kind}</button>}
      </div>
      {error&&!editing&&<p role="alert" className="error">{error}</p>}{notice&&<p role="status" className="notice">{notice}</p>}
      {(page===0||kind==="reports")?<>
        <div className="metrics">{[["Contacts","contact"],["Campaign drafts","campaign"],["Opportunities","deal"],["Workflows","workflow"]].map(([label,k])=>
          <article key={k}><small>{label}</small><strong>{counts(k)}</strong><span>Workspace records</span></article>)}</div>
        <article><h2>Workspace activity</h2><p>Counts are calculated from saved demonstration records.</p>
          {[["Contacts","contact"],["Campaigns","campaign"],["Opportunities","deal"],["Business accounts","business"]].map(([label,k])=><div className="barrow" key={k}><span>{label}</span><div className="track"><i style={{width:100*counts(k)/Math.max(1,...["contact","campaign","deal","business"].map(counts))+"%"}}/></div><b>{counts(k)}</b></div>)}
        </article><article><h2>Recent records</h2>{items.slice(-8).reverse().map(x=><div className="recent" key={x.id}><b>{x.data.name}</b><span>{x.kind}</span></div>)}</article>
        {kind==="reports"&&<button onClick={()=>csvDownload(items.map(x=>({kind:x.kind,name:x.data.name,created:x.createdAt})),"workspace-report.csv")} disabled={!items.length}><Download size={16}/> Export report</button>}
      </>:<>
        <div className="tools"><label className="search"><Search size={17}/><input placeholder={"Search "+title.toLowerCase()} value={search} onChange={e=>setSearch(e.target.value)}/></label>
          {!user.public&&kind==="contact"&&<label className="file">Import CSV<input type="file" accept=".csv,text/csv" onChange={async e=>{
            const f=e.target.files?.[0];if(!f)return;try{let r=await api("demo/import",{csv:await f.text()});await refresh();setNotice(r.added+" added, "+r.duplicates+" duplicates.");setError("");}catch(e:any){setError(e.message);}e.target.value="";
          }}/></label>}
          {kind==="contact"&&<button className="secondary" onClick={()=>csvDownload(rows.map(x=>x.data),"contacts.csv")} disabled={!rows.length}><Download size={16}/> Export</button>}
        </div>
        {kind==="deal"&&<div className="pipeline">{["New","Qualified","Proposal","Won","Lost"].map(stage=><article key={stage}><h3>{stage}</h3>{filtered.filter(x=>x.data.stage===stage).map(x=><button className="cardlink" key={x.id} onClick={()=>edit(x)}>{x.data.name}<small>{x.data.amount}</small></button>)}</article>)}</div>}
        <article className="tablebox"><table><thead><tr><th>Name</th><th>Details</th><th>Action</th></tr></thead><tbody>
          {filtered.map(x=><tr key={x.id}><td><b>{x.data.name}</b></td><td>{x.data.email||x.data.status||x.data.stage||x.data.type||x.data.date||x.data.description||"—"}</td><td>
            <button className="secondary" onClick={()=>edit(x)}>{user.public||kind==="campaign"&&x.data.status!=="Draft"?"View":"Edit"}</button>
            {!user.public&&kind==="campaign"&&x.data.status==="Draft"&&<button className="secondary" onClick={async()=>{try{await api("demo/campaign-submit",{id:x.id});await refresh();setNotice("Submitted for approval.");}catch(e:any){setError(e.message);}}}>Submit</button>}
          </td></tr>)}
        </tbody></table>{!filtered.length&&<p className="empty">No matching records. Add one to get started.</p>}</article>
        {kind==="segment"&&rows.map(s=><article key={s.id}><h3>{s.data.name}</h3><p>{items.filter(c=>c.kind==="contact"&&segmentMatch(c,s)).length} matching contacts</p></article>)}
      </>}
    </main></section>
    {editing&&<dialog ref={dialog} onCancel={()=>{setEditing(null);setError("");}}><form onSubmit={save}>
      <div className="dialoghead"><h2>{user.public?"View":editing.id?"Edit":"Add"} {editing.kind}</h2><button type="button" className="secondary" onClick={()=>{setEditing(null);setError("");}}><X size={17}/></button></div>
      <fieldset disabled={!!user.public} className="record-fields">
      <label>Name<input required value={editing.data.name||""} onChange={e=>change("name",e.target.value)}/></label>
      {(fields[editing.kind]||[]).map(([key,label,type])=><label key={key}>{label}
        {type==="textarea"?<textarea value={editing.data[key]||""} onChange={e=>change(key,e.target.value)} rows={key==="body"?6:3}/>:
        type?.includes("|")?<select value={editing.data[key]||type.split("|")[0]} onChange={e=>change(key,e.target.value)}>{type.split("|").map(v=><option key={v}>{v}</option>)}</select>:
        <input type={type||"text"} value={editing.data[key]||""} required={["email","date","field","value"].includes(key)} onChange={e=>change(key,e.target.value)}/>}
      </label>)}
      {editing.kind==="campaign"&&!user.public&&<button type="button" className="secondary" onClick={()=>change("body",(editing.data.body||"")+"\n\nNew content block")}>Add text block</button>}
      {editing.kind==="workflow"&&<><h3>Connected steps</h3>{(editing.data.nodes||[]).map((n:any,i:number)=><div className="node" key={i}>
        <select value={n.type} onChange={e=>change("nodes",editing.data.nodes.map((x:any,j:number)=>i===j?{...x,type:e.target.value}:x))}>
          {["trigger","condition","action","delay"].map(t=><option key={t}>{t}</option>)}</select>
        <input required placeholder="Step label" value={n.label} onChange={e=>change("nodes",editing.data.nodes.map((x:any,j:number)=>i===j?{...x,label:e.target.value}:x))}/>
        {n.type==="delay"&&<input type="number" min="0" placeholder="Minutes" value={n.minutes||0} onChange={e=>change("nodes",editing.data.nodes.map((x:any,j:number)=>i===j?{...x,minutes:Number(e.target.value)}:x))}/>}
        <button type="button" className="secondary" onClick={()=>change("nodes",editing.data.nodes.filter((_:any,j:number)=>i!==j))}>Remove</button>
      </div>)}<button type="button" className="secondary" onClick={()=>change("nodes",[...editing.data.nodes,{type:"condition",label:""}])}>Add step</button><p>Configuration only. No live dispatch.</p></>}
      </fieldset>
      {editing.kind==="campaign"&&<><button type="button" className="secondary" onClick={()=>setPreview(!preview)}>{preview?"Hide preview":"Preview email"}</button>
        {preview&&<article><h3>{editing.data.subject||"Email subject"}</h3><p style={{whiteSpace:"pre-wrap"}}>{editing.data.body||"No content yet."}</p></article>}</>}
      {error&&<p role="alert" className="error">{error}</p>}<div className="actions">{!user.public&&<button>Save record</button>}<button type="button" className="secondary" onClick={()=>{setEditing(null);setError("");}}>{user.public?"Close":"Cancel"}</button></div>
    </form></dialog>}
  </div>;
}
createRoot(document.getElementById("root")!).render(<App/>);
