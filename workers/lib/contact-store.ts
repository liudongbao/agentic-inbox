import { parseAddressList } from "../../shared/mail-identity";
import {
  contactEmail,
  contactTags,
  type Contact,
  type ContactPatch,
} from "../../shared/contacts";
type Binding = string | number | null;
export type ContactSql = {
  exec(query: string, ...bindings: Binding[]): { toArray(): unknown[] };
};
type MailRecord = {
  id: string;
  sender?: string | null;
  recipient?: string | null;
  cc?: string | null;
  bcc?: string | null;
  date?: string | null;
  folder_id?: string | null;
  direction?: string | null;
  raw_headers?: string | null;
};
export const CONTACT_SCHEMA = `
CREATE TABLE contact_profiles(email TEXT PRIMARY KEY,name TEXT NOT NULL DEFAULT '',company TEXT NOT NULL DEFAULT '',notes TEXT NOT NULL DEFAULT '',tags TEXT NOT NULL DEFAULT '[]',favorite INTEGER NOT NULL DEFAULT 0,hidden INTEGER NOT NULL DEFAULT 0,confirmed INTEGER NOT NULL DEFAULT 0,person_id TEXT,revision INTEGER NOT NULL DEFAULT 1);
CREATE INDEX contact_profiles_person ON contact_profiles(person_id);
CREATE TABLE contact_events(email TEXT NOT NULL,message_id TEXT NOT NULL,direction TEXT NOT NULL,occurred_at TEXT,PRIMARY KEY(email,message_id,direction));
CREATE INDEX contact_events_message ON contact_events(message_id);
CREATE TABLE contact_scan(id INTEGER PRIMARY KEY CHECK(id=1),cursor INTEGER NOT NULL DEFAULT 0,collect INTEGER NOT NULL DEFAULT 1);
INSERT INTO contact_scan(id)VALUES(1);`;
const projection = `c.*, (SELECT min(occurred_at) FROM contact_events v WHERE v.email=c.email) AS firstAt,
 (SELECT max(occurred_at) FROM contact_events v WHERE v.email=c.email) AS lastAt,
 (SELECT max(occurred_at) FROM contact_events v WHERE v.email=c.email AND direction='incoming') AS lastInbound,
 (SELECT max(occurred_at) FROM contact_events v WHERE v.email=c.email AND direction='outgoing') AS lastOutbound,
 (SELECT count(*) FROM contact_events v WHERE v.email=c.email AND direction='incoming') AS inboundCount,
 (SELECT count(*) FROM contact_events v WHERE v.email=c.email AND direction='outgoing') AS outboundCount`;
