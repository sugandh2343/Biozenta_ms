import { chromium } from "playwright";
import { columns } from "./report-data";
let busy = false;
export async function renderReport(rows: any[]) {
  if (busy || rows.length > 2000) return;
  busy = true;
  try {
    const browser = await chromium.launch({
      channel: "chrome",
      chromiumSandbox: true,
      timeout: 15000,
    });
    try {
      const p = await browser.newPage({
        javaScriptEnabled: false,
        offline: true,
      });
      const escape = (v: unknown) =>
        String(v ?? "")
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;");
      const body = rows
        .map(
          (row) =>
            "<tr>" +
            columns.map((c) => "<td>" + escape(row[c]) + "</td>").join("") +
            "</tr>",
        )
        .join("");
      await p.setContent(
        '<meta charset="utf-8"><style>body{font:10px Arial;color:#153046}table{border-collapse:collapse;width:100%}th,td{padding:7px 4px;text-align:left;border-bottom:1px solid #ccd6df}th{background:#153046;color:white;text-transform:capitalize}td:nth-child(4){width:24%;overflow-wrap:anywhere}tr{break-inside:avoid}</style><h1>Campaign results</h1><p>Generated ' +
          new Date().toISOString() +
          " · Approval dates in UTC. Provider events may be incomplete. Opens and clicks can include scanners.</p><table><thead><tr>" +
          columns.map((k) => "<th>" + k + "</th>").join("") +
          "</tr></thead><tbody>" +
          body +
          "</tbody></table>",
      );
      return await p.pdf({
        format: "A4",
        landscape: true,
        printBackground: true,
        margin: { top: "12mm", bottom: "14mm", left: "10mm", right: "10mm" },
      });
    } finally {
      await browser.close();
    }
  } finally {
    busy = false;
  }
}
