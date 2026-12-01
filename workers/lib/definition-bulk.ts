import type { DefinitionChange } from "../../shared/definition-bulk";
import type { ContactSql } from "./contact-store";

/** The DO calls this within transactionSync. Identifiers come only from this map. */
export function applyDefinitionChange(
  sql: ContactSql,
  change: DefinitionChange,
) {
  const { kind, action, expected } = change;
  const table = {
    labels: "mail_labels",
    rules: "mail_rules",
    templates: "reply_templates",
  }[kind];
  let fields: string[], values: (string | number | null)[];
  if (kind === "rules" && "enabled" in expected) {
    fields = ["domain", "subject", "label_id", "segment", "enabled"];
    values = [
      expected.domain,
      expected.subject,
      expected.labelId,
      expected.segment,
      Number(expected.enabled),
    ];
  } else if (kind === "templates" && "body" in expected) {
    fields = ["name", "body"];
    values = [expected.name, expected.body];
  } else if (kind === "labels" && "name" in expected) {
    fields = ["name"];
    values = [expected.name];
  } else throw Error("invalid_definition");
  if (action !== "delete" && kind !== "rules") throw Error("invalid_action");
  const where = `id=? AND ${fields.map((f) => `${f} COLLATE BINARY IS ?`).join(" AND ")}`;
  const args = [expected.id, ...values];
  if (
    !sql.exec(`SELECT id FROM ${table} WHERE ${where}`, ...args).toArray()
      .length
  )
    return sql.exec(`SELECT id FROM ${table} WHERE id=?`, expected.id).toArray()
      .length
      ? "changed"
      : "missing";
  if (
    kind === "labels" &&
    sql
      .exec("SELECT id FROM mail_rules WHERE label_id=? LIMIT 1", expected.id)
      .toArray().length
  )
    return "referenced";
  const changed =
    action === "delete"
      ? sql.exec(`DELETE FROM ${table} WHERE ${where} RETURNING id`, ...args)
      : sql.exec(
          `UPDATE mail_rules SET enabled=? WHERE ${where} RETURNING id`,
          action === "enable" ? 1 : 0,
          ...args,
        );
  return changed.toArray().length ? "ok" : "changed";
}