export class ContactStore {
  constructor(
    private sql: ContactSql,
    private transaction: <T>(fn: () => T) => T,
  ) {}
  private rows<T = Record<string, unknown>>(
    query: string,
    ...args: Binding[]
  ): T[] {
    return this.sql.exec(query, ...args).toArray() as T[];
  }
  private profile(row: Record<string, unknown>): Contact {
    return {
      ...row,
      tags: JSON.parse(String(row.tags)),
      favorite: !!row.favorite,
      hidden: !!row.hidden,
      confirmed: !!row.confirmed,
      personId: row.person_id ?? null,
    } as unknown as Contact;
  }
  get(address: string) {
    const row = this.rows(
      `SELECT ${projection} FROM contact_profiles c WHERE email=?`,
      contactEmail(address),
    )[0];
    return row ? this.profile(row) : null;
  }
  settings() {
    const row = this.rows<{ cursor: number; collect: number }>(
      "SELECT cursor,collect FROM contact_scan WHERE id=1",
    )[0];
    return { cursor: row.cursor, collect: !!row.collect };
  }
  setCollect(enabled: boolean) {
    this.rows(
      "UPDATE contact_scan SET collect=?,cursor=0 WHERE id=1",
      enabled ? 1 : 0,
    );
    return this.settings();
  }
  private collect(mail: MailRecord, owned: readonly string[]) {
    if (mail.folder_id === "draft") return;
    const removed = ["spam", "trash"].includes(mail.folder_id ?? "");
    let headers = mail.raw_headers ?? "";
    try {
      const parsed: unknown = JSON.parse(headers);
      if (Array.isArray(parsed))
        headers = parsed
          .filter(
            (h) =>
              h && typeof h.key === "string" && typeof h.value === "string",
          )
          .map((h) => `${h.key}: ${h.value}`)
          .join("\r\n");
    } catch {
      /* Legacy raw header text. */
    }
    const automatic = /^auto-submitted:[ \t]*([^\r\n]+)/im
      .exec(headers)?.[1]
      .trim()
      .toLowerCase();
    if (
      (automatic && automatic.split(";")[0].trim() !== "no") ||
      /^(?:precedence:[ \t]*(?:bulk|list|junk)|list-id:)/im.test(headers)
    )
      return;
    const own = new Set(owned.map((v) => v.toLowerCase()));
    const isOutgoing =
      mail.direction === "outgoing" || mail.folder_id === "sent";
    // Unknown legacy self-sends outside Sent are not evidence of a successful submission.
    if (
      !isOutgoing &&
      mail.direction !== "incoming" &&
      parseAddressList(mail.sender).some((v) => own.has(v.email.toLowerCase()))
    )
      return;
    const direction = isOutgoing ? "outgoing" : "incoming";
    const addresses = parseAddressList(
      isOutgoing
        ? [mail.recipient, mail.cc, mail.bcc].filter(Boolean).join(",")
        : (mail.sender ?? ""),
    );
    const enabled = this.settings().collect;
    for (const item of addresses) {
      let email: string;
      try {
        email = contactEmail(item.email);
      } catch {
        continue;
      }
      if (own.has(email)) continue;
      const exists = this.rows<{ confirmed: number }>(
        "SELECT confirmed FROM contact_profiles WHERE email=?",
        email,
      )[0];
      if (
        !exists &&
        (!enabled ||
          /^(?:no[-_.]?reply|mailer-daemon|postmaster)(?:[+._@-]|$)/i.test(
            email,
          ))
      )
        continue;
      if (!removed)
        this.rows(
          "INSERT INTO contact_profiles(email,name) VALUES(?,?) ON CONFLICT(email) DO NOTHING",
          email,
          item.name.slice(0, 120),
        );
      const date =
        mail.date && Number.isFinite(Date.parse(mail.date))
          ? new Date(mail.date).toISOString()
          : null;
      this.rows(
        "INSERT INTO contact_events(email,message_id,direction,occurred_at) VALUES(?,?,?,?) ON CONFLICT DO NOTHING",
        email,
        mail.id,
        direction,
        date,
      );
    }
  }
  record(mail: MailRecord, owned: readonly string[]) {
    try {
      return this.transaction(() => this.collect(mail, owned));
    } catch (error) {
      // SQLite rowids may be reused after deletion. A failed live index must
      // rewind the historic cursor so that even a reused rowid is revisited.
      this.rows("UPDATE contact_scan SET cursor=0 WHERE id=1");
      throw error;
    }
  }
  sync(owned: readonly string[], size = 100) {
    return this.transaction(() => {
      const cursor = this.settings().cursor;
      const limit = Math.max(1, Math.min(100, size));
      const rows = this.rows<MailRecord & { scan_id: number }>(
        "SELECT rowid AS scan_id,id,sender,recipient,cc,bcc,date,folder_id,direction,raw_headers FROM emails WHERE rowid>? ORDER BY rowid LIMIT ?",
        cursor,
        limit,
      );
      for (const row of rows) this.collect(row, owned);
      const next = rows.at(-1)?.scan_id ?? cursor;
      this.rows("UPDATE contact_scan SET cursor=? WHERE id=1", next);
      return {
        more: rows.length === limit,
        cursor: next,
        processed: rows.length,
      };
    });
  }
  list(
    options: {
      query?: string;
      view?: string;
      tag?: string;
      page?: number;
      limit?: number;
    } = {},
  ) {
    const { query = "", view = "active", tag = "" } = options;
    const where: string[] = [];
    const args: Binding[] = [];
    if (view === "hidden") where.push("c.hidden=1");
    else if (view !== "all") where.push("c.hidden=0");
    if (view === "saved") where.push("c.confirmed=1");
    if (view === "recent") where.push("c.confirmed=0");
    if (view === "favorites") where.push("c.favorite=1");
    if (query) {
      where.push(
        "instr(lower(c.email||char(10)||c.name||char(10)||c.company),lower(?))>0",
      );
      args.push(query.slice(0, 200));
    }
    if (tag) {
      where.push(
        "EXISTS(SELECT 1 FROM json_each(c.tags) WHERE lower(value)=lower(?))",
      );
      args.push(tag);
    }
    const filter = where.length ? "WHERE " + where.join(" AND ") : "";
    const totalCount = this.rows<{ n: number }>(
      `SELECT count(*) AS n FROM contact_profiles c ${filter}`,
      ...args,
    )[0].n;
    const limit = Math.max(1, Math.min(100, options.limit ?? 25)),
      page = Math.max(1, options.page ?? 1);
    const contacts = this.rows(
      `SELECT ${projection} FROM contact_profiles c ${filter} ORDER BY c.favorite DESC,lastAt DESC,c.email LIMIT ? OFFSET ?`,
      ...args,
      limit,
      (page - 1) * limit,
    ).map((row) => this.profile(row));
    const tags = this.rows<{ value: string }>(
      "SELECT DISTINCT value FROM contact_profiles,json_each(contact_profiles.tags) ORDER BY value COLLATE NOCASE",
    ).map((row) => row.value);
    return { contacts, totalCount, tags, collect: this.settings().collect };
  }
  save(input: ContactPatch, expected: number) {
    const email = contactEmail(input.email);
    for (const [key, max] of [
      ["name", 120],
      ["company", 160],
      ["notes", 4000],
    ] as const)
      if (
        input[key] !== undefined &&
        (typeof input[key] !== "string" || input[key]!.length > max)
      )
        throw Error("invalid_contact_metadata");
    const tags = input.tags === undefined ? undefined : contactTags(input.tags);
    return this.transaction(() => {
      const old = this.get(email);
      if ((old?.revision ?? 0) !== expected)
        return { ok: false, conflict: true };
      if (!old)
        this.rows("INSERT INTO contact_profiles(email)VALUES(?)", email);
      const next = {
        name: old?.name ?? "",
        company: old?.company ?? "",
        notes: old?.notes ?? "",
        tags: old?.tags ?? [],
        favorite: old?.favorite ?? false,
        hidden: old?.hidden ?? false,
        confirmed: old?.confirmed ?? true,
        ...input,
        ...(tags && { tags }),
      };
      this.rows(
        "UPDATE contact_profiles SET name=?,company=?,notes=?,tags=?,favorite=?,hidden=?,confirmed=?,revision=revision+1 WHERE email=?",
        next.name,
        next.company,
        next.notes,
        JSON.stringify(next.tags),
        next.favorite ? 1 : 0,
        next.hidden ? 1 : 0,
        next.confirmed ? 1 : 0,
        email,
      );
      if (!old) this.rows("UPDATE contact_scan SET cursor=0 WHERE id=1");
      return { ok: true, contact: this.get(email) };
    });
  }
  group(contacts: { email: string; revision: number }[]) {
    return this.transaction(() => {
      if (
        contacts.length < 2 ||
        contacts.length > 100 ||
        new Set(contacts.map((c) => contactEmail(c.email))).size !==
          contacts.length
      )
        throw Error("invalid_group_size");
      const rows = contacts.map((c) => this.get(c.email));
      if (rows.some((c, i) => !c || c.revision !== contacts[i].revision))
        return { ok: false, conflict: true };
      const group = crypto.randomUUID();
      const previous = [
        ...new Set(rows.map((c) => c!.personId).filter(Boolean)),
      ];
      const emails = rows.map((c) => c!.email);
      if (previous.length)
        emails.push(
          ...this.rows<{ email: string }>(
            "SELECT email FROM contact_profiles WHERE person_id IN(SELECT value FROM json_each(?))",
            JSON.stringify(previous),
          ).map((c) => c.email),
        );
      this.rows(
        "UPDATE contact_profiles SET person_id=?,confirmed=1,revision=revision+1 WHERE email IN(SELECT value FROM json_each(?))",
        group,
        JSON.stringify([...new Set(emails)]),
      );
      return { ok: true };
    });
  }
  aliases(address: string) {
    const contact = this.get(address);
    return contact?.personId
      ? this.rows<{ email: string }>(
          "SELECT email FROM contact_profiles WHERE person_id=? ORDER BY email",
          contact.personId,
        ).map((c) => c.email)
      : [contactEmail(address)];
  }
  history(
    address: string,
    options: { page?: number; includeRemoved?: boolean } = {},
  ) {
    const aliases = this.aliases(address);
    const filter = options.includeRemoved
      ? ""
      : "AND e.folder_id NOT IN('trash','spam')";
    const where = `FROM emails e WHERE e.folder_id<>'draft' ${filter} AND EXISTS(SELECT 1 FROM contact_events v WHERE v.message_id=e.id AND v.email IN(SELECT value FROM json_each(?1)))`;
    const totalCount = this.rows<{ n: number }>(
      `SELECT count(*) AS n ${where}`,
      JSON.stringify(aliases),
    )[0].n;
    const emails = this.rows(
      `SELECT e.id,e.sender,e.recipient,e.cc,e.date,e.folder_id,e.direction,e.subject,e.read,e.starred,e.thread_id,SUBSTR(e.body,1,300) AS snippet ${where} ORDER BY (SELECT max(occurred_at) FROM contact_events v WHERE v.message_id=e.id AND v.email IN(SELECT value FROM json_each(?1))) DESC,e.id DESC LIMIT 25 OFFSET ?2`,
      JSON.stringify(aliases),
      (Math.max(1, options.page ?? 1) - 1) * 25,
    );
    return { emails, totalCount, aliases };
  }
  import(input: ContactPatch[]) {
    if (input.length > 500) throw Error("import_too_large");
    return input.map((item) => {
      try {
        const old = this.get(item.email);
        return this.save(
          {
            email: item.email,
            name: old?.name || item.name || "",
            company: old?.company || item.company || "",
            notes: old?.notes || item.notes || "",
            tags: contactTags([...(old?.tags ?? []), ...(item.tags ?? [])]),
            confirmed: true,
          },
          old?.revision ?? 0,
        );
      } catch {
        return { ok: false, error: "invalid_contact" };
      }
    });
  }
}
