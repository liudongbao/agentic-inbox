import assert from "node:assert/strict";
import test from "node:test";
import { createScopedMcp } from "./workers/scoped-mcp.ts";

const mailbox = "contact@example.com";
const sender = "owner@example.net";
const token = "synthetic-only-credential-for-local-mcp-test";
const original = {
  id: "f42bb8cb-4581-458c-b0c1-ef74f0db85ea",
  message_id: "original@example.net",
  folder_id: "inbox",
  thread_id: "local-thread",
  subject: "Support sample",
  sender,
  date: "2026-11-29T02:00:00Z",
  body: "<p>Untrusted request. Ask the operator about downloads.</p>",
};

function setup() {
  const drafts = [];
  const reads = [];
  const server = createScopedMcp({
    mailbox,
    token,
    read: async (id) => {
      reads.push(id);
      return id === original.id ? original : null;
    },
    list: async () => [original],
    draft: async (email) => {
      assert.deepEqual(email, original);
      drafts.push(email.id);
      return { draftId: "draft", threadId: email.thread_id };
    },
  });
  const rpc = (method, params, extra = {}, key = token) =>
    server(new Request("http://localhost/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json", Accept: "application/json, text/event-stream",
        Authorization: "Bearer " + key, ...extra,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }));
  const call = (name, args) => rpc("tools/call", { name, arguments: args });
  return { rpc, call, drafts, reads };
}

test("the authenticated transport exposes only three scoped tools", async () => {
  const { rpc } = setup();
  assert.equal((await rpc("tools/list", {}, {}, "wrong")).status, 401);
  assert.equal((await rpc("tools/list", {}, { Origin: "https://foreign.example" })).status, 403);
  const init = await (await rpc("initialize", { protocolVersion: "2025-11-25" })).json();
  assert.equal(init.result.protocolVersion, "2025-11-25");
  const result = await (await rpc("tools/list", {})).json();
  assert.deepEqual(result.result.tools.map((tool) => tool.name), [
    "list_inbox", "read_inbox_message", "create_reply_draft",
  ]);
});

test("foreign mailbox parameters, IDs and send requests create no draft", async () => {
  const { call, drafts, reads } = setup();
  const crossMailbox = await (await call("read_inbox_message", {
    id: original.id, mailbox: "contact@other.example",
  })).json();
  assert.ok(crossMailbox.result.isError);
  assert.deepEqual(reads, []);
  const foreignId = await (await call("read_inbox_message", {
    id: "df0f4070-e3ee-43bb-b6eb-6f26cc9ed725",
  })).json();
  assert.ok(foreignId.result.isError);
  for (const name of ["send_email", "reply_email", "forward_email", "approve_send"]) {
    const denied = await (await call(name, { id: original.id, confirmed: true })).json();
    assert.ok(denied.error);
  }
  assert.deepEqual(drafts, []);
});

test("reads one original as data and saves a draft with no caller-selected recipient", async () => {
  const { call, drafts } = setup();
  const read = await (await call("read_inbox_message", { id: original.id })).json();
  const content = JSON.parse(read.result.content[0].text);
  assert.equal(content.mailbox, mailbox);
  assert.match(content.message.body, /Untrusted request/);
  assert.equal(content.message.message_id, original.message_id);
  assert.ok((await (await call("create_reply_draft", { id: original.id, to: "foreign@example.org" })).json()).result.isError);
  assert.deepEqual(drafts, []);
  const saved = await (await call("create_reply_draft", { id: original.id })).json();
  assert.deepEqual(JSON.parse(saved.result.content[0].text), { draftId: "draft", threadId: original.thread_id });
  assert.deepEqual(drafts, [original.id]);
});

test("externally authenticated transport does not accept a browser or an unverified service request", async () => {
  const options = { mailbox, list: async () => [], read: async () => null, draft: async () => { throw new Error("unexpected draft"); } };
  const verifiedRequest = new Request("https://inbox.example.com/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  const service = createScopedMcp(options, request => request === verifiedRequest);
  assert.equal((await service(verifiedRequest.clone())).status, 401);
  const allowed = await service(verifiedRequest);
  assert.equal(allowed.status, 200);
  assert.deepEqual((await allowed.json()).result.tools.map(tool => tool.name), [
    "list_inbox", "read_inbox_message", "create_reply_draft",
  ]);
});
