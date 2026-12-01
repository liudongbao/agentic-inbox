import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { ContactStore, CONTACT_SCHEMA } from "./workers/lib/contact-store";
const setup = () => {
  const db = new DatabaseSync(":memory:");
  db.exec(CONTACT_SCHEMA);
  db.exec(
    "CREATE TABLE emails(id TEXT PRIMARY KEY,sender TEXT,recipient TEXT,cc TEXT,bcc TEXT,date TEXT,folder_id TEXT,direction TEXT,subject TEXT,body TEXT,read INT,starred INT,thread_id TEXT,raw_headers TEXT)",
  );
  const sql = {
    exec(q, ...args) {
      const st = db.prepare(q);
      return { toArray: () => st.all(...args) };
    },
  };
  return {
    db,
    store: new ContactStore(sql, (fn) => {
      db.exec("BEGIN");
      try {
        const v = fn();
        db.exec("COMMIT");
        return v;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    }),
  };
};
const self = "contact@site.example";
const msg = (
  id: string,
  sender = "alice@example.net",
  recipient = self,
  folder_id = "inbox",
) => ({
  id,
  sender,
  recipient,
  folder_id,
  date: "2026-12-01T01:00:00Z",
  direction: folder_id === "sent" ? "outgoing" : "incoming",
});
test("historical collection and live updates are idempotent and use real full addresses", () => {
  const { db, store } = setup();
  try {
    store.record(msg("one"), [self]);
    store.record(msg("one"), [self]);
    store.record(msg("two", self, "alice@example.net", "sent"), [self]);
    const a = store.get("alice@example.net");
    assert.equal(a.inboundCount, 1);
    assert.equal(a.outboundCount, 1);
    assert.equal(Date.parse(a.firstAt), Date.parse("2026-12-01T01:00:00Z"));
    store.record(msg("three", "alice@other.example"), [self]);
    assert.equal(store.list({}).totalCount, 2);
  } finally {
    db.close();
  }
});
test("drafts, system messages, owned addresses and spam are not new customers", () => {
  const { db, store } = setup();
  try {
    for (const m of [
      msg("d", self, "draft@example.net", "draft"),
      msg("s", "spam@example.net", self, "spam"),
      msg("o", self, self),
      msg("n", "noreply@example.org"),
    ])
      store.record(m, [self]);
    store.record(
      { ...msg("a"), raw_headers: "Auto-Submitted: auto-generated" },
      [self],
    );
    assert.equal(store.list({}).totalCount, 0);
  } finally {
    db.close();
  }
});
test("manual metadata survives rediscovery and stale changes fail without overwriting", () => {
  const { db, store } = setup();
  try {
    store.record(msg("one"), [self]);
    let a = store.get("alice@example.net");
    assert.equal(
      store.save(
        { ...a, name: "Alice", notes: "Manual", tags: ["VIP"], hidden: true },
        a.revision,
      ).ok,
      true,
    );
    store.record(msg("two"), [self]);
    a = store.get(a.email);
    assert.equal(a.name, "Alice");
    assert.equal(a.notes, "Manual");
    assert.equal(a.hidden, true);
    assert.equal(store.list({}).totalCount, 0);
    assert.equal(store.list({ view: "hidden" }).totalCount, 1);
    assert.equal(store.save({ ...a, notes: "stale" }, 0).ok, false);
    assert.equal(store.get(a.email).notes, "Manual");
  } finally {
    db.close();
  }
});
test("collection switch, manual creation and paginated backfill preserve privacy and exact history", () => {
  const { db, store } = setup();
  try {
    const insert = db.prepare(
      "INSERT INTO emails(id,sender,recipient,date,folder_id,direction,subject,body) VALUES (?,?,?,?,?,?,?,?)",
    );
    insert.run(
      "a",
      "alice@example.net",
      self,
      "2026-12-01T01:00:00Z",
      "inbox",
      "incoming",
      "Same subject",
      "A",
    );
    insert.run(
      "b",
      "bob@example.net",
      self,
      "2026-12-01T02:00:00Z",
      "inbox",
      "incoming",
      "Same subject",
      "B",
    );
    store.setCollect(false);
    store.sync([self], 1);
    assert.equal(store.list({}).totalCount, 0);
    assert.equal(
      store.save({ email: "alice@example.net", name: "Known" }, 0).ok,
      true,
    );
    let page = store.sync([self], 1);
    while (page.more) page = store.sync([self], 1);
    assert.equal(store.history("alice@example.net", {}).totalCount, 1);
    assert.equal(store.history("alice@example.net", {}).emails[0].id, "a");
    assert.equal(store.list({}).totalCount, 1);
    store.setCollect(true);
    page = store.sync([self], 100);
    assert.equal(store.list({}).totalCount, 2);
    assert.equal(store.get("alice@example.net").name, "Known");
  } finally {
    db.close();
  }
});
test("explicit multi-address grouping preserves separate profiles and deduplicates history", () => {
  const { db, store } = setup();
  try {
    store.record(msg("a"), [self]);
    store.record(msg("b", "alice@other.example"), [self]);
    const a = store.get("alice@example.net"),
      b = store.get("alice@other.example");
    assert.equal(store.group([a, b]).ok, true);
    assert.equal(store.get(a.email).personId, store.get(b.email).personId);
    assert.equal(store.get(a.email).email, a.email);
  } finally {
    db.close();
  }
});

test("valid manual auto-submitted marker, CC/BCC, unknown dates and imports preserve metadata", () => {
  const { db, store } = setup();
  try {
    store.record(
      { ...msg("in"), raw_headers: "Auto-Submitted: no", date: "not a date" },
      [self],
    );
    assert.equal(store.get("alice@example.net").firstAt, null);
    store.record(
      {
        ...msg("out", self, "alice@example.net", "sent"),
        cc: "Alice <alice@example.net>, bob@example.net",
        bcc: "carol@example.net",
      },
      [self],
    );
    assert.equal(store.get("alice@example.net").outboundCount, 1);
    assert.equal(store.list({}).totalCount, 3);
    const a = store.get("alice@example.net");
    store.save({ email: a.email, notes: "Keep", hidden: true }, a.revision);
    const imported = store.import([
      { email: a.email, notes: "Overwrite", tags: ["VIP"] },
      { email: "bad" },
      { email: "new@example.org", name: "New" },
    ]);
    assert.deepEqual(
      imported.map((r) => r.ok),
      [true, false, true],
    );
    assert.equal(store.get(a.email).notes, "Keep");
    assert.equal(store.get(a.email).hidden, true);
    assert.deepEqual(store.get(a.email).tags, ["VIP"]);
  } finally {
    db.close();
  }
});

test("historical spam and trash never create customers but remain available for a real contact", () => {
  const { db, store } = setup();
  try {
    const insert = db.prepare(
      "INSERT INTO emails(id,sender,recipient,date,folder_id,direction,subject,body)VALUES(?,?,?,?,?,?,?,?)",
    );
    insert.run(
      "old-spam",
      "alice@example.net",
      self,
      "2026-11-01",
      "spam",
      "incoming",
      "Same",
      "Spam",
    );
    insert.run(
      "old-trash",
      "alice@example.net",
      self,
      "2026-11-02",
      "trash",
      "incoming",
      "Same",
      "Trash",
    );
    insert.run(
      "legitimate",
      "alice@example.net",
      self,
      "2026-12-01",
      "inbox",
      "incoming",
      "Hello",
      "Hi",
    );
    store.sync([self], 1);
    assert.equal(store.list({}).totalCount, 0);
    store.sync([self], 100);
    assert.equal(store.list({}).totalCount, 1);
    assert.equal(store.history("alice@example.net", {}).totalCount, 1);
    assert.equal(
      store.history("alice@example.net", { includeRemoved: true }).totalCount,
      3,
    );
  } finally {
    db.close();
  }
});

test("production JSON header arrays exclude auto-submitted and list mail", () => {
  const { db, store } = setup();
  try {
    for (const headers of [
      [{ key: "Auto-Submitted", value: "auto-replied" }],
      [{ key: "List-ID", value: "list.example.net" }],
      [{ key: "Precedence", value: "bulk" }],
    ])
      store.record(
        {
          ...msg(JSON.stringify(headers)),
          raw_headers: JSON.stringify(headers),
        },
        [self],
      );
    assert.equal(store.list({}).totalCount, 0);
    store.record(
      {
        ...msg("human"),
        raw_headers: JSON.stringify([{ key: "Auto-Submitted", value: "no" }]),
      },
      [self],
    );
    assert.equal(store.list({}).totalCount, 1);
  } finally {
    db.close();
  }
});

test("failed live indexing rewinds the cursor and recovers a reused SQLite rowid", () => {
  const { db, store } = setup();
  try {
    const insert = db.prepare(
      "INSERT INTO emails(id,sender,recipient,date,folder_id,direction,subject,body)VALUES(?,?,?,?,?,?,?,?)",
    );
    insert.run(
      "old",
      "old@example.net",
      self,
      "2026-12-01",
      "inbox",
      "incoming",
      "old",
      "",
    );
    store.sync([self], 100);
    assert.equal(store.settings().cursor, 1);
    db.exec("DELETE FROM emails WHERE id='old'");
    insert.run(
      "reused",
      "new@example.net",
      self,
      "2026-12-02",
      "inbox",
      "incoming",
      "new",
      "",
    );
    db.exec(
      "CREATE TRIGGER fail_contact BEFORE INSERT ON contact_profiles BEGIN SELECT RAISE(ABORT,'Synthetic index failure'); END",
    );
    assert.throws(() => store.record(msg("reused", "new@example.net"), [self]));
    assert.equal(store.settings().cursor, 0);
    db.exec("DROP TRIGGER fail_contact");
    store.sync([self], 100);
    assert.equal(store.get("new@example.net").inboundCount, 1);
  } finally {
    db.close();
  }
});
