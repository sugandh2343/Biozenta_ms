import React,{useEffect,useState} from "react";
import {api} from "./ui";
export function Assets({admin}:{admin:boolean}){
  const [rows,set]=useState<any[]>([]),[error,warn]=useState("");
  const load=()=>api("assets").then(set).catch(e=>warn(e.message));
  useEffect(()=>{load()},[]);
  async function save(path:string,data:unknown,form:HTMLFormElement){
    try{await api(path,data);form.reset();warn("");await load()}catch(e:any){warn(e.message)}
  }
  return <main><small>MARKETING / MATERIALS</small><h1>Asset library</h1>
    <p>Register material links and request independent review.</p>
    {admin&&<details><summary>Register asset</summary><form onSubmit={e=>{e.preventDefault();save("assets",Object.fromEntries(new FormData(e.currentTarget)),e.currentTarget)}}>
      <label>Asset title<input name="title" required maxLength={150}/></label>
      <label>HTTPS link<input name="url" type="url" required/></label>
      <label>Category<select name="category">{["Brochure","Presentation","Image","Document"].map(x=><option key={x}>{x}</option>)}</select></label>
      <button>Submit asset</button>
    </form></details>}
    <strong>{error}</strong>
    {rows.map(x=><article key={x.id}><small>{x.category} · {x.status}</small><h2>{x.title}</h2>
      <a href={x.url} target="_blank" rel="noopener noreferrer">Open material</a>
      {x.comment&&<p>Review · {x.comment}</p>}
      {x.status==="pending"&&x.can_review&&<form onSubmit={e=>{e.preventDefault();save("asset-decision",{id:x.id,...Object.fromEntries(new FormData(e.currentTarget))},e.currentTarget)}}>
        <label>Decision<select name="status"><option value="approved">Approve</option><option value="changes">Request changes</option></select></label>
        <label>Review comment<textarea required name="comment" maxLength={1000}/></label>
        <button>Record review</button>
      </form>}
    </article>)}
    {!rows.length&&<article>No assets to display.</article>}
  </main>
}
