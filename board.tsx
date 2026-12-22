import React, { useState, useEffect } from "react";
import { api } from "./ui";
export function Board({
  rows,
  admin,
  write,
}: {
  rows: any[];
  admin: boolean;
  write: boolean;
}) {
  const [view,setView]=useState<"board"|"list">("board");
  const [data, set] = useState<any>({
      pipelines: [],
      records: [],
      history: [],
    }),
    [selected, pick] = useState(0),
    [error, warn] = useState("");
  const refresh = () =>
    api("deals")
      .then(set)
      .catch((e) => warn(e.message));
  useEffect(() => {
    refresh();
  }, []);
  const pipe =
    data.pipelines.find((x: any) => x.id === selected) || data.pipelines[0];
  async function save(path: string, value: any, f: HTMLFormElement) {
    try {
      await api(path, value);
      warn("");
      f.reset();
      await refresh();
    } catch (e: any) {
      warn(e.message);
    }
  }
  return (
    <main>
      <small>CRM / OPPORTUNITIES</small>
      <h1>Sales pipeline</h1>
      <strong>{error}</strong>
      {admin && (
        <details>
          <summary>New pipeline</summary>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = e.currentTarget,
                v = Object.fromEntries(new FormData(f));
              save(
                "pipelines",
                {
                  ...v,
                  stages: String(v.stages)
                    .split(",")
                    .map((x) => x.trim()),
                },
                f,
              );
            }}
          >
            <label>
              Pipeline name
              <input name="label" required />
            </label>
            <label>
              Currency code
              <input
                name="currency"
                required
                pattern="[A-Z]{3}"
                placeholder="INR"
              />
            </label>
            <label>
              Open stages, comma separated (Won and Lost added automatically)
              <input required name="stages" />
            </label>
            <button>Create pipeline</button>
          </form>
        </details>
      )}
      {!pipe ? (
        <article>No pipelines configured.</article>
      ) : (
        <>
          <label>
            Pipeline
            <select
              value={pipe.id}
              onChange={(e) => pick(Number(e.target.value))}
            >
              {data.pipelines.map((x: any) => (
                <option key={x.id} value={x.id}>
                  {x.label}
                </option>
              ))}
            </select>
          </label>
          {write && (
            <details>
              <summary>New opportunity</summary>
              <form
                key={pipe.id}
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = e.currentTarget,
                    v = Object.fromEntries(new FormData(f));
                  save(
                    "deals",
                    { ...v, pipeline: pipe.id, contact: Number(v.contact) },
                    f,
                  );
                }}
              >
                <label>
                  Deal title
                  <input name="title" required />
                </label>
                <label>
                  Contact
                  <select name="contact" required>
                    <option value="">Select contact</option>
                    {rows.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.email}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Value in {pipe.currency}
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    name="amount"
                    required
                  />
                </label>
                <button>Create deal</button>
              </form>
            </details>
          )}
          <nav aria-label="Pipeline view"><button aria-pressed={view==="board"} onClick={()=>setView("board")}>Board view</button><button aria-pressed={view==="list"} onClick={()=>setView("list")}>List view</button></nav>
          <div className={"pipeline"+(view==="list"?" pipeline-list":"")}>
            {pipe.stages.map((s: string) => {
              const cards = data.records.filter(
                (x: any) => x.pipeline === pipe.id && x.stage === s,
              );
              return (
                  <div key={s} className="pipeline-column" onDragOver={e=>e.preventDefault()} onDrop={async e=>{
                    e.preventDefault();
                    const id=Number(e.dataTransfer.getData("text/plain"));
                    const record=data.records.find((x:any)=>x.id===id&&x.pipeline===pipe.id);
                    if(!record||!write||record.stage===s||(!admin&&record.owner!==data.user))return;
                    const note=s==="Lost"?window.prompt("Reason for loss")||"":"";
                    if(s==="Lost"&&!note.trim())return;
                    try{await api("deals",{id,revision:record.revision,pipeline:pipe.id,stage:s,note});refresh()}catch(e:any){warn(e.message)}
                  }}>
                  <h2>
                    {s} · {cards.length}
                  </h2>
                  <small>
                    {pipe.currency}{" "}
                    {cards
                      .reduce((v: number, x: any) => v + Number(x.amount), 0)
                      .toFixed(2)}
                  </small>
                  {cards.map((x: any) => (
                    <article key={x.id} draggable={write&&(admin||data.user===x.owner)}
                      onDragStart={e=>e.dataTransfer.setData("text/plain",String(x.id))}>
                      <h3>{x.title}</h3>
                      <p>
                        {x.email}
                        {x.blocked ? " · Suppressed" : ""}
                      </p>
                      <b>
                        {pipe.currency} {x.amount}
                      </b>
                      <p>Owner · {x.assigned}</p>
                      {write && (admin || data.user === x.owner) && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const f = e.currentTarget;
                            save(
                              "deals",
                              {
                                ...Object.fromEntries(new FormData(f)),
                                pipeline: pipe.id,
                                id: x.id,
                                revision: x.revision,
                              },
                              f,
                            );
                          }}
                        >
                          <label>
                            Move to
                            <select name="stage" defaultValue={s}>
                              {pipe.stages.map((k: string) => (
                                <option key={k}>{k}</option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Note (required for Lost)
                            <input name="note" />
                          </label>
                          <button>Update deal</button>
                        </form>
                      )}
                      <details>
                        <summary>Recent history</summary>
                        {data.history
                          .filter((v: any) => v.deal === x.id)
                          .map((v: any) => (
                            <p key={v.id}>
                              {v.stage} · {v.note} · {v.email} ·{" "}
                              {new Date(v.created).toLocaleString()}
                            </p>
                          ))}
                      </details>
                    </article>
                  ))}
                </div>
              );
            })}
          </div>
        </>
      )}
    </main>
  );
}
