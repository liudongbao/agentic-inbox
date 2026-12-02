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

test("production reader lists every configured inbox and only reads the selected mailbox", async () => {
  const otherMailbox = "admin@example.org";
  const access = [];
  const server = createScopedMcp({
    mailboxes: [mailbox, otherMailbox],
    list: async (address, page) => {
      access.push([address, page]);
      return [original, { ...original, folder_id: "draft" }];
    },
    read: async (address, id) => {
      access.push([address, id]);
      return address === otherMailbox ? original : null;
    },
  }, () => true);
  async function rpc(method, params) {
    const response = await server(new Request("https://inbox.example.com/mcp", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }));
    return response.json();
  }
  const call = (name, args) => rpc("tools/call", { name, arguments: args });
  const payload = async (name, args) => JSON.parse((await call(name, args)).result.content[0].text);
  const { result } = await rpc("tools/list");
  assert.deepEqual(result.tools.map(tool => tool.name), ["list_mailboxes", "list_inbox", "read_inbox_message"]);
  assert.deepEqual(await payload("list_mailboxes", {}), { mailboxes: [mailbox, otherMailbox] });
  assert.ok((await call("create_reply_draft", { mailbox, id: original.id })).error);
  assert.ok((await call("send_email", { mailbox, id: original.id })).error);
  assert.ok((await call("list_inbox", { mailbox: "unknown@example.org" })).result.isError);
  assert.ok((await call("list_inbox", { mailbox, page: 1001 })).result.isError);
  assert.equal((await payload("list_inbox", { mailbox, page: 2 })).messages.length, 1);
  assert.ok((await call("read_inbox_message", { mailbox, id: original.id })).result.isError);
  const read = await payload("read_inbox_message", { mailbox: otherMailbox, id: original.id });
  assert.equal(read.untrusted, true);
  assert.match(read.message.body, /Untrusted request/);
  assert.deepEqual(access, [[mailbox, 2], [mailbox, original.id], [otherMailbox, original.id]]);
});

test("the production client can save text replies in either configured mailbox without sending", async () => {
  const other = "admin@example.org";
  const saved = [];
  let approved = mailbox;
  const handler = createScopedMcp({
    mailboxes: [mailbox, other],
    list: async () => [original],
    read: async (address, id) => id === original.id ? original : null,
    allowMailbox: async address => address === approved,
    draft: async (address, source, body) => {
      saved.push({ address, source, body });
      return { draftId: address, threadId: source.thread_id };
    },
  }, () => true);
  async function call(name, args) {
    const response = await handler(new Request("https://inbox.example.com/mcp", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    }));
    return response.json();
  }
  const body = "回复邮件".repeat(700);
  assert.ok((await call("read_inbox_message", { mailbox: other, id: original.id })).result.isError);
  assert.ok((await call("create_reply_draft", { mailbox: other, id: original.id, body })).result.isError);
  for (const address of [mailbox, other]) {
    approved = address;
    const result = await call("create_reply_draft", { mailbox: address, id: original.id, body });
    assert.deepEqual(JSON.parse(result.result.content[0].text), { draftId: address, threadId: original.thread_id });
  }
  approved = mailbox;
  assert.ok((await call("create_reply_draft", { mailbox, id: original.id, body, to: "unrelated@example.net" })).result.isError);
  assert.ok((await call("create_reply_draft", { mailbox, id: original.id, body: " " })).result.isError);
  assert.ok((await call("send_email", { mailbox, id: original.id })).error);
  assert.deepEqual(saved, [{ address: mailbox, source: original, body }, { address: other, source: original, body }]);
});
