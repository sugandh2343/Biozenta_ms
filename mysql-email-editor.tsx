import React, { useState } from "react";
import { ArrowDown, ArrowUp, GripVertical, Plus, Trash2 } from "lucide-react";
import type { EmailBlock } from "./mysql-marketing";
const make=(type:EmailBlock["type"]):EmailBlock=>({id:crypto.randomUUID(),type,text:"",...(type==="button"?{url:"https://"}:{})});
export function legacyBlocks(body:string):EmailBlock[] {
  return body?[{id:"legacy",type:"text",text:body}]:[];
}
export function EmailEditor({blocks,onChange,readOnly=false}:{blocks:EmailBlock[];onChange:(blocks:EmailBlock[])=>void;readOnly?:boolean}) {
  const [drag,setDrag]=useState<number|null>(null);
  const move=(from:number,to:number)=>{
    if(from===to||to<0||to>=blocks.length)return;
    const next=[...blocks], [item]=next.splice(from,1);next.splice(to,0,item);onChange(next);
  };
  const change=(i:number,patch:Partial<EmailBlock>)=>onChange(blocks.map((b,j)=>i===j?{...b,...patch}:b));
  return <section className="email-editor" aria-label="Email content blocks">
    <h3>Content blocks</h3><p>Drag to reorder, or use the move buttons.</p>
    {blocks.map((b,i)=><div className="email-block" key={b.id} draggable={!readOnly}
      onDragStart={()=>setDrag(i)} onDragEnd={()=>setDrag(null)} onDragOver={e=>e.preventDefault()}
      onDrop={e=>{e.preventDefault();if(drag!==null&&!readOnly)move(drag,i);setDrag(null);}}>
      <div className="block-head"><span><GripVertical size={16}/> {b.type}</span>{!readOnly&&<div>
        <button type="button" className="secondary" aria-label="Move block up" disabled={i===0} onClick={()=>move(i,i-1)}><ArrowUp size={16}/></button>
        <button type="button" className="secondary" aria-label="Move block down" disabled={i===blocks.length-1} onClick={()=>move(i,i+1)}><ArrowDown size={16}/></button>
        <button type="button" className="secondary" aria-label="Remove block" onClick={()=>onChange(blocks.filter((_,j)=>i!==j))}><Trash2 size={16}/></button>
      </div>}</div>
      <label>Block content<textarea disabled={readOnly} rows={3} value={b.text} onChange={e=>change(i,{text:e.target.value})}/></label>
      {b.type==="button"&&<label>HTTPS link<input type="url" disabled={readOnly} required value={b.url||""} onChange={e=>change(i,{url:e.target.value})}/></label>}
    </div>)}
    {!readOnly&&<div className="quick-links">{(["heading","text","button"] as const).map(t=><button type="button" className="secondary" key={t} disabled={blocks.length>=40} onClick={()=>onChange([...blocks,make(t)])}><Plus size={16}/> {t}</button>)}</div>}
  </section>;
}
export function EmailPreview({blocks,subject,variantSubject=""}:{blocks:EmailBlock[];subject:string;variantSubject?:string}) {
  const [mobile,setMobile]=useState(false),[name,setName]=useState("Demo recipient"),[variant,setVariant]=useState("A");
  const render=(s:string)=>s.replaceAll("{{name}}",name);
  return <section className="email-preview">
    <div className="quick-links"><button type="button" className={mobile?"secondary":""} onClick={()=>setMobile(false)}>Desktop</button>
      <button type="button" className={mobile?"":"secondary"} onClick={()=>setMobile(true)}>Mobile</button></div>
    <label>Preview recipient name<input value={name} onChange={e=>setName(e.target.value)}/></label>
    {variantSubject&&<label>Subject variant<select value={variant} onChange={e=>setVariant(e.target.value)}><option>A</option><option>B</option></select></label>}
    <div className={"preview-paper "+(mobile?"preview-mobile":"")}><small>Subject</small><b>{render(variant==="B"?variantSubject:subject)||"Email subject"}</b>
      {blocks.map(b=>b.type==="heading"?<h2 key={b.id}>{render(b.text)}</h2>:
        b.type==="button"?<span className="preview-button" key={b.id}>{render(b.text)}</span>:
        <p key={b.id} style={{whiteSpace:"pre-wrap"}}>{render(b.text)}</p>)}
    </div>
  </section>;
}
