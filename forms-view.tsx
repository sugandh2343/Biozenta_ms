import {Design} from "./designer"
import React, { useState, useEffect } from "react";
import { api } from "./ui";
export function Forms() {
const [page,design]=useState<any>({body:""}),[questions,ask]=useState<{label:string,required:boolean}[]>([])
  const [pending, update] = useState<any[]>([]);
  const [rows, set] = useState<any[]>([]),
    [error, warn] = useState("");
  const load = () =>
    Promise.all([api("forms"), api("confirmations")])
      .then(([forms, items]) => {
        set(forms);
        update(items);
      })
      .catch((e) => warn(e.message));
  useEffect(() => {
    load();
  }, []);
  async function save(data: any) {
    try {
      await api(data.retry ? "confirmations" : "forms", data);
      warn(data.retry ? "Confirmation submitted" : "");
      await load();
      return true;
    } catch (e: any) {
      warn(e.message);
      return false;
    }
  }
  return (
    <main>
      <small>LEAD GENERATION</small>
      <h1>Enquiry forms</h1>
      <p>
        Local forms collect one enquiry per address. New contacts remain
        ineligible for campaigns until consent is verified. Existing preferences
        stay unchanged.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = e.currentTarget;
          if(await save({...Object.fromEntries(new FormData(f)),blocks:page.blocks,questions})){f.reset();ask([]);design({body:""})}
        }}
      >
        <label>
          Form title
          <input name="title" required maxLength={120} />
        </label>
        <label>
          Introduction
          <textarea name="description" required maxLength={500} />
        </label>
        <label>
          List for new contacts
          <input name="bucket" required maxLength={100} />
        </label>
        <label>
          Optional marketing checkbox wording
          <input name="notice" required maxLength={500} />
        </label>
        <h2>Landing page content</h2><Design landing draft={page} edit={design}/>
<h2>Additional questions</h2>
<p>Use up to eight short text questions. Avoid collecting sensitive information.</p>
{questions.map((q,i)=><fieldset key={i}><label>Question {i+1}<input required maxLength={100} value={q.label} onChange={e=>ask(questions.map((x,j)=>j===i?{...x,label:e.target.value}:x))}/></label><label><input type="checkbox" checked={q.required} onChange={e=>ask(questions.map((x,j)=>j===i?{...x,required:e.target.checked}:x))}/>Answer required</label><button type="button" onClick={()=>ask(questions.filter((_,j)=>j!==i))}>Remove question</button></fieldset>)}
{questions.length<8&&<button type="button" onClick={()=>ask([...questions,{label:"",required:false}])}>Add question</button>}
<button>Create form</button>
      </form>
      <strong>{error}</strong>
      <button onClick={load}>Refresh submissions</button>
      {rows.map((x) => (
        <article key={x.id}>
          <h2>{x.title}</h2>{x.submissions>0&&<Responses form={x}/>}
          <p>
            {x.submissions} unique enquiries · {x.optins} requested marketing
          </p>
          {pending
            .filter((i) => i.form === x.id)
            .map((i) => (
              <p key={i.id}>
                {i.email}{" "}
                <button onClick={() => save({ retry: true, id: i.id })}>
                  Resend confirmation
                </button>
              </p>
            ))}
          <nav>
            {x.active && (
              <a href={"/forms/" + x.id} target="_blank" rel="noopener">
                Open form
              </a>
            )}
            <button onClick={() => save({ id: x.id, active: !x.active })}>
              {x.active ? "Pause form" : "Enable form"}
            </button>
          </nav>
        </article>
      ))}
    </main>
  );
}

function Responses({form}:{form:any}){
const [data,set]=useState<any>(),[error,warn]=useState("")
async function load(before?:number){
try{const batch=await api("forms/"+form.id+"/responses"+(before?"?before="+before:""));set({...batch,rows:before?[...data.rows,...batch.rows]:batch.rows});warn("")}catch(e:any){warn(e.message)}
}
return <details onToggle={e=>{if(e.currentTarget.open)load()}}><summary>View responses</summary><strong>{error}</strong>{data?.rows.map((item:any)=><section key={item.id}><h3>{item.email}</h3><small>{new Date(item.submitted).toLocaleString()}</small>{item.answers.map((answer:string,i:number)=><p key={i}><b>{form.questions[i].label}</b> · {answer||"No answer"}</p>)}</section>)}{data?.more&&<button onClick={()=>load(data.rows.at(-1).id)}>Older responses</button>}</details>
}
