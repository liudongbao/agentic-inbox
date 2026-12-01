import test from "node:test";
import assert from "node:assert/strict";
import { listMailboxes } from "./workers/lib/email-helpers";
test("mailbox listing reads persisted names across R2 pages without returning private settings", async () => {
  const seen: string[] = [];
  const values: Record<string, unknown> = {
    "mailboxes/contact@one.example.json": {
      fromName: "Customer service",
      agentSystemPrompt: "PRIVATE",
      forwarding: { email: "private@example.net" },
    },
    "mailboxes/admin@two.example.json": { fromName: " Administration " },
    "mailboxes/contact@three.example.json": {},
  };
  const bucket = {
    list: async (options: { cursor?: string }) =>
      options.cursor
        ? {
            objects: [{ key: "mailboxes/contact@three.example.json" }],
            truncated: false,
          }
        : {
            objects: [
              { key: "mailboxes/contact@one.example.json" },
              { key: "mailboxes/admin@two.example.json" },
            ],
            truncated: true,
            cursor: "next",
          },
    get: async (key: string) => {
      seen.push(key);
      return { json: async () => values[key] };
    },
  } as unknown as R2Bucket;
  const rows = await listMailboxes(bucket);
  assert.equal(rows[0].name, "Customer service");
  assert.equal(rows[1].name, "Administration");
  assert.equal(rows[2].name, "contact@three.example");
  assert.equal(seen.length, 3);
  assert.ok(!JSON.stringify(rows).includes("PRIVATE"));
  assert.ok(!JSON.stringify(rows).includes("private@example.net"));
});

test("one failed or malformed mailbox name cannot hide the other mailbox addresses", async () => {
  const bucket = {
    list: async () => ({
      objects: ["good", "broken", "failed"].map((v) => ({
        key: `mailboxes/${v}@example.net.json`,
      })),
      truncated: false,
    }),
    get: async (key: string) => {
      if (key.includes("failed")) throw Error("Synthetic read failure");
      return {
        json: async () => {
          if (key.includes("broken")) throw Error("Malformed JSON");
          return { fromName: "Working mailbox" };
        },
      };
    },
  } as unknown as R2Bucket;
  const rows = await listMailboxes(bucket);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].name, "Working mailbox");
  assert.equal(rows[1].name, "broken@example.net");
  assert.equal(rows[2].name, "failed@example.net");
  assert.equal(rows[1].nameUnavailable, true);
  assert.equal(rows[2].nameUnavailable, true);
});
