import React from "react";
export function matches(n: any, c: any): boolean {
  if (!n) return true;
  const value = n.value?.toLowerCase();
  if (["product", "territory"].includes(n.op))
    return c.links.includes(n.op + ":" + n.value.toUpperCase()) !== !!n.exclude;
  const result =
    n.op === "all"
      ? n.children.every((x: any) => matches(x, c))
      : n.op === "any"
        ? n.children.some((x: any) => matches(x, c))
        : n.op === "tag"
          ? c.tags.includes(n.value)
          : n.op === "list"
            ? [c.bucket, ...c.lists].includes(n.value)
            : n.op === "domain"
              ? c.email.split("@")[1] === value
              : c.name?.toLowerCase().includes(value);
  return !!result !== !!n.exclude;
}
export function Rule({
  node,
  change,
  depth = 0,
}: {
  node: any;
  change: (x: any) => void;
  depth?: number;
}) {
  const children = node?.children;
  function add(group = false) {
    change({
      ...node,
      children: [
        ...children,
        group
          ? { op: "any", children: [{ op: "tag", value: "" }] }
          : { op: "tag", value: "" },
      ],
    });
  }
  if (!node)
    return (
      <button
        type="button"
        onClick={() =>
          change({ op: "all", children: [{ op: "tag", value: "" }] })
        }
      >
        Add filters
      </button>
    );
  return (
    <fieldset>
      <label>
        <input
          type="checkbox"
          checked={!!node.exclude}
          onChange={(e) => change({ ...node, exclude: e.target.checked })}
        />
        Exclude
      </label>
      <select
        aria-label="Filter type"
        value={node.op}
        onChange={(e) => change({ ...node, op: e.target.value })}
      >
        {children ? (
          <>
            <option value="all">Match all</option>
            <option value="any">Match any</option>
          </>
        ) : (
          <>
            <option value="tag">Tag equals</option>
            <option value="product">Product code</option>
            <option value="territory">Territory code</option>
            <option value="list">List includes</option>
            <option value="domain">Email domain equals</option>
            <option value="name">Name contains</option>
          </>
        )}
      </select>
      {children ? (
        <>
          {children.map((child: any, i: number) => (
            <Rule
              key={i}
              depth={depth + 1}
              node={child}
              change={(v) =>
                change({
                  ...node,
                  children: children
                    .map((x: any, j: number) => (j === i ? v : x))
                    .filter(Boolean),
                })
              }
            />
          ))}
          <nav>
            {children.length < 6 && (
              <button type="button" onClick={() => add()}>
                Add condition
              </button>
            )}
            {depth < 2 && children.length < 6 && (
              <button type="button" onClick={() => add(true)}>
                Add group
              </button>
            )}
          </nav>
        </>
      ) : (
        <input
          aria-label="Filter value"
          required
          maxLength={200}
          value={node.value}
          onChange={(e) => change({ ...node, value: e.target.value })}
        />
      )}
      <button type="button" onClick={() => change(null)}>
        Remove filter
      </button>
    </fieldset>
  );
}
