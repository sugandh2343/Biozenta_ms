import React, { useState, useEffect } from "react";
import { api } from "./ui";
export function Catalog({
  rows,
  admin,
  write,
}: {
  rows: any[];
  admin: boolean;
  write: boolean;
}) {
  const [items, set] = useState<any[]>([]),
    [error, warn] = useState("");
  const refresh = () =>
    api("catalog")
      .then(set)
      .catch((e) => warn(e.message));
  useEffect(() => {
    refresh();
  }, []);
  async function save(path: string, data: any) {
    try {
      await api(path, data);
      warn("");
      await refresh();
      return true;
    } catch (e: any) {
      warn(e.message);
      return false;
    }
  }
  return (
    <main>
      <small>BUSINESS DIRECTORY</small>
      <h1>Products and territories</h1>
      <p>
        Use the assigned codes in segment filters. A mapping does not grant
        marketing consent.
      </p>
      {admin && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const f = e.currentTarget;
            if (await save("catalog", Object.fromEntries(new FormData(f))))
              f.reset();
          }}
        >
          <label>
            Record type
            <select name="kind">
              <option value="product">Product</option>
              <option value="territory">Territory</option>
            </select>
          </label>
          <label>
            Business code
            <input name="code" required maxLength={40} />
          </label>
          <label>
            Display name
            <input name="label" required maxLength={150} />
          </label>
          <button>Create record</button>
        </form>
      )}
      <strong>{error}</strong>
      {items.map((x) => (
        <article key={x.kind + x.code}>
          <small>
            {x.kind.toUpperCase()} · {x.code}
          </small>
          <h2>{x.label}</h2>
          <p>{x.members.length} linked contacts</p>
          {write && (
            <label>
              Link contact
              <select
                value=""
                onChange={(e) =>
                  save("link", {
                    kind: x.kind,
                    code: x.code,
                    contact: Number(e.target.value),
                    remove: false,
                  })
                }
              >
                <option value="">Choose contact</option>
                {rows
                  .filter((c) => !x.members.includes(c.id))
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.email}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {rows
            .filter((c) => x.members.includes(c.id))
            .map((c) => (
              <section key={c.id}>
                <span>{c.email}</span>
                {write && (
                  <button
                    onClick={() =>
                      save("link", {
                        kind: x.kind,
                        code: x.code,
                        contact: c.id,
                        remove: true,
                      })
                    }
                  >
                    Unlink
                  </button>
                )}
              </section>
            ))}
        </article>
      ))}
    </main>
  );
}
