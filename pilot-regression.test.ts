import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import PostalMime from "postal-mime";
import { app, receiveEmail } from "./workers/index";
import { sendFromInbox } from "./workers/email-sender";
import { classifyCustomer, configuredAutomation, isBusinessTime, runInboxAutomation, shouldAutoReply } from "./workers/inbox-automation";
import { parseSearchQuery } from "./app/lib/search-parser";
import type { Env } from "./workers/types";

const mailbox = "test@mail-pilot.example.com";
const external = "sender@example.net";

test("customer classification only uses exact configured sender domains", () => {
	const policy = { businessDomains: ["company.example"], personalDomains: ["gmail.com"] };
	assert.equal(classifyCustomer("SALES@COMPANY.EXAMPLE", policy), "business");
	assert.equal(classifyCustomer("buyer@gmail.com", policy), "personal");
	assert.equal(classifyCustomer("buyer@notcompany.example", policy), null);
	assert.equal(classifyCustomer("buyer@sub.company.example", policy), null);
});

test("weekday automation follows Shanghai business hours across local day boundaries", () => {
	assert.equal(isBusinessTime(new Date("2026-11-30T01:00:00Z")), true);
	assert.equal(isBusinessTime(new Date("2026-11-30T09:59:59Z")), true);
	assert.equal(isBusinessTime(new Date("2026-11-30T10:00:00Z")), false);
	assert.equal(isBusinessTime(new Date("2026-11-29T02:00:00Z")), false);
});

test("off-hours acknowledgement skips bots, lists, existing replies, and mismatched envelope senders", () => {
	const direct = { mailbox: "contact@example.com", sender: "person@example.net", envelope: "person@example.net", subject: "Help", headers: new Headers(), threaded: false };
	assert.equal(shouldAutoReply(direct), true);
	for (const changed of [
		{ envelope: "bounce@example.net" }, { threaded: true }, { sender: "no-reply@example.net", envelope: "no-reply@example.net" },
		{ headers: new Headers({ "Auto-Submitted": "auto-replied" }) },
		{ headers: new Headers({ "List-Id": "<list.example.net>" }) },
		{ headers: new Headers({ "X-Auto-Response-Suppress": "OOF" }) },
	]) assert.equal(shouldAutoReply({ ...direct, ...changed }), false);
});

const createAutomationStore = () => {
	const outcomes = new Map<string, boolean | null>();
	const drafts: Array<Record<string, unknown>> = [];
	const store = {
		claimInboxAutomation: async (key: string) => {
			if (outcomes.has(key)) return false;
			outcomes.set(key, null);
			return true;
		},
		finishInboxAutomation: async (key: string, success: boolean) => { outcomes.set(key, success); },
		createEmail: async (folder: string, email: Record<string, unknown>) => { drafts.push({ ...email, folder }); },
	};
	return { outcomes, drafts, store };
};

function automationArrival(receivedAt: string) {
	return { mailbox, id: "stored-mail", threadId: "mail-thread", originalId: "smtp-id@example.net",
		sender: external, envelope: external, subject: "Hello", headers: new Headers(), threaded: false,
		plain: "Private customer body", receivedAt: new Date(receivedAt) };
}

