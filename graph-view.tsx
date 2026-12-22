import React,{useEffect,useState} from "react";
import {api} from "./ui";
import type {Node} from "./graph";
const initial=():Node[]=>[
  {id:"trigger",kind:"trigger",value:"New contact",minutes:0,x:30,y:60,next:"task"},
  {id:"task",kind:"task",value:"Review enquiry",minutes:0,x:270,y:60}
];
export function GraphEditor(){
  const [zoom,setZoom]=useState(1);
  const drag=React.useRef<{id:string;px:number;py:number;x:number;y:number}|null>(null);
  const [nodes,set]=useState<Node[]>(initial),[label,name]=useState(""),[editing,edit]=useState<any>(),[items,load]=useState<any>({items:[],runs:[]}),[error,warn]=useState("");
  const refresh=()=>api("workflows").then(load).catch(e=>warn(e.message));
  useEffect(()=>{refresh()},[]);
  const patch=(id:string,v:Partial<Node>)=>set(ns=>ns.map(n=>n.id===id?{...n,...v}:n));
  function add(kind:Node["kind"]){
    const id=crypto.randomUUID().replaceAll("-","");
    set(ns=>[...ns,{id,kind,value:kind==="delay"?"":"",minutes:0,x:30+(ns.length%4)*230,y:190+Math.floor(ns.length/4)*115}]);
  }
  async function publish(){
    try{
      await api("graph",{label,nodes,workflow:editing?.id,revision:editing?.revision,segment:editing?.segment});
      warn("Workflow published");edit(undefined);set(initial());name("");await refresh();
    }catch(e:any){warn(e.message+" · Check connections, required fields and cycles.")}
  }
  return <main><small>MARKETING / AUTOMATION</small><h1>Visual workflow canvas</h1>
    <p>Connect a new-contact trigger to actions, conditions and delays. Drag nodes to arrange the canvas.</p>
    <article>
      <label>Workflow name<input value={label} readOnly={!!editing} onChange={e=>name(e.target.value)} maxLength={150}/></label>
      <nav>{(["condition","tag","task","delay"] as const).map(k=><button key={k} disabled={nodes.length>=50} onClick={()=>add(k)}>Add {k}</button>)}</nav>
      <nav aria-label="Canvas zoom"><button onClick={()=>setZoom(z=>Math.max(.5,z-.25))}>Zoom out</button><span>{Math.round(zoom*100)}%</span><button onClick={()=>setZoom(z=>Math.min(1.5,z+.25))}>Zoom in</button><button onClick={()=>setZoom(1)}>Reset zoom</button></nav>
      <p>Scroll the canvas to pan. Use node settings to connect and edit nodes on any device.</p>
      <div className="graph-scroll"><div className="graph-board" onDragOver={e=>e.preventDefault()} onDrop={e=>{
        e.preventDefault();const id=e.dataTransfer.getData("application/x-node"),box=e.currentTarget.getBoundingClientRect();
        if(nodes.some(n=>n.id===id))patch(id,{x:Math.max(0,Math.min(3800,Math.round(e.clientX-box.left-80))),y:Math.max(0,Math.min(3900,Math.round(e.clientY-box.top-35)))});
      }} style={{zoom,width:Math.max(760,...nodes.map(n=>n.x+210)),height:Math.max(320,...nodes.map(n=>n.y+110))}}>
        <svg className="graph-lines">{nodes.flatMap(n=>[["next",n.next],["no",n.no]].map(([edge,id])=>{
          const dest=nodes.find(x=>x.id===id);return dest?<g key={n.id+edge}><line x1={n.x+170} y1={n.y+36} x2={dest.x} y2={dest.y+36} stroke={edge==="no"?"#b1694d":"#08796f"} strokeWidth="2"/><text x={(n.x+170+dest.x)/2} y={(n.y+dest.y)/2+30}>{n.kind==="condition"?(edge==="no"?"No":"Yes"):""}</text></g>:null
        }))}</svg>
        {nodes.map(n=><div key={n.id} className="graph-node" onPointerDown={e=>{
          drag.current={id:n.id,px:e.clientX,py:e.clientY,x:n.x,y:n.y};e.currentTarget.setPointerCapture(e.pointerId)
        }} onPointerMove={e=>{
          const d=drag.current;if(!d||d.id!==n.id)return;
          patch(n.id,{x:Math.max(0,Math.min(3800,Math.round(d.x+(e.clientX-d.px)/zoom))),y:Math.max(0,Math.min(3900,Math.round(d.y+(e.clientY-d.py)/zoom)))})
        }} onPointerUp={()=>{drag.current=null}} onPointerCancel={()=>{drag.current=null}} style={{left:n.x,top:n.y}}>
          <small>{n.kind}</small><b>{n.value|| (n.kind==="delay"?n.minutes+" min":n.kind)}</b>
        </div>)}
      </div></div>
      <h2>Node settings</h2>
      {nodes.map((n,i)=><fieldset key={n.id}><legend>{i+1} · {n.kind}</legend>
        {n.kind!=="trigger"&&<label>Node type<select value={n.kind} onChange={e=>patch(n.id,{kind:e.target.value as Node["kind"],no:undefined})}>
          {["condition","tag","task","delay"].map(k=><option key={k}>{k}</option>)}</select></label>}
        {["condition","tag","task"].includes(n.kind)&&<label>{n.kind==="task"?"Task title":"Tag"}<input value={n.value} maxLength={150} onChange={e=>patch(n.id,{value:e.target.value})}/></label>}
        {n.kind==="delay"&&<label>Delay in minutes<input type="number" min="0" max="525600" value={n.minutes} onChange={e=>patch(n.id,{minutes:Number(e.target.value)})}/></label>}
        {(["next",...(n.kind==="condition"?["no"]:[])] as ("next"|"no")[]).map(edge=><label key={edge}>{edge==="no"?"If no":n.kind==="condition"?"If yes":"Next node"}
          <select value={n[edge]??""} onChange={e=>patch(n.id,{[edge]:e.target.value||undefined})}>
            <option value="">End</option>{nodes.filter(x=>x.id!==n.id&&x.kind!=="trigger").map(x=><option key={x.id} value={x.id}>{x.kind} · {x.value||x.id.slice(0,6)}</option>)}
          </select></label>)}
        {n.kind!=="trigger"&&<button onClick={()=>set(ns=>ns.filter(x=>x.id!==n.id).map(x=>({...x,next:x.next===n.id?undefined:x.next,no:x.no===n.id?undefined:x.no})))}>Remove node</button>}
      </fieldset>)}
      <nav><button onClick={publish}>Validate and publish</button><button onClick={()=>{set(initial());name("");edit(undefined);warn("")}}>New workflow</button></nav>
      <p role="status">{error}</p>
    </article>
    <article><h2>Published workflows</h2>{items.items.filter((x:any)=>x.graph).map((x:any)=><p key={x.id}>{x.label} · v{x.revision} · {x.enabled?"Active":"Paused"}{" "}
      <button onClick={()=>{set(x.graph);name(x.label);edit(x);warn("");window.scrollTo(0,0)}}>Edit graph</button>{" "}
      <button onClick={async()=>{try{await api("workflows",{workflow:x.id,enabled:!x.enabled});refresh()}catch(e:any){warn(e.message)}}}>{x.enabled?"Pause":"Resume"}</button></p>)}
    <h3>Execution history</h3>{items.runs.filter((x:any)=>items.items.some((w:any)=>w.graph&&w.label===x.label)).map((x:any)=><p key={x.id}>{x.label} · {x.email} · {x.state} · {x.trace.join(" → ")}</p>)}</article>
  </main>
}
