import React from "react";
import { type Block, plain, personalize } from "./blocks";
export function Design({
  landing=false,draft: d,
  edit,
}: {
  landing?:boolean;draft: any;
  edit: (v: any) => void;
}) {
  const blocks: Block[] = d.blocks || [{ kind: "paragraph", text: d.body }];
  function change(next: Block[]) {
    edit({ ...d, blocks: next, body: plain(next) });
  }
  function move(i: number, j: number) {
    if (i === j || !blocks[i] || !blocks[j]) return;
    const items = blocks.slice();
    items.splice(j, 0, ...items.splice(i, 1));
    change(items);
  }
  return (
    <details open={!!d.blocks}>
      <summary>Design with blocks</summary>
      {!d.blocks ? (
        <button type="button" onClick={() => change(blocks)}>
          Use block editor
        </button>
      ) : (
        <>
          <p>
            Drag blocks or use the arrows. {!landing&&"Use {{name}} for personalization."}
          </p>
          {blocks.map((b, i) => (
            <fieldset
              key={i}
              draggable
              onDragStart={(e) =>
                e.dataTransfer.setData("application/x-block", String(i))
              }
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const v = e.dataTransfer.getData("application/x-block");
                if (v) move(Number(v), i);
              }}
            >
              <nav>
                <b>
                  {i + 1} · {b.kind}
                </b>
                {i > 0 && (
                  <button
                    type="button"
                    aria-label="Move up"
                    onClick={() => move(i, i - 1)}
                  >
                    ↑
                  </button>
                )}
                {i + 1 < blocks.length && (
                  <button
                    type="button"
                    aria-label="Move down"
                    onClick={() => move(i, i + 1)}
                  >
                    ↓
                  </button>
                )}
                {blocks.length > 1 && (
                  <button
                    type="button"
                    onClick={() => change(blocks.filter((_, j) => i !== j))}
                  >
                    Remove
                  </button>
                )}
              </nav>
              {b.kind !== "divider" && (
                <textarea
                  aria-label={b.kind + " text"}
                  required
                  value={b.text}
                  onChange={(e) =>
                    change(
                      blocks.map((x, j) =>
                        i === j ? { ...x, text: e.target.value } : x,
                      ),
                    )
                  }
                />
              )}
              {b.kind === "button" && (
                <label>
                  HTTPS destination
                  <input
                    required
                    type="url"
                    value={b.url || ""}
                    onChange={(e) =>
                      change(
                        blocks.map((x, j) =>
                          i === j ? { ...x, url: e.target.value } : x,
                        ),
                      )
                    }
                  />
                </label>
              )}
            </fieldset>
          ))}
          <nav>
            {blocks.length < 40 &&
              (["heading", "paragraph", "button", "divider"] as const).map(
                (kind) => (
                  <button
                    type="button"
                    key={kind}
                    onClick={() => change([...blocks, { kind, text: "" }])}
                  >
                    Add {kind}
                  </button>
                ),
              )}
            <button type="button" onClick={() => edit({ ...d, blocks: null })}>
              {landing?"Remove page content":"Convert to plain text"}
            </button>
          </nav>
        </>
      )}
    </details>
  );
}
export function Preview({ blocks, name }: { blocks: Block[]; name: string }) {
  const [device,setDevice]=React.useState<"desktop"|"mobile">("desktop");
  return (
    <div className="email-preview">
    <nav aria-label="Email preview size">
      <button type="button" aria-pressed={device==="desktop"} onClick={()=>setDevice("desktop")}>Desktop</button>
      <button type="button" aria-pressed={device==="mobile"} onClick={()=>setDevice("mobile")}>Mobile</button>
    </nav>
    <div
      style={{
        maxWidth: device==="mobile"?340:600,
        whiteSpace: "pre-wrap",
        overflowWrap: "anywhere",
      }}
    >
      {personalize(blocks, name)?.map((b, i) =>
        b.kind === "heading" ? (
          <h2 key={i}>{b.text}</h2>
        ) : b.kind === "divider" ? (
          <hr key={i} />
        ) : b.kind === "button" ? (
          <p key={i}>
            <b
              style={{
                display: "inline-block",
                background: "#08766e",
                color: "white",
                padding: 12,
              }}
            >
              {b.text}
            </b>
            <br />
            {b.url}
          </p>
        ) : (
          <p key={i}>{b.text}</p>
        ),
      )}
    </div>
    </div>
  );
}