test("Feishu private notice omits sender, subject and body, and off-hours reply is deduplicated", async (t) => {
	const { store, drafts, outcomes } = createAutomationStore();
	const data = automationArrival("2026-11-29T04:00:00Z");
	const policy = configuredAutomation({ [mailbox]: { notifyFeishu: true, offHoursReply: "已收到，工作日内回复。", workdayDraft: true } }, mailbox)!;
	const requests: Array<{ url: string; body: string }> = [];
	t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
		requests.push({ url, body: String(init.body) });
		return url.includes("tenant_access_token") ? Response.json({ code: 0, tenant_access_token: "test-token", expire: 3600 }) : Response.json({ code: 0 });
	});
	const env = { FEISHU_INBOX_APP_ID: "test-automation-app", FEISHU_INBOX_APP_SECRET: "test-key", FEISHU_INBOX_OWNER_OPEN_ID: "ou_testOwner" } as Env;
	const replies: EmailReplyMessageBuilder[] = [];
	const reply = async (message: EmailReplyMessageBuilder) => { replies.push(message); return { messageId: "<test@example.com>" }; };
	await runInboxAutomation(env, store, policy, data, reply);
	await runInboxAutomation(env, store, policy, { ...data, id: "repeat" }, reply);
	assert.equal(requests.length, 2);
	assert.match(requests[1].url, /receive_id_type=open_id/);
	const notice = JSON.parse(requests[1].body);
	assert.equal(notice.receive_id, "ou_testOwner");
	assert.doesNotMatch(notice.content, /Private customer body|sender@example\.net|Hello/);
	assert.equal(replies.length, 1);
	assert.equal(replies[0].headers?.["Auto-Submitted"], "auto-replied");
	assert.equal(drafts.length, 0);
	assert.deepEqual([...outcomes.values()], [true, true]);
});

test("working-hours AI creates only one escaped human-review draft in the original thread", async () => {
	const { store, drafts } = createAutomationStore();
	const data = automationArrival("2026-11-30T02:00:00Z");
	const policy = configuredAutomation({ [mailbox]: { offHoursReply: "已收到，工作日内回复。", workdayDraft: true } }, mailbox)!;
	const env = { AI: { run: async () => ({ response: "<b>Review this draft</b>" }) } } as unknown as Env;
	const reply = async () => { assert.fail("this flow must never send"); };
	await runInboxAutomation(env, store, policy, data, reply);
	await runInboxAutomation(env, store, policy, data, reply);
	assert.equal(drafts.length, 1);
	assert.equal(drafts[0].folder, "draft");
	assert.equal(drafts[0].thread_id, "mail-thread");
	assert.equal(drafts[0].in_reply_to, "smtp-id@example.net");
	assert.match(String(drafts[0].body), /&lt;b&gt;/);
	assert.equal(parseSearchQuery("in:inbox segment:business").customer_segment, "business");
});

test("off-hours live pilot only replies to matching test mail before expiry and deduplicates the day", async () => {
	const { store, outcomes } = createAutomationStore();
	const data = { ...automationArrival("2026-11-29T04:00:00Z"), subject: "[AIGOV-REPLY-TEST] one" };
	const policy = configuredAutomation({ [mailbox]: { offHoursReplyPilot: {
		sender: external, subjectPrefix: "[AIGOV-REPLY-TEST] ", expiresAt: "2026-11-29T05:00:00.000Z", text: "Received your test.",
	} } }, mailbox)!;
	const replies: EmailReplyMessageBuilder[] = [];
	const reply = async (message: EmailReplyMessageBuilder) => { replies.push(message); return { messageId: "<test@example.com>" }; };
	const env = {} as Env;
	for (const wrong of [
		{ sender: "other@example.net", envelope: "other@example.net" },
		{ subject: "[AIGOV-REPLY-TEST]spoof" },
		{ subject: "Help from the test account" },
		{ receivedAt: new Date("2026-11-29T05:00:00Z") },
	]) await runInboxAutomation(env, store, policy, { ...data, ...wrong }, reply);
	assert.equal(replies.length, 0);
	assert.equal(outcomes.size, 0);
	await runInboxAutomation(env, store, policy, data, reply);
	await runInboxAutomation(env, store, policy, { ...data, originalId: "other-id@example.net", subject: "[AIGOV-REPLY-TEST] two" }, reply);
	assert.equal(replies.length, 1);
	assert.equal(replies[0].text, "Received your test.");
});

