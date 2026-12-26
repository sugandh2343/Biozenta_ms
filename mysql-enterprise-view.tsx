import React,{useEffect,useState} from "react";
async function call(path:string,data?:any) {
  const r=await fetch("/api/demo/enterprise"+path,data===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
  if(!r.ok)throw Error("Request failed ("+r.status+").");
  return r.status===204?null:r.json();
}
export function EnterpriseView({items,reviewer}:{items:any[];reviewer:boolean}) {
  const [state,setState]=useState<any>(null),[error,setError]=useState(""),[notice,setNotice]=useState(""),[key,setKey]=useState(""),
    [selected,setSelected]=useState(""),[insight,setInsight]=useState("");
  const refresh=()=>call("").then(setState).catch(e=>setError(e.message));
  useEffect(()=>{void refresh();},[]);
  const action=async(path:string,data:any)=>{try{const r=await call(path,data);setError("");setNotice("Saved.");await refresh();return r;}catch(e:any){setError(e.message);return null;}};
  const form=(path:string,children:React.ReactNode,label:string,extra?:any)=><form className="record-fields" onSubmit={async e=>{
    e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));
    const r=await action(path,{...data,...extra});
    if(path==="/key"&&r?.key)setKey(r.key);
  }}>{children}<button>{label}</button></form>;
  if(!state)return <p role="status">{error||"Loading enterprise settings…"}</p>;
  const chosen=state.forms.find((f:any)=>f.id===selected),draft=chosen?.draft||{};
  return <div className="demo-dashboard">
    {error&&<p role="alert" className="error">{error}</p>}{notice&&<p role="status" className="notice">{notice}</p>}
    {key&&<article><h2>Copy this API key now</h2><p>This value is shown once.</p><code style={{overflowWrap:"anywhere"}}>{key}</code>
      <button className="secondary" onClick={()=>setKey("")}>Dismiss</button></article>}
    <div className="dash-grid">
      <article><h2>Marketing assets</h2><p>Files up to 700 KB. Approved assets remain private.</p>
        {!reviewer&&<form className="record-fields" onSubmit={async e=>{
          e.preventDefault();const f=new FormData(e.currentTarget),file=f.get("file") as File;
          if(!file||file.size>700000){setError("Choose a file up to 700 KB.");return;}
          const reader=new FileReader();reader.onload=()=>{const content=String(reader.result).split(",")[1];
            void action("/asset",{name:f.get("name"),mime:file.type,content});};reader.readAsDataURL(file);
        }}><label>Asset name<input name="name" required/></label><label>File<input type="file" name="file" accept="image/png,image/jpeg,application/pdf" required/></label><button>Submit asset</button></form>}
        {state.assets.map((a:any)=><div className="dash-line" key={a.id}><span>{a.name}<small>{a.status}</small></span>
          <a href={"/api/demo/enterprise/assets/"+a.id}>Download</a>
          {reviewer&&a.status==="Pending"&&<div className="quick-links">{[true,false].map(v=><button key={String(v)} className="secondary" onClick={()=>action("/asset-review",{id:a.id,approve:v})}>{v?"Approve":"Reject"}</button>)}</div>}</div>)}
      </article>
      <article><h2>Forms and landing pages</h2><p>Draft changes remain private until published.</p>
        {!reviewer&&<><label>Edit existing<select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">New form</option>
          {state.forms.map((f:any)=><option key={f.id} value={f.id}>{f.slug}</option>)}</select></label>
          <div key={selected}>{form("/form",<><label>Slug<input name="slug" defaultValue={chosen?.slug||""} readOnly={!!chosen} required/></label>
            <label>Title<input name="title" defaultValue={draft.title||""} required/></label>
            <label>Description<textarea name="description" defaultValue={draft.description||""}/></label>
            <label>Contact list<input name="list" defaultValue={draft.list||""} required/></label>
            <label>Attribution campaign<select name="campaignId" defaultValue={draft.campaignId||""}><option value="">None</option>
              {items.filter(x=>x.kind==="campaign").map(x=><option key={x.id} value={x.id}>{x.data.name}</option>)}</select></label></>,"Save draft",{id:selected||undefined})}</div>
          {selected&&<button className="secondary" onClick={()=>action("/publish",{id:selected})}>Publish saved draft</button>}</>}
        {state.forms.map((f:any)=><div className="dash-line" key={f.id}><span>{f.slug}<small>{f.published?"Published":"Draft"}</small></span>
          {f.published&&<a href={"/forms/"+f.slug} target="_blank" rel="noreferrer">Open</a>}</div>)}
        {state.attribution.map((a:any)=><div className="dash-line" key={a.slug}><span>{a.slug}</span><b>{a.submissions} submissions</b></div>)}
      </article>
      <article><h2>Product relationships</h2>
        {!reviewer&&form("/link",<><label>Product<select name="product" required><option value="">Select</option>{items.filter(x=>x.kind==="product").map(x=><option key={x.id} value={x.id}>{x.data.name}</option>)}</select></label>
          <label>Business account<select name="business" required><option value="">Select</option>{items.filter(x=>x.kind==="business").map(x=><option key={x.id} value={x.id}>{x.data.name}</option>)}</select></label></>,"Link records")}
        {state.links.map((l:any)=><div className="dash-line" key={l.productId+":"+l.businessId}><span>{items.find(x=>x.id===Number(l.productId))?.data.name||"Product"} · {items.find(x=>x.id===Number(l.businessId))?.data.name||"Account"}</span></div>)}
      </article>
      <article><h2>Organization and subscription</h2><p>Administrative record only. No billing is processed.</p>
        {!reviewer&&form("/organization",<><label>Organization<input name="organization" defaultValue={state.org?.organization||""} required/></label>
          <label>Plan reference<input name="plan" defaultValue={state.org?.plan||""} required/></label>
          <label>Status<select name="status" defaultValue={state.org?.subscriptionStatus||"Trial"}>{["Trial","Active","Suspended","Cancelled"].map(s=><option key={s}>{s}</option>)}</select></label></>,"Save settings")}
      </article>
      <article><h2>Reporting API keys</h2><p>Keys grant read-only aggregate counts.</p>
        {!reviewer&&form("/key",<label>Key label<input name="label" required/></label>,"Create key")}
        {state.keys.map((k:any)=><div className="dash-line" key={k.id}><span>{k.label} · {k.revoked?"Revoked":"Active"}</span>
          {!reviewer&&!k.revoked&&<button className="secondary" onClick={()=>action("/revoke",{id:k.id})}>Revoke</button>}</div>)}
      </article>
      <article><h2>Marketing assistant</h2><p>Controlled test adapter uses aggregate records only.</p>
        {!reviewer&&<button onClick={async()=>{try{const r=await call("/insight",{});setInsight(r.text);setError("");}catch(e:any){setError(e.message);}}}>Generate test summary</button>}
        {insight&&<p>{insight}</p>}
      </article>
    </div>
  </div>;
}
