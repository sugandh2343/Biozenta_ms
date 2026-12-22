import React, { useEffect, useState } from "react";
import { api } from "./ui";
export function Overview({ admin, navigate }: { admin: boolean; navigate?: (page:string)=>void }) {
  const [range,setRange]=useState("all");
  const [data, set] = useState<any>(),
    [error, warn] = useState(""),
    [edit, open] = useState(false);
  const reload = () =>
    api("overview")
      .then(set)
      .catch((e) => warn(e.message));
  useEffect(() => {
    reload();
  }, []);
  return (
    <main>
      <small>WORKSPACE OVERVIEW</small>
      <strong>{error}</strong>
      {data && (
        <>
          <h1>{data.org.name}</h1>
          <p className="dashboard-intro">Your marketing workspace at a glance</p>
          <nav className="dashboard-actions">
            <button onClick={reload}>Refresh</button>
            {admin&&navigate&&<><button onClick={()=>navigate("Audience")}>Manage contacts</button><button onClick={()=>navigate("Campaigns")}>Campaign studio</button></>}
            {admin && (
              <details><summary>Workspace settings</summary><button onClick={() => open(!edit)}>{edit ? "Cancel" : "Rename organization"}</button></details>
            )}
          </nav>
          {edit && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api(
                    "organization",
                    Object.fromEntries(new FormData(e.currentTarget)),
                  );
                  open(false);
                  warn("");
                  reload();
                } catch (e: any) {
                  warn(e.message);
                }
              }}
            >
              <label>
                Organization name
                <input
                  required
                  name="name"
                  maxLength={120}
                  defaultValue={data.org.name}
                />
              </label>
              <button>Save name</button>
            </form>
          )}
          <div className="metrics">
            {[
              ["Contacts", "total"],
              ["Eligible for email", "eligible"],
              ["Suppressed", "suppressed"],
            ].map(([label, key]) => (
              <article key={key}>
                <small>{label}</small>
                <h1>{data.audience[key]}</h1>
              </article>
            ))}
          </div>
          <article className="audience-chart">
            <small>AUDIENCE HEALTH</small>
            <h2>Contact eligibility</h2>
            <p>Current workspace contact records</p>
            {[
              ["Eligible for email", data.audience.eligible],
              ["Suppressed", data.audience.suppressed],
              ["Other contacts", data.audience.total - data.audience.eligible - data.audience.suppressed],
            ].map(([label, count], i) => (
              <div className="chart-row" key={label}>
                <span>{label}</span>
                <div className="chart-track"><div style={{width: (data.audience.total ? Number(count) / data.audience.total * 100 : 0) + "%", background: ["#08766e","#b05a43","#467da6"][i]}} /></div>
                <b>{count}</b>
              </div>
            ))}
          </article>
          {admin&&<article className="activity-table">
            <div className="activity-heading"><div><small>WORKSPACE ACTIVITY</small><h2>Recent activity</h2></div>
              <label>Time range<select value={range} onChange={e=>setRange(e.target.value)}><option value="all">All recent</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option></select></label>
            </div>
            <table><thead><tr><th>Activity</th><th>Recorded</th></tr></thead><tbody>
              {(data.activity??[]).filter((x:any)=>range==="all"||Date.now()-Date.parse(x.created)<=Number(range)*86400000).slice(0,12).map((x:any)=><tr key={x.id}><td>{x.action}</td><td>{new Date(x.created).toLocaleString()}</td></tr>)}
            </tbody></table>
            {!(data.activity??[]).length&&<p>No activity recorded.</p>}
          </article>}
          <article>
            <h2>Delivery processing</h2>
            {!data.outcomes.length && <p>No submissions recorded.</p>}
            {data.outcomes.map((x: any) => (
              <p key={x.status}>
                {x.status} · {x.total}
              </p>
            ))}
            <small>SMTP acceptance does not confirm inbox delivery.</small>
          </article>
          <article>
            <h2>Provider feedback</h2>
            {!data.feedbackRows.length && <p>No confirmed provider events.</p>}
            {data.feedbackRows.map((x: any) => (
              <p key={x.draft + x.kind}>
                #{x.draft} {x.subject} · {x.kind} · {x.total}
              </p>
            ))}
            <small>
              Unique messages by event. Privacy tools and scanners may trigger
              opens or clicks.
            </small>
          </article>
          <article>
            <h2>Pipeline value</h2>
            {!data.sales.length && <p>No recorded opportunities.</p>}
            {data.sales.map((x: any, i: number) => (
              <p key={i}>
                {x.label} · {x.stage} · {x.deals} deals · {x.currency}{" "}
                {x.amount}
              </p>
            ))}
            <small>Recorded deal amounts, without campaign attribution.</small>
          </article>
          <article>
            <h2>Channel requests</h2>
            {!data.response.length && <p>No requests recorded.</p>}
            {data.response.map((x: any) => (
              <p key={x.channel + x.status}>
                {x.channel} · {x.status} · {x.total}
              </p>
            ))}
          </article>
          <article>
            <h2>Recent campaigns</h2>
            {!data.latest.length && <p>No drafts yet.</p>}
            {data.latest.map((x: any) => (
              <p key={x.id}>
                {x.subject} ·{" "}
                {x.paused ? "Paused" : x.approved_at ? "Approved" : "Draft"}
              </p>
            ))}
          </article>
        </>
      )}
    </main>
  );
}
