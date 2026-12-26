import React,{useEffect,useState} from "react";
async function request(path:string,data?:any) {
  const r=await fetch("/api/demo/communications"+path,data===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
  if(!r.ok)throw Error("Request failed ("+r.status+"). Check permissions and configuration.");
  return r.status===204?null:r.json();
}
export function CommunicationsView({items,reviewer}:{items:any[];reviewer:boolean}) {
  const [state,setState]=useState<any>(null),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const refresh=()=>request("").then(setState).catch(e=>setError(e.message));
  useEffect(()=>{void refresh();},[]);
  const action=async(path:string,data:any)=>{try{await request(path,data);setError("");setNotice("Saved.");await refresh();}catch(e:any){setError(e.message);}};
  const form=(path:string,children:React.ReactNode,label:string)=><form className="record-fields" onSubmit={e=>{
    e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));void action(path,data);
  }}>{children}<button>{label}</button></form>;
  if(!state)return <p role="status">{error||"Loading communications…"}</p>;
  return <div className="demo-dashboard">
    <p className="dash-note">Controlled adapters · {state.mode==="test"?"Test mode":"Dispatch disabled"} · No external delivery</p>
    {error&&<p role="alert" className="error">{error}</p>}{notice&&<p role="status" className="notice">{notice}</p>}
    {!reviewer&&<div className="dash-grid">
      <article><h2>Sender identity</h2><p>Register an identity already verified in the server configuration.</p>
        {form("/sender",<><label>Channel<select name="channel"><option>email</option><option>sms</option><option>whatsapp</option></select></label>
          <label>Sender<input name="sender" required/></label></>,"Register sender")}
        {state.senders.map((s:any)=><div className="dash-line" key={s.channel+s.sender}>{s.channel} · {s.sender}</div>)}
      </article>
      <article><h2>Channel consent</h2><p>Record the consent evidence for a contact and channel.</p>
        {form("/destination",<><label>Contact<select name="contact" required><option value="">Select contact</option>
          {items.filter(x=>x.kind==="contact").map(x=><option key={x.id} value={x.id}>{x.data.name}</option>)}</select></label>
          <label>Channel<select name="channel"><option>sms</option><option>whatsapp</option></select></label>
          <label>International phone<input name="address" placeholder="+country code" required/></label>
          <label>Consent evidence<input name="proof" required maxLength={500}/></label></>,"Register consent")}
        {state.destinations.map((d:any)=><div className="dash-line" key={d.contactId+d.channel}>
          <span>{d.channel} · {d.address} · {d.active?"Active":"Revoked"}</span>{!!d.active&&<button className="secondary" onClick={()=>action("/revoke",{contact:d.contactId,channel:d.channel})}>Revoke</button>}</div>)}
        {form("/block",<><label>Channel<select name="channel"><option>sms</option><option>whatsapp</option></select></label>
          <label>Suppressed phone<input name="address" required/></label></>,"Suppress destination")}
        {state.blocks.map((b:any)=><div className="dash-line" key={b.channel+b.address}>{b.channel} · {b.address} · {b.reason}</div>)}
      </article>
      <article><h2>Transactional request</h2><p>Requests require independent review before test processing.</p>
        {form("/prepare",<><input type="hidden" name="kind" value="transactional"/>
          <label>Contact<select name="contact" required><option value="">Select contact</option>{items.filter(x=>x.kind==="contact").map(x=><option key={x.id} value={x.id}>{x.data.name}</option>)}</select></label>
          <label>Channel<select name="channel"><option>email</option><option>sms</option><option>whatsapp</option></select></label>
          <label>Sender<input name="sender" required/></label><label>Subject<input name="subject"/></label>
          <label>Approved template name<input name="template"/></label><label>Message<textarea name="body" required/></label></>,"Submit request")}
      </article>
      <article><h2>Campaign test queue</h2><p>Only independently approved campaign versions can be queued.</p>
        {form("/queue-campaign",<><label>Campaign<select name="id" required><option value="">Select campaign</option>
          {items.filter(x=>x.kind==="campaign"&&["Approved","Scheduled"].includes(x.data.status)).map(x=><option key={x.id} value={x.id}>{x.data.name}</option>)}</select></label>
          <label>Email sender<input name="sender" required/></label></>,"Queue test messages")}
      </article>
    </div>}
    <article><h2>Message queue</h2>{state.messages.length?state.messages.map((m:any)=><div className="dash-line" key={m.id}>
      <span>{m.channel} · {m.kind}<small>{m.id} · {m.mode} · attempts {m.attempts}</small></span>
      <b>{m.status}</b>{reviewer&&m.status==="pending"&&<div className="quick-links">
        <button onClick={()=>action("/decision",{id:m.id,approve:true})}>Approve</button>
        <button className="secondary" onClick={()=>action("/decision",{id:m.id,approve:false})}>Reject</button></div>}
    </div>):<p>No messages queued.</p>}</article>
    <article><h2>Delivery events</h2><p>Test events are labeled separately from live delivery.</p>
      {state.events.map((e:any)=><div className="dash-line" key={e.eventId}><span>{e.kind} · {e.mode}</span><small>{e.messageId}</small></div>)}
    </article>
  </div>;
}
export function AuditView() {
  const [rows,setRows]=useState<any[]>([]),[error,setError]=useState("");
  useEffect(()=>{fetch("/api/demo/audit").then(r=>{if(!r.ok)throw Error("Unable to load audit.");return r.json();}).then(setRows).catch(e=>setError(e.message));},[]);
  return <article><h2>Workspace audit log</h2>{error&&<p role="alert">{error}</p>}
    {rows.map(r=><div className="dash-line" key={r.id}><span>{r.action}</span><small>{r.createdAt}</small></div>)}</article>;
}
