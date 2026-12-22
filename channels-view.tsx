import React, { useEffect, useState } from "react";
import { api } from "./ui";
export function Channels({ admin, rows }: { admin: boolean; rows: any[] }) {
  const [data, set] = useState<any>({ destinations: [], requests: [] }),
    [error, warn] = useState("");
  const refresh = () =>
    api("channels")
      .then(set)
      .catch((e) => warn(e.message));
  useEffect(() => {
    refresh();
  }, []);
  async function change(action: string, body: any, form?: HTMLFormElement) {
    try {
      await api("channels", { ...body, action });
      warn("");
      form?.reset();
    } catch (e: any) {
      warn(e.message);
    }
    await refresh();
  }
  const active = data.destinations.filter((x: any) => !x.revoked && !x.blocked);
  return (
    <main>
      <small>MARKETING / CHANNELS</small>
      <h1>Channel requests</h1>
      <p>
        {data.ready
          ? "Gateway configured. Acceptance does not confirm device delivery."
          : "Gateway offline. You can prepare and review requests. Sending is disabled."}
      </p>
      <strong>{error}</strong>
      {admin && (
        <>
          <details>
            <summary>Register channel consent</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = e.currentTarget,
                  v = Object.fromEntries(new FormData(f));
                change("register", { ...v, contact: Number(v.contact) }, f);
              }}
            >
              <label>
                Contact
                <select name="contact" required>
                  <option value="">Select contact</option>
                  {rows
                    .filter((c) => !c.blocked)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.email}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Channel
                <select name="channel">
                  <option value="sms">SMS</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="push">Push</option>
                </select>
              </label>
              <label>
                International phone (+country code) or device token
                <input name="address" required />
              </label>
              <label>
                Channel consent evidence
                <input name="proof" required maxLength={500} />
              </label>
              <button>Register consent</button>
            </form>
          </details>
          {active.length > 0 && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = e.currentTarget,
                  v = Object.fromEntries(new FormData(f));
                change(
                  "prepare",
                  {
                    ...v,
                    parameters: String(v.parameters)
                      .split("\n")
                      .filter(Boolean),
                  },
                  f,
                );
              }}
            >
              <label>
                Destination
                <select name="destination">
                  {active.map((d: any) => (
                    <option key={d.id} value={d.id}>
                      {d.channel} · {d.email} · …{d.ending}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Approved provider template ID
                <input required name="template" maxLength={120} />
              </label>
              <label>
                Template parameters, one per line
                <textarea name="parameters" />
              </label>
              <button>Prepare request</button>
            </form>
          )}
          {data.destinations.map((d: any) => (
            <section key={d.id}>
              <span>
                {d.email} · {d.channel} · …{d.ending}
              </span>
              {d.revoked ? (
                "Revoked"
              ) : (
                <button onClick={() => change("revoke", { destination: d.id })}>
                  Revoke consent
                </button>
              )}
            </section>
          ))}
        </>
      )}
      <button onClick={refresh}>Refresh requests</button>
      {data.requests.map((x: any) => (
        <article key={x.id}>
          <small>
            {x.channel} · {x.status}
          </small>
          <h3>{x.template}</h3>
          <p>
            {x.email} {x.parameters.join(" · ")}
          </p>
          <nav>
            {x.status === "pending" && x.author !== data.user && (
              <button onClick={() => change("approve", { id: x.id })}>
                Approve request
              </button>
            )}
            {admin && ["pending", "approved"].includes(x.status) && (
              <button onClick={() => change("cancel", { id: x.id })}>
                Cancel request
              </button>
            )}
            {admin && x.status === "approved" && data.ready && (
              <button
                onClick={() => {
                  if (confirm("Submit this approved request to the gateway?"))
                    change("submit", { id: x.id });
                }}
              >
                Submit to gateway
              </button>
            )}
          </nav>
        </article>
      ))}
    </main>
  );
}
