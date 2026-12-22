import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { Layers, LogOut } from "lucide-react";
import "./style.css";
import "./enterprise.css";
import "./mobile.css";
export async function api(path: string, data?: any) {
  const r = await fetch(
    "/api/" + path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  if (!r.ok)
    throw Error(
      r.status === 401
        ? "Sign in with valid credentials"
        : r.status === 429
          ? "Try again in a minute"
          : r.status === 409
            ? "Conflict. Refresh and review the current record."
            : r.status === 400
              ? "Check the submitted fields"
              : "Request failed",
    );
  return r.status === 204 ? null : r.json();
}
function Portal() {
  const [reset, mode] = useState(false);
  const [user, set] = useState<any>(),
    [error, warn] = useState("");
  useEffect(() => {
    api("me")
      .then(set)
      .catch(() => set(null));
  }, []);
  return (
    <>
      <header>
        <Layers /> Biozenta <small>Marketing Cloud</small>
        {user && (
          <details className="profile-menu">
            <summary>Profile</summary>
            <div><span>{user.email}</span>
          <button
            onClick={async () => {
              await api("logout", {});
              set(null);
            }}
          >
            <LogOut size={16} /> Sign out
          </button>
            </div>
          </details>
        )}
      </header>
      {user ? (
        user.needsMfa ? (
          <Security onReady={() => location.reload()} />
        ) : (
          <Workspace scope={user.scope} role={user.role} demonstration={user.demonstration} />
        )
      ) : (
        user === null && (
          <form
            key={String(reset)}
            className="login"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api(
                  reset ? "recover" : "login",
                  Object.fromEntries(new FormData(e.currentTarget)),
                );
                if (reset) {
                  mode(false);
                  warn(
                    "Account recovered. Sign in and re-enable your authenticator.",
                  );
                  return;
                }
                warn("");
                set(await api("me"));
              } catch (e: any) {
                warn(e.message);
              }
            }}
          >
            <small>WORKSPACE ACCESS</small>
            <h1>{reset ? "Recover account" : "Sign in"}</h1>
            <label>
              Email
              <input type="email" name="email" required />
            </label>
            <label>
              {reset ? "New password (14+ characters)" : "Password"}
              <input type="password" name="password" required />
            </label>
            {reset ? (
              <label>
                One-time recovery code
                <input required name="code" />
              </label>
            ) : (
              <label>
                Authenticator code (if enabled)
                <input inputMode="numeric" name="token" pattern="[0-9]{6}" />
              </label>
            )}
            <nav>
              <button>Continue</button>
              <button
                type="button"
                onClick={() => {
                  mode(!reset);
                  warn("");
                }}
              >
                {reset ? "Back" : "Recover account"}
              </button>
            </nav>
            <strong>{error}</strong>
          </form>
        )
      )}
    </>
  );
}
import { Workspace } from "./workspace";
createRoot(document.getElementById("root")!).render(<Portal />);

import { Security } from "./security-view";
