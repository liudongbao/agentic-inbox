import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { applyDefinitionChange } from "./workers/lib/definition-bulk";
const setup = () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`PRAGMA foreign_keys=ON;
CREATE TABLE mail_labels(id TEXT PRIMARY KEY,name TEXT COLLATE NOCASE);
CREATE TABLE mail_rules(id TEXT PRIMARY KEY,domain TEXT,subject TEXT,label_id TEXT REFERENCES mail_labels(id) ON DELETE RESTRICT,segment TEXT,enabled INTEGER);
CREATE TABLE mail_label_assignments(label_id TEXT REFERENCES mail_labels(id) ON DELETE CASCADE,email_id TEXT);
CREATE TABLE reply_templates(id TEXT PRIMARY KEY,name TEXT,body TEXT);
INSERT INTO mail_labels VALUES('label','Important');INSERT INTO mail_label_assignments VALUES('label','mail');
INSERT INTO mail_rules VALUES('rule','example.net','','label',NULL,1);
INSERT INTO reply_templates VALUES('template','Answer','Original');`);
  return {
    db,
    sql: {
      exec(q: string, ...args: (string | number | null)[]) {
        return { toArray: () => db.prepare(q).all(...args) };
      },
    },
  };
};
test("stale snapshots never delete or alter a changed rule/template", () => {
  const { db, sql } = setup();
  try {
    assert.equal(
      applyDefinitionChange(sql, {
        kind: "templates",
        action: "delete",
        expected: { id: "template", name: "Answer", body: "Old" },
      }),
      "changed",
    );
    assert.equal(
      db.prepare("SELECT body FROM reply_templates").get()?.body,
      "Original",
    );
    assert.equal(
      applyDefinitionChange(sql, {
        kind: "rules",
        action: "disable",
        expected: {
          id: "rule",
          domain: "example.net",
          subject: "",
          labelId: "label",
          segment: null,
          enabled: false,
        },
      }),
      "changed",
    );
    assert.equal(
      db.prepare("SELECT enabled FROM mail_rules").get()?.enabled,
      1,
    );
  } finally {
    db.close();
  }
});
test("referenced labels are protected, then selected deletion removes assignments but no mail", () => {
  const { db, sql } = setup();
  try {
    assert.equal(
      applyDefinitionChange(sql, {
        kind: "labels",
        action: "delete",
        expected: { id: "label", name: "Important" },
      }),
      "referenced",
    );
    assert.equal(
      applyDefinitionChange(sql, {
        kind: "rules",
        action: "delete",
        expected: {
          id: "rule",
          domain: "example.net",
          subject: "",
          labelId: "label",
          segment: null,
          enabled: true,
        },
      }),
      "ok",
    );
    assert.equal(
      applyDefinitionChange(sql, {
        kind: "labels",
        action: "delete",
        expected: { id: "label", name: "Important" },
      }),
      "ok",
    );
    assert.equal(
      db.prepare("SELECT count(*) n FROM mail_label_assignments").get()?.n,
      0,
    );
    assert.equal(
      applyDefinitionChange(sql, {
        kind: "labels",
        action: "delete",
        expected: { id: "label", name: "Important" },
      }),
      "missing",
    );
  } finally {
    db.close();
  }
});
test("same definition IDs in another mailbox stay isolated", () => {
  const a = setup(),
    b = setup();
  try {
    assert.equal(
      applyDefinitionChange(a.sql, {
        kind: "templates",
        action: "delete",
        expected: { id: "template", name: "Answer", body: "Original" },
      }),
      "ok",
    );
    assert.equal(
      b.db.prepare("SELECT count(*) n FROM reply_templates").get()?.n,
      1,
    );
  } finally {
    a.db.close();
    b.db.close();
  }
});

test("a case-only concurrent rename is a changed snapshot under the real NOCASE schema", () => {
  const { db, sql } = setup();
  try {
    db.exec("DELETE FROM mail_rules");
    db.exec("UPDATE mail_labels SET name='important' WHERE id='label'");
    assert.equal(
      applyDefinitionChange(sql, {
        kind: "labels",
        action: "delete",
        expected: { id: "label", name: "Important" },
      }),
      "changed",
    );
    assert.equal(
      db.prepare("SELECT name FROM mail_labels").get()?.name,
      "important",
    );
  } finally {
    db.close();
  }
});
