import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { unstable_startWorker } from "./node_modules/wrangler/wrangler-dist/cli.js";

const stateRoot = join(dirname(fileURLToPath(import.meta.url)), ".wrangler");
mkdirSync(stateRoot, { recursive: true });
const folder = mkdtempSync(join(stateRoot, "restore-run-"));
const config = join(folder, "wrangler.json");
writeFileSync(config, JSON.stringify({
 name: "mailbox-restore-isolated",
 main: "../../test-support/mailbox-restore-worker.ts",
 compatibility_date: "2025-11-28",
 compatibility_flags: ["nodejs_compat"],
 workers_dev: false,
 vars: { EMAIL_ADDRESSES: ["contact@backup.example"] },
 r2_buckets: [{ binding: "BUCKET", bucket_name: "restore-local-only", remote: false }],
 durable_objects: { bindings: [{ name: "MAILBOX", class_name: "MailboxDO" }] },
 migrations: [{ tag: "v1", new_sqlite_classes: ["MailboxDO"] }],
}));
const start = async (state) => await unstable_startWorker({ config, dev: { persist: state } });
const inspect = async (worker) => await worker.fetch("http://localhost/inspect");
const source = join(folder, "source");
const restored = join(folder, "restored");
const empty = await start(join(folder, "empty"));
try { assert.equal((await inspect(empty)).status, 404); }
finally { await empty.dispose(); }
let expected;
const live = await start(source);
try {
 assert.equal((await live.fetch("http://localhost/seed", { method: "POST" })).status, 204);
 expected = await (await inspect(live)).json();
 assert.deepEqual(expected.attachment.bytes, [0, 255, 128, 32, 10]);
 assert.equal(expected.unread, 1);
 assert.equal(expected.messageId, "restore-fixture@example.net");
} finally { await live.dispose(); }
cpSync(source, restored, { recursive: true, errorOnExist: true, force: false });
const recovery = await start(restored);
try {
 const response = await inspect(recovery);
 assert.equal(response.status, 200);
 assert.deepEqual(await response.json(), expected);
 console.log(JSON.stringify({ restored: true, store: "local SQLite and R2", messageAndThreadMatch: true,
  unreadMatch: true, fileBytesMatch: true, bytes: expected.attachment.bytes.length }));
} finally { await recovery.dispose(); }
