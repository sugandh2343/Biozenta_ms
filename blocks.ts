export type Block = {
  kind: "heading" | "paragraph" | "button" | "divider";
  text: string;
  url?: string;
};
export function validBlocks(blocks: Block[] | undefined) {
  if (blocks == null) return true;
  if (
    !Array.isArray(blocks) ||
    blocks.length < 1 ||
    blocks.length > 40 ||
    JSON.stringify(blocks).length > 24000
  )
    return false;
  return blocks.every((b) => {
    if (
      !b ||
      !["heading", "paragraph", "button", "divider"].includes(b.kind) ||
      typeof b.text !== "string" ||
      (b.kind !== "divider" && !b.text.trim())
    )
      return false;
    if (b.kind !== "button") return true; if(typeof b.url!=="string")return false;
    try {
      const u = new URL(b.url!);
      return (
        u.protocol === "https:" &&
        !u.username &&
        !u.password &&
        !/[\s{}]/.test(b.url!)
      );
    } catch {
      return false;
    }
  });
}
export const personalize = (blocks: Block[] | null, name: string) =>
  blocks?.map((b) => ({
    ...b,
    text: b.text.replaceAll("{{name}}", () => name || "there"),
  })) ?? null;
export const plain = (blocks: Block[]) =>
  blocks
    .map((b) =>
      b.kind === "divider"
        ? "———"
        : b.text + (b.kind === "button" ? " " + b.url : ""),
    )
    .join("\n\n");
const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("\n", "<br>");
export function markup(blocks: Block[]) {
  return blocks
    .map((b) => {
      const text = escape(b.text);
      switch (b.kind) {
        case "heading":
          return '<h2 style="font-size:24px;color:#102846">' + text + "</h2>";
        case "paragraph":
          return "<p>" + text + "</p>";
        case "divider":
          return '<hr style="border:0;border-top:1px solid #cbd5e1">';
        case "button":
          return (
            '<p><a style="background:#08766e;color:white;padding:12px 18px;display:inline-block;border-radius:6px" href="' +
            escape(b.url!) +
            '">' +
            text +
            "</a></p>"
          );
      }
    })
    .join("");
}
