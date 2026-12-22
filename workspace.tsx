import {LayoutDashboard,Users,Layers,Mail,Workflow,Kanban,CalendarDays,ChartNoAxesCombined,Building2,BookOpen,Shield,Settings,Bot,Send,ClipboardList,FileText} from "lucide-react";
import React, { useState, useEffect } from "react";
import { api } from "./ui";
const icons:Record<string,any>={Overview:LayoutDashboard,Audience:Users,Segments:Layers,Campaigns:Mail,Automation:Workflow,Pipeline:Kanban,Calendar:CalendarDays,Reports:ChartNoAxesCombined,Directory:BookOpen,Security:Shield,Team:Settings,"AI drafts":Bot,Channels:Send,"Follow-ups":ClipboardList,Forms:FileText,"Business accounts":Building2};
const groups:Record<string,string>={Overview:"WORKSPACE",Audience:"AUDIENCE",Campaigns:"MARKETING",Pipeline:"SALES","Business accounts":"BUSINESS",Reports:"INSIGHTS",Security:"ADMINISTRATION"};
export function Workspace({ role, scope, demonstration }: { role: string; scope: string; demonstration?:boolean }) {
  const admin = role === "admin",
    write = admin || role === "editor";
  const [page, go] = useState(
    role === "reviewer"
      ? "Campaigns"
      : scope === "reports"
        ? "Reports"
        : "Overview",
  );

  const [collapsed, collapse] = useState(false);
  const [drawer,setDrawer]=useState(false);
  const drawerButton=React.useRef<HTMLButtonElement>(null);
  const sidebar=React.useRef<HTMLElement>(null);
  useEffect(()=>{
    if(!drawer)return;
    const el=sidebar.current;
    el?.querySelector<HTMLButtonElement>(".drawer-close")?.focus();
    const key=(e:KeyboardEvent)=>{
      if(e.key==="Escape"){setDrawer(false);return}
      if(e.key==="Tab"&&el){
        const buttons=Array.from(el.querySelectorAll<HTMLButtonElement>("button:not([disabled])")).filter(b=>b.offsetParent!==null);
        if(e.shiftKey&&document.activeElement===buttons[0]){e.preventDefault();buttons.at(-1)?.focus()}
        else if(!e.shiftKey&&document.activeElement===buttons.at(-1)){e.preventDefault();buttons[0]?.focus()}
      }
    };
    document.addEventListener("keydown",key);
    const media=window.matchMedia("(max-width: 1024px)");
    const resize=()=>{if(!media.matches)setDrawer(false)};
    media.addEventListener("change",resize);
    return()=>{document.removeEventListener("keydown",key);media.removeEventListener("change",resize);drawerButton.current?.focus()};
  },[drawer]);
  const [rows, load] = useState<any[]>([]),
    [edit, select] = useState<any>(),
    [msg, note] = useState(""),
    [search, filter] = useState("");
  async function refresh() {
    if (scope !== "reports" && role !== "reviewer") load(await api("contacts"));
  }
  useEffect(() => {
    refresh().catch((e) => note(e.message));
  }, []);

  return (
    <>
      <div className={"app-shell" + (collapsed ? " compact" : "")}>
      {drawer&&<button className="drawer-backdrop" aria-label="Close navigation" onClick={()=>setDrawer(false)}/>}
      <aside ref={sidebar} className={"app-sidebar"+(drawer?" drawer-open":"")} role={drawer?"dialog":undefined} aria-modal={drawer||undefined} aria-label="Workspace navigation">
      <button className="drawer-close" onClick={()=>setDrawer(false)}>Close navigation</button>
      <button onClick={() => collapse(!collapsed)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>{collapsed ? "☰" : "☰ Workspace"}</button>
      <small>WORKSPACE</small>
      <nav className="tabs">
        {[
          "Overview", "Audience", "Segments", "Directory",
          "Campaigns", ...(admin || role==="reviewer"?["Channels","Assets"]:[]),
          ...(admin?["Automation","Visual canvas","Calendar","Forms","AI drafts"]:[]),
          "Pipeline", "Follow-ups", ...(admin?["Business accounts"]:[]),
          "Reports", "Security", ...(admin?["Team","Integrations"]:[]),
        ]
          .filter((x) =>
            role === "reviewer"
              ? ["Campaigns", "Channels", "Assets", "Security"].includes(x)
              : scope === "territory"
                ? ["Audience", "Security"].includes(x)
                : scope === "standard" ||
                  (scope === "reports"
                    ? ["Reports", "Overview", "Security"]
                    : ["Audience", "Directory", "Segments", "Security"]
                  ).includes(x),
          )
          .map((x) => (
            <React.Fragment key={x}>
            {groups[x]&&<small className="nav-group">{groups[x]}</small>}
            <button
              aria-label={x}
              aria-current={page === x ? "page" : undefined}
              onClick={() => {
                go(x);
                setDrawer(false);
                refresh().catch((e) => note(e.message));
              }}
            >
              {React.createElement(icons[x]||Layers,{size:18,"aria-hidden":true})}<span>{x}</span>
            </button></React.Fragment>
          ))}
      </nav></aside>
      <div className="app-content">
      <div className="app-top"><button ref={drawerButton} className="drawer-toggle" aria-label="Open navigation" aria-expanded={drawer} onClick={()=>setDrawer(true)}>☰</button><div>Biozenta / {page}</div><span>{demonstration?"Synthetic demo":"Marketing workspace"}</span></div>
      <React.Suspense fallback={<div role="status" className="loading-workspace">Loading workspace…</div>}>
      {page === "Business accounts" || page === "Calendar" ? (
        <Business calendar={page === "Calendar"} admin={admin}/>
      ) : page === "Assets" ? <Assets admin={admin}/> : page === "Integrations" ? <IntegrationSettings/> : page === "Visual canvas" ? <GraphEditor/> : page === "AI drafts" ? (
        <AssistantView />
      ) : page === "Channels" ? (
        <Channels admin={admin} rows={rows} />
      ) : page === "Pipeline" ? (
        <Board rows={rows} admin={admin} write={write} />
      ) : page === "Forms" ? (
        <Forms />
      ) : page === "Directory" ? (
        <Catalog rows={rows} write={write} admin={admin} />
      ) : page === "Reports" ? (
        <Reports admin={admin} />
      ) : page === "Automation" ? (
        <Flows />
      ) : page === "Follow-ups" ? (
        <Tasks write={write} />
      ) : page === "Security" ? (
        <Security />
      ) : page === "Overview" ? (
        <Overview admin={admin} navigate={go} />
      ) : page === "Segments" ? (
        <Segments rows={rows} write={write} />
      ) : page === "Team" ? (
        <Team />
      ) : page === "Campaigns" ? (
        <Studio
          reviewer={role === "reviewer"}
          rows={rows}
          admin={admin}
          write={write}
        />
      ) : (
        <main>
          <small>MARKETING / AUDIENCE</small>
          <h1>Contacts</h1>
          {write && scope !== "territory" && (
            <nav>
              <button onClick={() => select({})}>+ Add contact</button>
              <button onClick={() => select({ csv: true })}>Import CSV</button>
              <button onClick={() => select({ csv: true, excel: true })}>
                Import Excel
              </button>
              {admin && (
                <button
                  onClick={() => download().catch((e) => note(e.message))}
                >
                  Export Excel
                </button>
              )}
              {admin && (
                <button
                  onClick={async () => {
                    try {
                      const { csv } = await api("export", {});
                      const a = document.createElement("a");
                      a.href = URL.createObjectURL(
                        new Blob([csv], { type: "text/csv" }),
                      );
                      a.download = "contacts.csv";
                      a.click();
                      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
                    } catch (e: any) {
                      note(e.message);
                    }
                  }}
                >
                  Export CSV
                </button>
              )}
            </nav>
          )}
          <p role="status">{msg}</p>
          {edit && (
            <form
              key={edit.id || String(edit.csv) + String(edit.excel)}
              onSubmit={async (e) => {
                e.preventDefault();
                const data = Object.fromEntries(new FormData(e.currentTarget));
                try {
                  const result = await api(
                    edit.id ? "contact" : "contacts",
                    edit.csv
                      ? { csv: await fileRows(data.file as File) }
                      : { ...data, contact: edit.id, block: !!data.block },
                  );
                  note(
                    result
                      ? result.added +
                          " added" +
                          (result.errors.length
                            ? " · Invalid or duplicate records " +
                              result.errors.join(", ")
                            : "")
                      : "Saved",
                  );
                  select(null);
                  await refresh();
                } catch (e: any) {
                  note(e.message);
                }
              }}
            >
              {edit.csv ? (
                <label>
                  {edit.excel ? "First worksheet" : "CSV"} headers — email,
                  name, list, proof, blocked, lists, tags (up to 1,000 records).
                  Separate additional lists and tags with |. A blocked row also
                  suppresses an existing address.
                  <input
                    name="file"
                    type="file"
                    accept={edit.excel ? ".xlsx" : ".csv"}
                    required
                  />
                </label>
              ) : (
                <>
                  <label>
                    Email address
                    <input
                      name="email"
                      type="email"
                      defaultValue={edit.email}
                      disabled={!!edit.id}
                      required
                    />
                  </label>
                  <label>
                    Full name
                    <input name="name" defaultValue={edit.name} />
                  </label>
                  <label>
                    List
                    <input
                      name="list"
                      defaultValue={edit.bucket || "General"}
                      required
                    />
                  </label>
                  <label>
                    Additional lists (separate with |)
                    <input name="lists" defaultValue={edit.lists?.join("|")} />
                  </label>
                  <label>
                    Tags (separate with |)
                    <input name="tags" defaultValue={edit.tags?.join("|")} />
                  </label>
                  <label>
                    Marketing consent evidence (leave blank if unknown)
                    <input name="proof" defaultValue={edit.proof} />
                  </label>
                  {edit.id && !edit.blocked && (
                    <label>
                      <input type="checkbox" name="block" />
                      Permanently suppress email
                    </label>
                  )}
                </>
              )}
              <nav>
                <button>Save</button>
                <button type="button" onClick={() => select(null)}>
                  Cancel
                </button>
              </nav>
            </form>
          )}
          <article>
            {admin && rows.length > 1 && (
              <details>
                <summary>Merge contacts</summary>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const data = new FormData(e.currentTarget);
                    const source = Number(data.get("source")),
                      target = Number(data.get("target"));
                    if (
                      !confirm(
                        "Archive " +
                          rows.find((c) => c.id === source)?.email +
                          " into " +
                          rows.find((c) => c.id === target)?.email +
                          "? This cannot be undone.",
                      )
                    )
                      return;
                    try {
                      await api("merge", {
                        source,
                        target,
                        reason: data.get("reason"),
                      });
                      select(null);
                      await refresh();
                      note("Contacts merged");
                    } catch (e: any) {
                      note(e.message);
                    }
                  }}
                >
                  <p>
                    The retained address keeps its own consent. Suppression on
                    either record blocks the retained address. Lists, tags and
                    directory links are combined. Past activity remains on the
                    original records.
                  </p>
                  {["source", "target"].map((k) => (
                    <label key={k}>
                      {k === "source" ? "Archive address" : "Retain address"}
                      <select required name={k}>
                        <option value="">Choose address</option>
                        {rows.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.email}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                  <label>
                    Reason
                    <input required maxLength={300} name="reason" />
                  </label>
                  <button>Merge records</button>
                </form>
              </details>
            )}
            <h2>All contacts · {rows.length}</h2>
            <input
              placeholder="Search name, email or list"
              value={search}
              onChange={(e) => filter(e.target.value)}
            />
            {rows.length === 0 && (
              <p>
                Add a contact or import a CSV to start building your audience.
              </p>
            )}
            {rows
              .filter((c) =>
                [c.email, c.name, c.bucket, ...c.lists, ...c.tags]
                  .join(" ")
                  .toLowerCase()
                  .includes(search.toLowerCase()),
              )
              .map((c) => (
                <section key={c.id}>
                  <div>
                    <b>{c.name || c.email}</b>
                    <p>{c.email}</p>
                    <History id={c.id} />
                  </div>
                  <span>
                    {[c.bucket, ...c.lists].join(", ")}
                    <br />
                    {c.tags.map((v: string) => (
                      <small key={v}>#{v} </small>
                    ))}
                  </span>
                  <small>
                    {c.blocked
                      ? "Suppressed"
                      : c.proof
                        ? "Consent recorded"
                        : "No consent"}
                  </small>
                  {write && <button onClick={() => select(c)}>Edit</button>}
                </section>
              ))}
          </article>
        </main>
      )}
    </React.Suspense></div></div></>
  );
}

const Studio=React.lazy(()=>import("./studio").then(m=>({default:m.Studio})));
const Business=React.lazy(()=>import("./business-view").then(m=>({default:m.Business})));
const GraphEditor=React.lazy(()=>import("./graph-view").then(m=>({default:m.GraphEditor})));
const IntegrationSettings=React.lazy(()=>import("./integration-view").then(m=>({default:m.IntegrationSettings})));
const Assets=React.lazy(()=>import("./assets-view").then(m=>({default:m.Assets})));

import { Team, History } from "./team";

const Segments=React.lazy(()=>import("./segment-view").then(m=>({default:m.Segments})));

import { Overview } from "./overview";

const Security=React.lazy(()=>import("./security-view").then(m=>({default:m.Security})));

import { download, fileRows } from "./excel";

import { Flows, Tasks } from "./flows";

const Reports=React.lazy(()=>import("./reports").then(m=>({default:m.Reports})));

import { Catalog } from "./catalog-view";

const Forms=React.lazy(()=>import("./forms-view").then(m=>({default:m.Forms})));

const Board=React.lazy(()=>import("./board").then(m=>({default:m.Board})));

const Channels=React.lazy(()=>import("./channels-view").then(m=>({default:m.Channels})));

const AssistantView=React.lazy(()=>import("./assistant-view").then(m=>({default:m.AssistantView})));