test("a fast Feishu failure leaves the inbound copy, off-hours reply and forwarding intact", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-29T04:00:00Z") });
	t.mock.method(console, "error", () => {});
	const { store, outcomes, drafts } = createAutomationStore();
	const raw = new Blob([[`From: ${external}`, `To: ${mailbox}`, "Subject: Need support", "Message-ID: <support@example.net>", "", "Please help"].join("\r\n")]);
	const sent: string[] = [];
	const env = {
		EMAIL_ADDRESSES: [mailbox],
		INBOX_AUTOMATION: { [mailbox]: { notifyFeishu: true, offHoursReply: "We received your message." } },
		INBOUND_FORWARD_TO: "owner@example.com",
		BUCKET: { head: async () => ({}) },
		MAILBOX: { idFromName: (name: string) => name, get: () => ({ ...store, findThreadBySubject: async () => null }) },
	} as unknown as Env;
	await receiveEmail({ to: mailbox, from: external, raw: raw.stream(), rawSize: raw.size, headers: new Headers(),
		setReject: () => assert.fail("unexpected reject"),
		reply: async () => { assert.equal(drafts[0].folder, "inbox"); sent.push("reply"); return { messageId: "<ack@example.com>" }; },
		forward: async () => { sent.push("forward"); return { messageId: "<fwd@example.com>" }; },
	}, env);
	assert.deepEqual(sent, ["reply", "forward"]);
	assert.equal(drafts.length, 1);
	assert.deepEqual([...outcomes.values()], [false, true]);
});

test("inbound automatic reply releases the original email stream before invoking Cloudflare", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-29T04:00:00Z") });
	const { store, outcomes } = createAutomationStore();
	const raw = new Blob([[`From: ${external}`, `To: ${mailbox}`, "Subject: Help", "Message-ID: <ack-source@example.net>", "", "Please help"].join("\r\n")]);
	const stream = raw.stream();
	let calledWithUnlockedStream = false;
	const reply = async function (this: { raw: ReadableStream }) {
		calledWithUnlockedStream = !stream.locked && this.raw === stream;
		return { messageId: "<ack@example.com>" };
	};
	Object.defineProperty(reply, "bind", { value: () => { throw new Error("RPC cannot bind the full email event"); } });
	const env = {
		EMAIL_ADDRESSES: [mailbox],
		INBOX_AUTOMATION: { [mailbox]: { offHoursReply: "We received your message." } },
		BUCKET: { head: async () => ({}) },
		MAILBOX: { idFromName: (name: string) => name, get: () => ({ ...store, findThreadBySubject: async () => null }) },
	} as unknown as Env;
	await receiveEmail({ to: mailbox, from: external, raw: stream, rawSize: raw.size, headers: new Headers(), reply,
		setReject: () => assert.fail("unexpected reject"), forward: async () => assert.fail("unexpected forward") }, env);
	assert.equal(calledWithUnlockedStream, true);
	assert.deepEqual([...outcomes.values()], [true]);
});

test("send rate windows compare ISO and legacy timestamps chronologically", () => {
	const source = readFileSync("workers/durableObject/index.ts", "utf8");
	const rateLimit = source.split("async checkSendRateLimit()")[1].split("async createEmail(")[0];
	const queries = [...rateLimit.matchAll(/`(SELECT COUNT\(\*\) as cnt[\s\S]*?)`/g)];
	assert.equal(queries.length, 2);

	const db = new DatabaseSync(":memory:");
	try {
		db.exec("CREATE TABLE emails (folder_id TEXT, date TEXT)");
		const insert = db.prepare("INSERT INTO emails VALUES (?, ?)");
		insert.run("sent", "2026-11-28T10:59:59.999Z");
		insert.run("sent", "2026-11-27T11:59:59.999Z");
		insert.run("sent", "2026-11-28T11:00:00.000Z");
		insert.run("sent", "2026-11-28 11:30:00");
		insert.run("inbox", "2026-11-28T11:59:00.000Z");
		const counts = queries.map(([, query]) =>
			db.prepare(query.replace("'now'", "'2026-11-28T12:00:00.000Z'")).get({ 1: "sent" })?.cnt,
		);
		assert.deepEqual(counts, [2, 3]);
	} finally {
		db.close();
	}
});

