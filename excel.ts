import { api } from "./ui";
export async function download() {
  const { default: write } = await import("write-excel-file/browser");
  const { rows } = await api("export", { xlsx: true });
  await write([
    ["email", "name", "list", "proof", "blocked", "lists", "tags"],
    ...rows.map((x: any) => [
      x.email,
      x.name,
      x.bucket,
      x.proof,
      String(x.blocked),
      x.lists,
      x.tags,
    ]),
  ]).toFile("contacts.xlsx");
}
export async function fileRows(file: File) {
  if (file.size > 1048576) throw Error("File exceeds 1 MB");
  if (!file.name.toLowerCase().endsWith(".xlsx")) return file.text();
  const { readSheet } = await import("read-excel-file/browser");
  const rows = await readSheet(file);
  if (
    rows.length > 1001 ||
    !rows[0]?.includes("email") ||
    rows.some((r) => r.length > 20)
  )
    throw Error("Check headers, column count or row limit");
  return rows
    .map((r) =>
      r.map((v) => '"' + String(v ?? "").replaceAll('"', '""') + '"').join(","),
    )
    .join("\n");
}
