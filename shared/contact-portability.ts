import { contactEmail, contactTags, type ContactPatch } from "./contacts";

const columns = ["email", "name", "company", "notes", "tags"] as const;
// Prefix formula-like cells; restore only the prefixes this exporter adds.
const safe = (v: string) => (/^(?:[\s]*[=+\-@]|[\t\r])/.test(v) ? "'" + v : v);
const quote = (v: string) => '"' + safe(v).replace(/"/g, '""') + '"';
export function contactsCsv(rows: ContactPatch[]) {
  return (
    "\uFEFF" +
    [
      columns.join(","),
      ...rows.map((c) =>
        columns
          .map((k) =>
            quote(k === "tags" ? JSON.stringify(c.tags ?? []) : (c[k] ?? "")),
          )
          .join(","),
      ),
    ].join("\r\n")
  );
}
export function parseContactCsv(text: string): ContactPatch[] {
  if (new TextEncoder().encode(text).length > 1024 * 1024)
    throw Error("import_too_large");
  text = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (quoted || !cell) quoted = !quoted;
      else throw Error("invalid_csv");
    } else if (!quoted && (c === "," || c === "\n")) {
      row.push(cell);
      cell = "";
      if (c === "\n") {
        rows.push(row);
        row = [];
      }
    } else if (c !== "\r" || quoted) cell += c;
  }
  if (quoted) throw Error("invalid_csv");
  if (cell || row.length) rows.push([...row, cell]);
  const header = rows.shift()?.map((x) => x.trim().toLowerCase()) ?? [];
  if (!header.includes("email")) throw Error("missing_email_column");
  const result = rows
    .filter((r) => r.some(Boolean))
    .map((r) => {
      const get = (key: string) => {
        const v = r[header.indexOf(key)] ?? "";
        return /^'(?:[\s]*[=+\-@]|[\t\r])/.test(v) ? v.slice(1) : v;
      };
      const value = {
        email: contactEmail(get("email")),
        name: get("name"),
        company: get("company"),
        notes: get("notes"),
        tags: contactTags(
          get("tags").trim().startsWith("[")
            ? JSON.parse(get("tags"))
            : get("tags").split("|").filter(Boolean),
        ),
      };
      if (
        value.name.length > 120 ||
        value.company.length > 160 ||
        value.notes.length > 4000
      )
        throw Error("invalid_metadata");
      return value;
    });
  if (result.length > 500) throw Error("import_too_large");
  return result;
}
const escapeV = (s: string) =>
  s
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
export function contactsVcard(rows: ContactPatch[]) {
  return rows
    .map((c) =>
      [
        "BEGIN:VCARD",
        "VERSION:3.0",
        "N:;;;;",
        `FN:${escapeV(c.name || c.email)}`,
        `EMAIL:${escapeV(c.email)}`,
        `ORG:${escapeV(c.company ?? "")}`,
        `NOTE:${escapeV(c.notes ?? "")}`,
        `CATEGORIES:${(c.tags ?? []).map(escapeV).join(",")}`,
        "END:VCARD",
      ].join("\r\n"),
    )
    .join("\r\n");
}