test("saves and restores an attachment when replacing a draft", async () => {
	const files = new Map<string, Uint8Array>();
	const drafts = new Map<string, Record<string, unknown>>();
	const stub = {
		getEmail: async (id: string) => drafts.get(id) ?? null,
		createEmail: async (folder: string, email: Record<string, unknown>, attachments: unknown[]) => {
			drafts.set(String(email.id), { ...email, folder_id: folder, attachments });
		},
		deleteEmail: async (id: string) => {
			const draft = drafts.get(id);
			drafts.delete(id);
			return draft?.attachments ?? null;
		},
	};
	const env = {
		BUCKET: {
			head: async () => true,
			put: async (key: string, body: Uint8Array) => files.set(key, body),
			delete: async (keys: string[]) => keys.forEach((key) => files.delete(key)),
		},
		MAILBOX: { idFromName: (id: string) => id, get: () => stub },
	};
	const attachment = { filename: "fixture.json", type: "application/json", disposition: "attachment", content: "e30=" };
	const save = async (draftId?: string) => {
		const response = await Reflect.apply(app.request, app, [
			`/api/v1/mailboxes/${mailbox}/drafts`,
			{ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
				subject: "Draft with attachment", body: "Draft body", attachments: [attachment], draft_id: draftId,
			}) },
			env,
		]);
		assert.equal(response.status, 201);
		return response.json();
	};
	const first = await save();
	assert.equal(first.attachments[0].filename, "fixture.json");
	const second = await save(first.id);
	assert.equal(drafts.has(first.id), false);
	assert.equal(second.attachments[0].size, 2);
	assert.deepEqual(Array.from(files.keys()), [`attachments/${second.id}/${second.attachments[0].id}/fixture.json`]);
});

test("downloads a Unicode-named attachment only from its owning message", async () => {
	const env = {
		BUCKET: { head: async () => true, get: async () => ({ body: "{}" }) },
		MAILBOX: { idFromName: (id: string) => id, get: () => ({
			getAttachment: async () => ({ email_id: "owner", filename: "资料.json", mimetype: "application/json" }),
		}) },
	};
	const attachmentUrl = `/api/v1/mailboxes/${mailbox}/emails`;
	const get = (message: string) => Reflect.apply(app.request, app, [`${attachmentUrl}/${message}/attachments/attachment`, {}, env]);
	assert.equal((await get("other")).status, 404);
	const response = await get("owner");
	assert.equal(response.status, 200);
	assert.match(response.headers.get("Content-Disposition"), /%E8%B5%84%E6%96%99\.json/);
	assert.equal(await response.text(), "{}");
});

test("creates the configured mailbox with its supplied settings", async () => {
	let stored: Record<string, unknown> | undefined;
	const env = {
		EMAIL_ADDRESSES: [mailbox],
		BUCKET: {
			head: async () => null,
			put: async (key: string, value: string) => {
				assert.equal(key, `mailboxes/${mailbox}.json`);
				stored = JSON.parse(value);
			},
		},
		MAILBOX: { idFromName: (id: string) => id, get: () => ({ getFolders: async () => [] }) },
	};
	const response = await Reflect.apply(app.request, app, [
		"/api/v1/mailboxes",
		{ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
			email: mailbox,
			name: "Pilot",
			settings: { fromName: "Pilot operator", signature: { enabled: true, text: "Test signature" } },
		}) },
		env,
	]);
	assert.equal(response.status, 201);
	assert.equal(stored?.fromName, "Pilot operator");
	assert.deepEqual(stored?.signature, { enabled: true, text: "Test signature" });
});

