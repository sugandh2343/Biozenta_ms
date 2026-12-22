import React, { useState, useEffect } from "react";
import { api } from "./ui";
export function AssistantView() {
  const [state, set] = useState<any>({ history: [] }),
    [kind, choose] = useState("email"),
    [error, warn] = useState(""),
    [busy, pending] = useState(false);
  const load = () =>
    api("assistant")
      .then(set)
      .catch((e) => warn(e.message));
  useEffect(() => {
    load();
  }, []);
  return (
    <main>
      <small>MARKETING / CONTENT</small>
      <h1>AI drafts</h1>
      <strong>{error}</strong>
      {state.ready ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            pending(true);
            warn("");
            try {
              await api("assistant", {
                kind,
                brief: new FormData(e.currentTarget).get("brief"),
              });
              await load();
            } catch (e: any) {
              warn(e.message);
            } finally {
              pending(false);
            }
          }}
        >
          <label>
            Task
            <select value={kind} onChange={(e) => choose(e.target.value)}>
              {[
                "email",
                "subject",
                "plan",
                "social",
                "followup",
                "analysis",
              ].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          {kind === "analysis" ? (
            <p>
              Only aggregate processing counts will be sent to the configured
              model.
            </p>
          ) : (
            <label>
              Approved facts and objective. Exclude personal and confidential
              data.
              <textarea required name="brief" maxLength={3000} />
            </label>
          )}
          <button disabled={busy}>
            {busy ? "Generating…" : "Request draft"}
          </button>
        </form>
      ) : (
        <p>
          Generation is disabled until an approved model endpoint is configured.
        </p>
      )}
      {state.history.map((x: any) => (
        <article key={x.id}>
          <small>
            {x.kind} · {x.model} · Human review required
          </small>
          <p style={{ whiteSpace: "pre-wrap" }}>{x.output}</p>
        </article>
      ))}
    </main>
  );
}
