import React, { useState, useEffect } from "react";
import { api } from "./ui";
export function Segments({ rows, write }: { rows: any[]; write: boolean }) {
  const [rules, change] = useState<any>(null);
  const [items, set] = useState<any[]>([]),
    [error, warn] = useState("");
  const refresh = () =>
    api("segments")
      .then(set)
      .catch((e) => warn(e.message));
  useEffect(() => {
    refresh();
  }, []);
  return (
    <main>
      <small>MARKETING / AUDIENCE</small>
      <h1>Segments</h1>
      <p>
        Match all supplied filters. Eligible counts exclude suppressed contacts
        and contacts without consent evidence.
      </p>
      {write && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            try {
              await api("segments", {
                ...Object.fromEntries(new FormData(form)),
                rules,
              });
              form.reset();
              change(null);
              warn("");
              await refresh();
            } catch (e: any) {
              warn(e.message);
            }
          }}
        >
          <label>
            Segment name
            <input name="label" required maxLength={200} />
          </label>
          <label>
            Contact list
            <select name="bucket">
              <option value="">All lists</option>
              {Array.from(
                new Set(rows.flatMap((x) => [x.bucket, ...x.lists])),
              ).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Email domain
            <input name="domain" placeholder="example.org" maxLength={200} />
          </label>
          <Rule node={rules} change={change} />
          <button>Save segment</button>
        </form>
      )}
      <strong>{error}</strong>
      <button onClick={refresh}>Refresh counts</button>
      {items.map((x) => (
        <article key={x.id}>
          <h2>{x.label}</h2>
          <p>
            {x.bucket || "All lists"} · {x.domain || "All domains"}
          </p>
          {x.rules && (
            <details>
              <summary>Saved rules</summary>
              <pre>{JSON.stringify(x.rules, null, 2)}</pre>
            </details>
          )}
          <b>
            {x.eligible} eligible of {x.total} matching
          </b>
        </article>
      ))}
    </main>
  );
}

import { Rule } from "./rules";