for (const [scenario, toHeader] of [["direct", `To: ${mailbox}\r\n`], ["BCC", "To: undisclosed-recipients:;\r\n"], ["forwarded", `To: ${external}\r\n`], ["missing To", ""], ["CC", `To: ${external}\r\nCc: ${mailbox}\r\n`]]) {
	test(`stores ${scenario} mail using the envelope recipient and leaves auto-drafting off`, async () => {
		const payload = new TextEncoder().encode(`From: ${external}\r\n${toHeader}Subject: Pilot\r\n\r\nMail body`);
		const writes: unknown[][] = [];
		const event = { to: mailbox, raw: new Blob([payload]).stream(), rawSize: payload.length };
		const env = {
			EMAIL_ADDRESSES: [mailbox],
			BUCKET: { head: async (key: string) => key === `mailboxes/${mailbox}.json` },
			MAILBOX: { idFromName: (id: string) => id, get: (id: string) => {
				assert.equal(id, mailbox);
				return { findThreadBySubject: async () => null, createEmail: async (...args: unknown[]) => writes.push(args) };
			} },
		};
		await Reflect.apply(receiveEmail, undefined, [event, env, {}]);
		assert.equal(writes.length, 1);
		assert.equal((writes[0][1] as { body: string }).body.trimEnd(), "Mail body");
	});
}

test("forwards each configured mailbox's original message only after storing it", async () => {
	const secondMailbox = "support@example.org";
	const destination = "operator@example.net";
	const events: string[] = [];
	const env = {
		EMAIL_ADDRESSES: [mailbox, secondMailbox],
		INBOUND_FORWARD_TO: destination,
		BUCKET: { head: async () => true },
		MAILBOX: { idFromName: (id: string) => id, get: (id: string) => ({
			findThreadBySubject: async () => null,
			createEmail: async () => { events.push(`stored:${id}`); },
		}) },
	};
	for (const to of [mailbox, secondMailbox, "unconfigured@example.org"]) {
		const payload = new TextEncoder().encode(`From: ${external}\r\nSubject: Forward fixture\r\n\r\nBody`);
		await Reflect.apply(receiveEmail, undefined, [{
			to, raw: new Blob([payload]).stream(), rawSize: payload.length,
			setReject: () => { events.push(`rejected:${to}`); },
			forward: async (address: string, headers: Headers) => {
				assert.equal(headers.get("X-Original-Recipient"), to);
				events.push(`forwarded:${address}`);
			},
		}, env]);
	}
	assert.deepEqual(events, [
		`stored:${mailbox}`, `forwarded:${destination}`,
		`stored:${secondMailbox}`, `forwarded:${destination}`,
		"rejected:unconfigured@example.org",
	]);
});

test("decodes a forwarded attachment and preserves reply headers on inbound mail", async () => {
	const raw = [
		`From: ${external}`, `To: ${external}`, "Subject: Re: Pilot",
		"Message-ID: <child@example.net>", "In-Reply-To: <root@example.net>", "References: <root@example.net>",
		"MIME-Version: 1.0", 'Content-Type: multipart/mixed; boundary="fixture"', "",
		"--fixture", "Content-Type: text/plain", "", "Forwarded fixture", "--fixture",
		'Content-Type: text/plain; name="fixture.txt"', 'Content-Disposition: attachment; filename="fixture.txt"',
		"Content-Transfer-Encoding: base64", "", "aW5ib3ggZml4dHVyZQ==", "--fixture--", "",
	].join("\r\n");
	const payload = new TextEncoder().encode(raw);
	let attachment: Uint8Array | undefined;
	const writes: unknown[][] = [];
	const env = {
		EMAIL_ADDRESSES: [mailbox],
		BUCKET: { head: async () => true, put: async (_key: string, bytes: Uint8Array) => { attachment = bytes; } },
		MAILBOX: { idFromName: (id: string) => id, get: () => ({ findThreadByMessageIds: async () => null, createEmail: async (...args: unknown[]) => writes.push(args) }) },
	};
	await Reflect.apply(receiveEmail, undefined, [{ to: mailbox, raw: new Blob([payload]).stream(), rawSize: payload.length }, env]);
	assert.equal(new TextDecoder().decode(attachment), "inbox fixture");
	assert.equal(writes.length, 1);
	const record = writes[0][1] as Record<string, unknown>;
	assert.equal(record.message_id, "child@example.net");
	assert.equal(record.in_reply_to, "root@example.net");
	assert.equal(record.email_references, '["root@example.net"]');
	const attachments = writes[0][2] as { filename: string }[];
	assert.equal(attachments[0].filename, "fixture.txt");
});

