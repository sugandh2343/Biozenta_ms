import React, { useState, useEffect } from "react";
import { api } from "./ui";
import { UserPlus, Clock, Tags, ClipboardList, ArrowRight } from "lucide-react";
export function Flows() {
  const [editing, edit] = useState<any>();
  function openVersion(x?: any, base?: any) {
    edit(base ? { ...base, id: x.id, current: x.revision } : undefined);
    update(base?.steps ?? []);
    choose(base?.action ?? "tag");
    warn("");
    window.scrollTo(0, 0);
  }
  const [steps, update] = useState<any[]>([]);
  function patch(i: number, values: any) {
    update(steps.map((v, j) => (i === j ? { ...v, ...values } : v)));
  }
  const [data, set] = useState<any>({ items: [], runs: [] }),
    [segments, options] = useState<any[]>([]),
    [action, choose] = useState("tag"),
    [error, warn] = useState("");
  const load = () =>
    api("workflows")
      .then(set)
      .catch((e) => warn(e.message));
  useEffect(() => {
    load();
    api("segments")
      .then(options)
      .catch((e) => warn(e.message));
  }, []);
  return (
    <main>
      <small>MARKETING / AUTOMATION</small>
      <h1>Contact workflows</h1>
      <p>
        Only newly created contacts enter active workflows. At execution,
        suppressed contacts and those no longer matching the segment are
        excluded.
      </p>
      {editing && (
        <p>
          Editing version {editing.revision}. Publishing affects new enrollments
          only. Pause and resume apply to all versions.
        </p>
      )}
      <form
        key={
          editing
            ? editing.id + "-" + editing.revision + "-" + editing.current
            : "new"
        }
        onSubmit={async (e) => {
          e.preventDefault();
          const f = e.currentTarget,
            v = Object.fromEntries(new FormData(f));
          try {
            await api("workflows", {
              ...v,
              revise: editing?.id,
              revision: editing?.current,
              steps,
              segment: Number(v.segment) || null,
              delay: Number(v.delay),
            });
            edit(undefined);
            f.reset();
            update([]);
            choose("tag");
            warn("");
            load();
          } catch (e: any) {
            warn(e.message);
          }
        }}
      >
        <label>
          Workflow name
          <input
            name="label"
            defaultValue={editing?.label}
            readOnly={!!editing}
            required
            maxLength={150}
          />
        </label>
        <div className="flow">
          <fieldset>
            <UserPlus />
            <label>
              New contact
              <select name="segment" defaultValue={editing?.segment ?? ""}>
                <option value="">Any segment</option>
                {segments.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>
          <ArrowRight />
          <fieldset>
            <Clock />
            <label>
              Wait in minutes
              <input
                type="number"
                name="delay"
                min="0"
                max="525600"
                required
                defaultValue={editing?.delay_minutes ?? 0}
              />
            </label>
          </fieldset>
          <ArrowRight />
          <fieldset>
            {action === "tag" ? <Tags /> : <ClipboardList />}
            <label>
              Action
              <select
                name="action"
                value={action}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="tag">Apply tag</option>
                <option value="task">Create follow-up</option>
              </select>
            </label>
            <label>
              {action === "tag" ? "Tag name" : "Follow-up title"}
              <input
                defaultValue={editing?.value}
                required
                name="value"
                maxLength={150}
              />
            </label>
          </fieldset>
        </div>
        <div className="flow-canvas" aria-label="Workflow sequence">
          <div className="flow-node"><b>Trigger</b><span>New contact</span></div>
          <div className="flow-node"><b>Step 1</b><span>{action}</span></div>
          {steps.map((s,i)=><div className="flow-node" key={i}><b>Step {i+2}</b><span>{s.condition?"Condition · ":""}{s.action}</span></div>)}
        </div>
        {steps.map((s, i) => (
          <fieldset key={i} draggable onDragStart={e=>e.dataTransfer.setData("text/plain",String(i))}
            onDragOver={e=>e.preventDefault()} onDrop={e=>{
              e.preventDefault();const from=Number(e.dataTransfer.getData("text/plain"));
              if(!Number.isInteger(from)||from<0||from>=steps.length||from===i)return;
              const next=steps.slice();next.splice(i,0,...next.splice(from,1));update(next);
            }}>
            <legend>Step {i + 2}</legend>
            <label>
              Minutes after previous step
              <input
                required
                type="number"
                min="0"
                max="525600"
                value={s.delay}
                onChange={(e) => patch(i, { delay: Number(e.target.value) })}
              />
            </label>
            <label>
              Tag condition
              <select
                value={s.unless ? "absent" : "present"}
                onChange={(e) =>
                  patch(i, { unless: e.target.value === "absent" })
                }
              >
                <option value="present">Has tag</option>
                <option value="absent">Missing tag</option>
              </select>
            </label>
            <label>
              Tag to check (blank always runs)
              <input
                value={s.condition}
                maxLength={200}
                onChange={(e) =>
                  patch(i, {
                    condition: e.target.value,
                    ...(!e.target.value.trim() ? { otherwise: null } : {}),
                  })
                }
              />
            </label>
            <label>
              Then
              <select
                value={s.action}
                onChange={(e) => patch(i, { action: e.target.value })}
              >
                <option value="tag">Apply tag</option>
                <option value="task">Create follow-up</option>
              </select>
            </label>
            <label>
              {s.action === "tag" ? "New tag" : "Task title"}
              <input
                required
                value={s.value}
                maxLength={150}
                onChange={(e) => patch(i, { value: e.target.value })}
              />
            </label>
            {s.condition.trim() && (
              <>
                <label>
                  Otherwise
                  <select
                    value={s.otherwise?.action ?? ""}
                    onChange={(e) =>
                      patch(i, {
                        otherwise: e.target.value
                          ? { action: e.target.value, value: "" }
                          : null,
                      })
                    }
                  >
                    <option value="">Skip this step</option>
                    <option value="task">Create follow-up</option>
                    <option value="tag">Apply tag</option>
                  </select>
                </label>
                {s.otherwise && (
                  <label>
                    Alternative{" "}
                    {s.otherwise.action === "tag" ? "tag" : "task title"}
                    <input
                      required
                      maxLength={150}
                      value={s.otherwise.value}
                      onChange={(e) =>
                        patch(i, {
                          otherwise: { ...s.otherwise, value: e.target.value },
                        })
                      }
                    />
                  </label>
                )}
              </>
            )}
            <button
              type="button"
              onClick={() => update(steps.filter((_, j) => j !== i))}
            >
              Remove step
            </button>
          </fieldset>
        ))}
        <nav>
          {steps.length < 19 && (
            <button
              type="button"
              onClick={() =>
                update([
                  ...steps,
                  {
                    action: "task",
                    delay: 0,
                    condition: "",
                    unless: false,
                    value: "",
                  },
                ])
              }
            >
              Add step
            </button>
          )}
          <button>{editing ? "Publish version" : "Activate workflow"}</button>
          {editing && (
            <button type="button" onClick={() => openVersion()}>
              Cancel revision
            </button>
          )}
        </nav>
      </form>
      <strong>{error}</strong>
      {data.items.filter((x:any)=>!x.graph).map((x: any) => (
        <article key={x.id}>
          <small>{x.enabled ? "ACTIVE" : "PAUSED"}</small>
          <h2>{x.label}</h2>
          <p>Version {x.revision}</p>
          <button onClick={() => openVersion(x, x)}>Edit workflow</button>
          {x.revision > 1 && (
            <details>
              <summary>Version history</summary>
              {data.versions
                .filter(
                  (v: any) => v.workflow === x.id && v.revision < x.revision,
                )
                .map((v: any) => (
                  <p key={v.revision}>
                    Version {v.revision} ·{" "}
                    {new Date(v.published).toLocaleString()} ·{" "}
                    {v.steps.length + 1} steps{" "}
                    <button onClick={() => openVersion(x, v)}>
                      Use version {v.revision}
                    </button>
                  </p>
                ))}
            </details>
          )}
          <p>
            {x.audience || "All new contacts"} → {x.delay_minutes} min →{" "}
            {x.action} · {x.value}
            {x.steps.map((s: any, i: number) => (
              <span key={i}>
                {" "}
                → {s.delay} min ·{" "}
                {s.condition
                  ? (s.unless ? "unless " : "if ") + s.condition
                  : "always"}{" "}
                · {s.action} · {s.value}
                {s.otherwise &&
                  " · otherwise " +
                    s.otherwise.action +
                    " · " +
                    s.otherwise.value}
              </span>
            ))}
          </p>
          <button
            onClick={async () => {
              try {
                await api("workflows", { workflow: x.id, enabled: !x.enabled });
                load();
              } catch (e: any) {
                warn(e.message);
              }
            }}
          >
            {x.enabled ? "Pause workflow" : "Resume workflow"}
          </button>
        </article>
      ))}
      <article>
        <h2>Recent enrollments</h2>
        <button onClick={load}>Refresh history</button>
        {data.runs.map((x: any) => (
          <p key={x.id}>
            {x.label} · v{x.revision} · {x.email} · Step {x.position + 1} ·{" "}
            {x.trace.join(" → ")} · {x.state} ·{" "}
            {new Date(x.finished || x.due).toLocaleString()}
          </p>
        ))}
      </article>
    </main>
  );
}
export function Tasks({ write }: { write: boolean }) {
  const [rows, set] = useState<any[]>([]),
    [error, warn] = useState("");
  const load = () =>
    api("followups")
      .then(set)
      .catch((e) => warn(e.message));
  useEffect(() => {
    load();
  }, []);
  return (
    <main>
      <small>CRM / FOLLOW-UPS</small>
      <h1>Follow-ups</h1>
      <button onClick={load}>Refresh tasks</button>
      <strong>{error}</strong>
      <div className="metrics tasks-board">
        {["New", "In progress", "Done"].map((stage) => (
          <div key={stage}>
            <h2>{stage}</h2>
            {rows
              .filter((x) => x.stage === stage)
              .map((t) => (
                <article key={t.id}>
                  <small>{new Date(t.due).toLocaleString()}</small>
                  <h3>{t.title}</h3>
                  <p>{t.email}</p>
                  <p>
                    {t.blocked
                      ? "Suppressed"
                      : t.consent
                        ? "Consent recorded"
                        : "No consent"}
                  </p>
                  <p>{t.assigned || "Unassigned"}</p>
                  {write && (
                    <button
                      onClick={async () => {
                        try {
                          await api("followups", {
                            task: t.id,
                            stage:
                              stage === "In progress" ? "Done" : "In progress",
                          });
                          warn("");
                          load();
                        } catch {
                          warn("Unable to update. Check who owns this task.");
                        }
                      }}
                    >
                      {stage === "New"
                        ? "Assign to me"
                        : stage === "Done"
                          ? "Reopen"
                          : "Mark done"}
                    </button>
                  )}
                </article>
              ))}
          </div>
        ))}
      </div>
    </main>
  );
}
