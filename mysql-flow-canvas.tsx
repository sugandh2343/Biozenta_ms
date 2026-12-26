import React, { useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { normalizeFlow, type FlowNode } from "./mysql-workflows";
const uid=()=>crypto.randomUUID();
export const starterFlow=():FlowNode[]=>[
  {id:"trigger",type:"trigger",label:"New contact",x:40,y:40,next:"action"},
  {id:"action",type:"action",label:"Create follow-up",x:320,y:40}
];
const branchFlow=():FlowNode[]=>[
  {id:"trigger",type:"trigger",label:"New contact",x:40,y:100,next:"condition"},
  {id:"condition",type:"condition",label:"Audience matches",x:290,y:100,next:"yes",otherwise:"no"},
  {id:"yes",type:"action",label:"Create follow-up",x:540,y:30},
  {id:"no",type:"action",label:"Record review task",x:540,y:180}
];
export function editorFlow(nodes:any):FlowNode[] {
  try{return normalizeFlow(nodes);}catch{return starterFlow();}
}
export function FlowCanvas({nodes,onChange,readOnly}:{nodes:FlowNode[];onChange:(n:FlowNode[])=>void;readOnly:boolean}) {
  const [selected,setSelected]=useState(nodes[0]?.id),[zoom,setZoom]=useState(1);
  const drag=useRef<{id:string;startX:number;startY:number;x:number;y:number}|null>(null);
  const current=nodes.find(n=>n.id===selected);
  const update=(id:string,patch:Partial<FlowNode>)=>onChange(nodes.map(n=>n.id===id?{...n,...patch}:n));
  const width=Math.max(760,...nodes.map(n=>n.x+200)),height=Math.max(300,...nodes.map(n=>n.y+90));
  const add=(type:FlowNode["type"])=>{
    const n:FlowNode={id:uid(),type,label:"",x:80+nodes.length%4*160,y:80+Math.floor(nodes.length/4)*90};
    onChange([...nodes,n]);setSelected(n.id);
  };
  const remove=()=>{
    if(!current||current.type==="trigger")return;
    onChange(nodes.filter(n=>n.id!==current.id).map(n=>({...n,next:n.next===current.id?undefined:n.next,otherwise:n.otherwise===current.id?undefined:n.otherwise})));
    setSelected(nodes[0].id);
  };
  return <section className="flow-editor">
    <h3>Workflow canvas</h3><p>Move nodes on the canvas or edit their position and connections below.</p>
    <div className="quick-links">
      <button type="button" className="secondary" onClick={()=>setZoom(z=>Math.max(.5,z-.25))} aria-label="Zoom out"><Minus size={16}/></button>
      <span>{Math.round(zoom*100)}%</span>
      <button type="button" className="secondary" onClick={()=>setZoom(z=>Math.min(1.5,z+.25))} aria-label="Zoom in"><Plus size={16}/></button>
    </div>
    <div className="flow-scroll"><div style={{width:width*zoom,height:height*zoom}}>
      <div className="flow-surface" style={{width,height,transform:"scale("+zoom+")"}}>
        <svg width={width} height={height} aria-hidden="true">
          {nodes.flatMap(n=>[["next",n.next],["otherwise",n.otherwise]].map(([edge,id])=>{
            const target=nodes.find(t=>t.id===id);if(!target)return null;
            return <path key={n.id+edge} d={`M ${n.x+170} ${n.y+32} C ${n.x+210} ${n.y+32}, ${target.x-40} ${target.y+32}, ${target.x} ${target.y+32}`}
              stroke={edge==="otherwise"?"#bd7337":"#16897d"} strokeWidth="2" fill="none"/>;
          }))}
        </svg>
        {nodes.map(n=><button type="button" key={n.id} className={"flow-node "+(selected===n.id?"selected":"")}
          style={{left:n.x,top:n.y}} onClick={()=>setSelected(n.id)}
          onPointerDown={e=>{setSelected(n.id);if(readOnly)return;drag.current={id:n.id,startX:e.clientX,startY:e.clientY,x:n.x,y:n.y};e.currentTarget.setPointerCapture(e.pointerId);}}
          onPointerMove={e=>{const d=drag.current;if(!d||d.id!==n.id)return;
            update(n.id,{x:Math.round(Math.max(0,Math.min(2000,d.x+(e.clientX-d.startX)/zoom))),y:Math.round(Math.max(0,Math.min(2000,d.y+(e.clientY-d.startY)/zoom)))});}}
          onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}>
          <small>{n.type}</small><b>{n.label||"Untitled node"}</b>
        </button>)}
      </div>
    </div></div>
    {!readOnly&&<div className="quick-links">
      <button type="button" className="secondary" onClick={()=>{const f=starterFlow();onChange(f);setSelected(f[0].id);}}>Use linear template</button>
      <button type="button" className="secondary" onClick={()=>{const f=branchFlow();onChange(f);setSelected(f[0].id);}}>Use branching template</button>
      {(["condition","action","delay"] as const).map(t=><button type="button" className="secondary" key={t} disabled={nodes.length>=30} onClick={()=>add(t)}>Add {t}</button>)}
    </div>}
    {current&&<fieldset className="record-fields" disabled={readOnly}>
      <label>Selected node<input value={current.label} required onChange={e=>update(current.id,{label:e.target.value})}/></label>
      <div className="flow-coordinates">{(["x","y"] as const).map(k=><label key={k}>{k.toUpperCase()} position<input type="number" min="0" max="2000" value={current[k]} onChange={e=>update(current.id,{[k]:Number(e.target.value)})}/></label>)}</div>
      {(["next",...(current.type==="condition"?["otherwise"]:[])] as ("next"|"otherwise")[]).map(k=><label key={k}>{k==="otherwise"?"Otherwise branch":"Next node"}
        <select value={current[k]||""} onChange={e=>update(current.id,{[k]:e.target.value||undefined})}>
          <option value="">End</option>{nodes.filter(n=>n.id!==current.id&&n.type!=="trigger").map(n=><option key={n.id} value={n.id}>{n.label||n.type}</option>)}
        </select></label>)}
      {current.type==="delay"&&<label>Delay in minutes<input type="number" min="0" max="525600" value={current.minutes||0} onChange={e=>update(current.id,{minutes:Number(e.target.value)})}/></label>}
      {current.type==="trigger"&&<>
        <p>Contact created</p>
        <label>Enroll contact list (optional)<input value={current.list||""} onChange={e=>update(current.id,{list:e.target.value})}/></label>
        <label>Enroll territory (optional)<input value={current.territory||""} onChange={e=>update(current.id,{territory:e.target.value})}/></label>
      </>}
      {current.type==="condition"&&<>
        <label>Contact field<select value={current.field||"list"} onChange={e=>update(current.id,{field:e.target.value as any})}>
          {["list","territory","consent","owner"].map(v=><option key={v}>{v}</option>)}</select></label>
        <label>Comparison<select value={current.operator||"is-set"} onChange={e=>update(current.id,{operator:e.target.value as any})}>
          {["is-set","equals","not-equals"].map(v=><option key={v}>{v}</option>)}</select></label>
        {current.operator&&current.operator!=="is-set"&&<label>Comparison value<input required value={current.value||""} onChange={e=>update(current.id,{value:e.target.value})}/></label>}
      </>}
      {current.type==="action"&&<>
        <label>Action<select value={current.action||"create-followup"} onChange={e=>update(current.id,{action:e.target.value as any})}>
          <option value="create-followup">Create follow-up</option><option value="set-owner">Assign salesperson</option>
          <option value="set-territory">Assign territory</option></select></label>
        <label>Action value<input required={!!current.action&&current.action!=="create-followup"} value={current.value||""} onChange={e=>update(current.id,{value:e.target.value})}/></label>
      </>}
      {current.type!=="trigger"&&<button type="button" className="secondary" onClick={remove}>Remove node</button>}
    </fieldset>}
  </section>;
}