test("rejects an unknown envelope recipient even when To names the mailbox", async () => {
	const effects: string[] = [];
	const env = { EMAIL_ADDRESSES: [mailbox], BUCKET: { head: async () => { throw new Error("Unexpected storage read"); } } };
	await Reflect.apply(receiveEmail, undefined, [{ to: "unknown@example.com", setReject: (message: string) => effects.push(message) }, env]);
	assert.deepEqual(effects, ["Mailbox unavailable"]);
});

test("matches incoming reply headers to the stored conversation by actual Message-ID", async () => {
	const payload = new TextEncoder().encode(`From: ${external}\r\nTo: ${mailbox}\r\nSubject: Re: Pilot\r\nIn-Reply-To: <child@example.net>\r\nReferences: <root@example.net> <child@example.net>\r\n\r\nReply`);
	const recorded: string[] = [];
	const env = {
		EMAIL_ADDRESSES: [mailbox],
		BUCKET: { head: async () => true },
		MAILBOX: { idFromName: (id: string) => id, get: () => ({
			findThreadByMessageIds: async (ids: string[]) => {
				assert.deepEqual(ids, ["child@example.net", "root@example.net"]);
				return "existing-conversation";
			},
			createEmail: async (_folder: string, email: { thread_id: string }) => { recorded.push(email.thread_id); },
		}) },
	};
	await Reflect.apply(receiveEmail, undefined, [{ to: mailbox, raw: new Blob([payload]).stream(), rawSize: payload.length }, env]);
	assert.deepEqual(recorded, ["existing-conversation"]);
});

test("an inactive mailbox retains read access and cannot send", async () => {
	const env = {
		EMAIL_ADDRESSES: ["contact@other.example"],
		BUCKET: { head: async () => true, get: async () => ({ json: async () => ({}) }) },
		MAILBOX: { idFromName: (id: string) => id, get: () => ({}) },
	};
	const path = `/api/v1/mailboxes/${mailbox}`;
	assert.equal((await Reflect.apply(app.request, app, [path, {}, env])).status, 200);
	for (const route of ["", "/original/reply", "/original/forward"]) {
		const result = await Reflect.apply(app.request, app, [`${path}/emails${route}`, { method: "POST" }, env]);
		assert.equal(result.status, 403);
		assert.match((await result.json()).error, /Sending is disabled/);
	}
});

for (const route of ["", "/original/reply", "/original/forward"]) {
	test(`${route || "compose"} reports provider rejection without filing a sent message`, async () => {
		const effects: string[] = [];
		const pending: Promise<unknown>[] = [];
		const env = {
			EMAIL_ADDRESSES: [mailbox],
			BUCKET: { head: async () => true },
			MAILBOX: { idFromName: (id: string) => id, get: () => ({
				checkSendRateLimit: async () => null,
				getEmail: async () => ({ id: "original", message_id: "original@example.net", thread_id: "thread" }),
				markThreadRead: async () => effects.push("read"),
				createEmail: async () => effects.push("filed"),
			}) },
			EMAIL: { send: async () => { effects.push("provider"); throw Object.assign(new Error("rejected"), { code: "E_RECIPIENT_NOT_ALLOWED" }); } },
		};
		const response = await Reflect.apply(app.request, app, [
			`/api/v1/mailboxes/${mailbox}/emails${route}`,
			{ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to: external, from: mailbox, subject: "Pilot", text: "Test only" }) },
			env,
			{ waitUntil: (task: Promise<unknown>) => pending.push(task) },
		]);
		await Promise.all(pending);
		assert.equal(response.status, 502);
		assert.match((await response.json()).error, /E_RECIPIENT_NOT_ALLOWED/);
		assert.deepEqual(effects, ["provider"]);
	});
}

