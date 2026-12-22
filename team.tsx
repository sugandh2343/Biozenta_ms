import React, { useState, useEffect } from "react";
import { api } from "./ui";
export function Team() {
  const [policy, setPolicy] = useState<{
    required: boolean;
    locked: boolean;
    stages: number;
  }>();
  const [areas, setAreas] = useState<any[]>([]),
    [scope, setScope] = useState("reports");
  const [departments, options] = useState<any[]>([]);
  const choices = (
    <>
      <option value="">No department · standard</option>
      {departments.map((d) => (
        <option key={d.label} value={d.label}>
          {d.label} · {d.territory || d.scope}
        </option>
      ))}
    </>
  );
  const [users, set] = useState<any[]>([]),
    [events, log] = useState<any[]>([]),
    [error, warn] = useState("");
  async function reload() {
    setPolicy(await api("review-policy"));
    setAreas((await api("catalog")).filter((a: any) => a.kind === "territory"));
    options(await api("departments"));
    set(await api("team"));
    log(await api("audit"));
  }
  useEffect(() => {
    reload().catch((e) => warn(e.message));
  }, []);
  async function save(data: any) {
    await api("team", data);
    warn("");
    await reload();
  }
  return (
    <main>
      <small>ADMINISTRATION</small>
      <h1>Team access</h1>
      {policy && (
        <article>
          <h2>Campaign review</h2>
          <p>
            {policy.required
              ? policy.stages === 2
                ? "Two different reviewers must approve each new submission."
                : "A second person must approve each campaign revision."
              : "Admins can queue their own unsubmitted drafts."}
          </p>
          {policy.required && (
            <>
              <p>
                Existing submissions keep their original approval requirements.
              </p>
              <button
                onClick={async () => {
                  try {
                    await api("review-stages", {
                      stages: policy.stages === 1 ? 2 : 1,
                    });
                    warn("");
                    await reload();
                  } catch (e: any) {
                    warn(e.message);
                  }
                }}
              >
                {policy.stages === 1
                  ? "Require two reviewers"
                  : "Require one reviewer"}
              </button>
            </>
          )}
          {policy.locked ? (
            <small>Required by server policy</small>
          ) : (
            <button
              onClick={async () => {
                try {
                  await api("review-policy", { required: !policy.required });
                  warn("");
                  await reload();
                } catch (e: any) {
                  warn(e.message);
                }
              }}
            >
              {policy.required
                ? "Allow direct admin approval"
                : "Require independent review"}
            </button>
          )}
        </article>
      )}
      <details>
        <summary>Department permissions</summary>
        <p>
          Department restrictions apply to modules across the organization.
          Audience includes contacts, segments and the directory. Reports
          includes overview and campaign results. Standard keeps role
          permissions.
        </p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const f = e.currentTarget;
            try {
              await api("departments", Object.fromEntries(new FormData(f)));
              f.reset();
              warn("");
              await reload();
            } catch (e: any) {
              warn(e.message);
            }
          }}
        >
          <label>
            Department name
            <input required name="label" maxLength={90} />
          </label>
          <label>
            Module access
            <select
              name="scope"
              value={scope}
              onChange={(e) => setScope(e.target.value)}
            >
              <option value="reports">Reports only</option>
              <option value="audience">Audience only</option>
              <option value="standard">Standard</option>
            </select>
          </label>
          {scope === "audience" && (
            <label>
              Territory access
              <select name="territory">
                <option value="">All contacts</option>
                {areas.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.label} · {a.code}
                  </option>
                ))}
              </select>
              <small>
                Choosing a territory limits members to linked contacts and their
                history. Editors can edit existing records only.
              </small>
            </label>
          )}
          <button>Create department</button>
        </form>
      </details>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = e.currentTarget;
          try {
            await save(Object.fromEntries(new FormData(f)));
            f.reset();
          } catch (e: any) {
            warn(e.message);
          }
        }}
      >
        <label>
          Member email
          <input required name="email" type="email" />
        </label>
        <label>
          Initial password
          <input
            type="password"
            autoComplete="new-password"
            required
            name="password"
            minLength={14}
            maxLength={128}
          />
        </label>
        <label>
          Access
          <select name="role">
            <option value="reviewer">Reviewer · submitted content only</option>
            <option value="viewer">Viewer · read only</option>
            <option value="editor">Editor · contacts and drafts</option>
          </select>
        </label>
        <label>
          Department<select name="department">{choices}</select>
        </label>
        <button>Add member</button>
      </form>
      <strong>{error}</strong>
      <article>
        {users.map((u) => (
          <section key={u.id}>
            <b>{u.email}</b>
            {u.role !== "admin" && u.role !== "reviewer" && (
              <select
                aria-label={"Department for " + u.email}
                value={u.department || ""}
                onChange={(e) =>
                  save({
                    id: u.id,
                    role: u.role,
                    department: e.target.value,
                  }).catch((e) => warn(e.message))
                }
              >
                {choices}
              </select>
            )}
            {u.role === "admin" ? (
              "Administrator"
            ) : (
              <select
                aria-label={"Role for " + u.email}
                value={u.role}
                onChange={(e) =>
                  save({ id: u.id, role: e.target.value }).catch((e) =>
                    warn(e.message),
                  )
                }
              >
                {["viewer", "editor", "reviewer", "disabled"].map((role) => (
                  <option key={role}>{role}</option>
                ))}
              </select>
            )}
          </section>
        ))}
      </article>
      <article>
        <h2>Recent activity</h2>
        {events.map((e) => (
          <p key={e.id}>
            <small>{new Date(e.created).toLocaleString()}</small> · {e.email} ·{" "}
            {e.action}
          </p>
        ))}
      </article>
    </main>
  );
}
export function History({ id }: { id: number }) {
  const [rows, set] = useState<any[]>([]);
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open)
          api("history/" + id)
            .then(set)
            .catch(() => set([{ id: 0 }]));
      }}
    >
      <summary>Consent history</summary>
      {rows.map((x) => (
        <p key={x.id}>
          {x.id
            ? new Date(x.created).toLocaleString() +
              " · " +
              (x.blocked ? "Suppressed" : x.proof || "No evidence")
            : "Unable to load"}
        </p>
      ))}
    </details>
  );
}
