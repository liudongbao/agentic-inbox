import test from "node:test";
import assert from "node:assert/strict";
import {
  contactsCsv,
  parseContactCsv,
  contactsVcard,
} from "./shared/contact-portability";
test("CSV protects formulas and roundtrips quotes, unicode, multiline notes and exact plus addresses", () => {
  const rows = [
    {
      email: "alice+sales@example.net",
      name: "=SUM(1,2)",
      company: '中文 "Team"',
      notes: "One\nTwo, three",
      tags: ["VIP", "客户"],
    },
  ];
  const csv = contactsCsv(rows);
  assert.ok(csv.includes("'=SUM"));
  assert.deepEqual(parseContactCsv(csv), rows);
  assert.throws(() => parseContactCsv("email,name\ninvalid,A"));
  assert.throws(() => parseContactCsv('email,name\na@example.net,"unclosed'));
});
test("CSV limits and vCard escaping prevent malformed import and injected properties", () => {
  assert.throws(() =>
    parseContactCsv("email\n" + "a@example.net\n".repeat(501)),
  );
  const card = contactsVcard([
    {
      email: "a@example.net",
      name: "A\nEMAIL:other@example.net",
      notes: "x;y,z",
    },
  ]);
  assert.ok(card.includes("FN:A\\nEMAIL:other@example.net"));
  assert.ok(card.includes("NOTE:x\\;y\\,z"));
});

test("vCard escapes bare carriage returns and CSV prefixes whitespace formulas", () => {
  assert.ok(
    !contactsVcard([
      { email: "a@example.net", notes: "x\rEMAIL:bad@example.net" },
    ]).includes("x\rEMAIL"),
  );
  assert.ok(
    contactsCsv([{ email: "a@example.net", name: "  =1+1" }]).includes(
      "'  =1+1",
    ),
  );
});

test("CSV roundtrip preserves literal separators and whitespace-prefixed formula strings", () => {
  const rows = [
    {
      email: "a@example.net",
      name: "  =1+1",
      company: "",
      notes: "",
      tags: ["A|B", "C\\D"],
    },
  ];
  assert.deepEqual(parseContactCsv(contactsCsv(rows)), rows);
  assert.ok(contactsVcard(rows).includes("\r\nN:;;;;\r\n"));
});
