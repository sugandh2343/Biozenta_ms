import React, { useState, useEffect } from "react";
import { api } from "./ui";
import { columns, filterResults } from "./report-data";
export function Reports({ admin }: { admin: boolean }) {
  const [rows, set] = useState<any[]>([]),
    [error, warn] = useState(""),
    [filter, search] = useState("");
  const refresh = () =>
    api("reports")
      .then(set)
      .catch((e) => warn(e.message));
  useEffect(() => {
    refresh();
  }, []);
  const [from, start] = useState(""),
    [to, end] = useState(""),
    [busy, working] = useState(false);
  const selected = filterResults(rows, filter, from, to);
  async function pdf() {
    working(true);
    warn("");
    try {
      const response = await fetch("/api/report-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filter, from, to }),
      });
      if (!response.ok)
        throw Error(
          response.status === 413
            ? "Reduce the selection to 2,000 rows."
            : "PDF unavailable. Refresh results or use Print.",
        );
      const a = document.createElement("a");
      a.download = "campaign-results.pdf";
      a.href = URL.createObjectURL(await response.blob());
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch (e: any) {
      warn(e.message);
    } finally {
      working(false);
    }
  }
  async function download() {
    const { default: write } = await import("write-excel-file/browser");
    await write([
      columns,
      ...selected.map((row) => columns.map((k) => row[k])),
    ]).toFile("campaign-results.xlsx");
  }
  return (
    <main>
      <small>ANALYTICS</small>
      <h1>Campaign reports</h1>
      <p>
        Recipient totals reflect queued snapshots. Provider columns count
        distinct messages with recorded events. Zero events can mean missing
        feedback. Opens and clicks may include scanners.
      </p>
      <nav>
        <button onClick={refresh}>Refresh results</button>
        {admin && selected.length > 0 && (
          <>
            <button onClick={() => download().catch((e) => warn(e.message))}>
              Download Excel
            </button>
            <button disabled={busy} onClick={pdf}>
              Download PDF
            </button>
            <button onClick={() => window.print()}>Print or save PDF</button>
          </>
        )}
      </nav>
      <strong>{error}</strong>
      <article>
        <nav>
          <label>
            Approved from (UTC)
            <input
              type="date"
              value={from}
              onChange={(e) => start(e.target.value)}
            />
          </label>
          <label>
            Approved through (UTC)
            <input
              type="date"
              value={to}
              onChange={(e) => end(e.target.value)}
            />
          </label>
          <button
            onClick={() => {
              start("");
              end("");
              search("");
              warn("");
            }}
          >
            Clear filters
          </button>
        </nav>
        {from && to && from > to && (
          <strong>Choose an end date on or after the start date.</strong>
        )}
        <input
          maxLength={500}
          aria-label="Search campaigns"
          placeholder="Search campaigns"
          value={filter}
          onChange={(e) => search(e.target.value)}
        />
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {columns.map((k) => (
                  <th key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {selected.map((x) => (
                <tr key={x.draft + x.variant}>
                  {columns.map((k) => (
                    <td key={k}>{x[k]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!selected.length && <p>No matching recipient records.</p>}
      </article>
    </main>
  );
}