for (const route of ["", "/original/reply", "/original/forward"]) {
	test(`${route || "compose"} submits BCC and attachment before filing the sent message`, async () => {
		const effects: string[] = [];
		const submitted: { from: string; to: string; raw: string }[] = [];
		const filed: Record<string, unknown>[] = [];
		const attachment = { filename: "fixture.txt", content: "aW5ib3ggZml4dHVyZQ0K", type: "text/plain", disposition: "attachment" };
		const binaryAttachment = { filename: "fixture.bin", content: "AP+A", type: "application/octet-stream", disposition: "attachment" };
		const env = {
			EMAIL_ADDRESSES: [mailbox],
			BUCKET: { head: async () => true, put: async () => effects.push("attachment") },
			MAILBOX: { idFromName: (id: string) => id, get: () => ({
				checkSendRateLimit: async () => null,
				getEmail: async () => ({ id: "original", message_id: "original@example.net", email_references: '["parent@example.net"]', thread_id: "thread" }),
				markThreadRead: async () => undefined,
				createEmail: async (_folder: string, email: Record<string, unknown>) => { filed.push(email); effects.push("filed"); },
			}) },
			EMAIL: { send: async (value: { from: string; to: string; raw: string }) => { submitted.push(value); effects.push("provider"); return { messageId: "<actual-provider@example.net>" }; } },
		};
		const response = await Reflect.apply(app.request, app, [
			`/api/v1/mailboxes/${mailbox}/emails${route}`,
			{ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to: external, bcc: "owner@example.net", from: mailbox, subject: "Pilot", text: "Test only", attachments: [attachment, binaryAttachment] }) }, env,
		]);
		assert.equal(response.status, 202);
		assert.equal((await response.json()).delivery_status, "submitted");
		assert.equal(filed[0].message_id, "actual-provider@example.net");
		assert.deepEqual(effects, ["provider", "provider", "attachment", "attachment", "filed"]);
		assert.deepEqual(submitted.map(({ to }) => to), [external, "owner@example.net"]);
		assert.equal(submitted[0].raw, submitted[1].raw);
		assert.doesNotMatch(submitted[0].raw, /^Bcc:/mi);
		const parsed = await new PostalMime().parse(submitted[0].raw);
		assert.deepEqual(parsed.attachments.map(({ filename, mimeType, content }) =>
			[filename, mimeType, Array.from(new Uint8Array(content as ArrayBuffer))]),
		[
			[attachment.filename, attachment.type, Array.from(new TextEncoder().encode("inbox fixture\r\n"))],
			[binaryAttachment.filename, binaryAttachment.type, [0, 255, 128]],
		]);
		if (route.endsWith("/reply")) {
			assert.equal(parsed.inReplyTo, "<original@example.net>");
			assert.equal(parsed.references, "<parent@example.net> <original@example.net>");
		}
	});
}

test("reports partial delivery without retrying recipients that accepted the attachment", async () => {
	const attempts: string[] = [];
	const binding = { send: async ({ to }: { to: string }) => {
		attempts.push(to);
		if (to === external) throw Object.assign(new Error("rejected"), { code: "E_DELIVERY_FAILED" });
		return { messageId: "receipt" };
	} };
	const result = await sendFromInbox(binding as unknown as SendEmail, {
		from: mailbox, to: [external, "owner@example.net"], subject: "Fixture", text: "Fixture",
		attachments: [{ filename: "fixture.txt", content: "eA==", type: "text/plain", disposition: "attachment" }],
	});
	assert.deepEqual(attempts, [external, "owner@example.net"]);
	assert.match("error" in result ? result.error : "", /1 of 2 recipients accepted/);
});
