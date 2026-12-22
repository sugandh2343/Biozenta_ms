import React, { useEffect, useState } from "react";
import { api } from "./ui";
export function Security({ onReady }: { onReady?: () => void } = {}) {
  const [info, set] = useState<any>(),
    [seed, setup] = useState(""),
    [code, save] = useState(""),
    [error, warn] = useState("");
  useEffect(() => {
    api("security")
      .then(set)
      .catch((e) => warn(e.message));
  }, []);
  return (
    <main>
      <small>ACCOUNT</small>
      <h1>Security</h1>
      {onReady && (
        <p>Set up your authenticator before accessing this workspace.</p>
      )}
      <strong>{error}</strong>
      {code ? (
        <article>
          Store this one-time recovery code offline. It resets your password and
          removes the authenticator.<p>{code}</p>
          <button
            onClick={() => {
              save("");
              onReady?.();
            }}
          >
            Stored safely
          </button>
        </article>
      ) : info?.enabled ? (
        <article>Authenticator enabled</article>
      ) : info?.available ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              const result = await api("security", {
                ...Object.fromEntries(new FormData(e.currentTarget)),
                action: seed ? "confirm" : "begin",
              });
              warn("");
              if (result.code) {
                save(result.code);
                setup("");
                set({ enabled: true });
              } else setup(result.seed);
            } catch (e: any) {
              warn(e.message);
            }
          }}
        >
          <label>
            Current password
            <input name="password" type="password" required />
          </label>
          {seed && (
            <>
              <p>
                Add this key to your authenticator within ten minutes. Use
                time-based codes.
              </p>
              <p>{seed}</p>
              <label>
                Six-digit code
                <input required pattern="[0-9]{6}" name="token" />
              </label>
            </>
          )}
          <button>
            {seed ? "Confirm authenticator" : "Set up authenticator"}
          </button>
        </form>
      ) : (
        info && (
          <p>Authenticator setup requires server encryption configuration.</p>
        )
      )}
    </main>
  );
}
