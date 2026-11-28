import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const base = "http://127.0.0.1:5192";
const mailbox = "contact@example.com";
const sender = "local-fixture@example.net";
const api = `/api/v1/mailboxes/${mailbox}/emails`;
const run = randomUUID().slice(0, 8);

async function request(path, options, expected) {
	const response = await fetch(base + path, { ...options, signal: AbortSignal.timeout(15000) });
	assert.ok(expected.includes(response.status), `${path}: ${response.status} ${response.statusText}`);
	return response;
}

async function jsonPost(path, body, expected) {
	return request(path, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
	}, expected);
}

await jsonPost("/api/v1/mailboxes", { email: mailbox, name: "Local pilot", settings: { fromName: "Local pilot" } }, [201, 409]);

const scenarios = [
	{ name: "direct", to: mailbox },
	{ name: "bcc", to: "undisclosed-recipients:;" },
	{ name: "forwarded", to: "old-recipient@example.net" },
];
for (const { name, to } of scenarios) {
	const body = [
		`From: ${sender}`, `To: ${to}`, `Subject: AIGOV ${run} ${name}`,
		`Message-ID: <${run}-${name}@example.net>`, "MIME-Version: 1.0",
		'Content-Type: multipart/mixed; boundary="fixture"', "",
		"--fixture", "Content-Type: text/plain", "", "Simulated inbound fixture",
		"--fixture", 'Content-Type: text/plain; name="fixture.txt"',
		'Content-Disposition: attachment; filename="fixture.txt"', "Content-Transfer-Encoding: base64", "",
		"aW5ib3ggZml4dHVyZQ==", "--fixture--", "",
	].join("\r\n");
	const params = new URLSearchParams({ from: sender, to: mailbox });
	await request(`/cdn-cgi/local/email?${params}`, { method: "POST", body }, [200, 202, 204]);
}

const inbox = await (await request(`${api}?folder=inbox`, {}, [200])).json();
const fixtures = inbox.emails.filter((mail) => mail.subject.startsWith(`AIGOV ${run} `));
assert.equal(fixtures.length, 3);
const original = fixtures.find((mail) => mail.subject.endsWith(" forwarded"));
const detail = await (await request(`${api}/${original.id}`, {}, [200])).json();
assert.equal(detail.attachments[0].filename, "fixture.txt");
const data = await request(`${api}/${original.id}/attachments/${detail.attachments[0].id}`, {}, [200]);
assert.equal(await data.text(), "inbox fixture");
console.log("Local Worker inbox: direct, BCC, forwarded, attachment bytes");

const outgoing = { to: sender, from: mailbox, subject: `AIGOV ${run} outgoing`, text: "Local-only outbound fixture" };
await jsonPost(api, outgoing, [202]);
await jsonPost(`${api}/${original.id}/reply`, { ...outgoing, subject: `Re: ${original.subject}` }, [202]);
const sent = await (await request(`${api}?folder=sent`, {}, [200])).json();
assert.ok(sent.emails.some((mail) => mail.subject === outgoing.subject));
const reply = sent.emails.find((mail) => mail.subject === `Re: ${original.subject}`);
assert.equal(reply.in_reply_to, `${run}-forwarded@example.net`);
assert.equal(reply.thread_id, original.thread_id);
console.log("Local Worker outbox: compose, reply, original thread");

const inboundReply = [
	`From: ${sender}`, `To: ${mailbox}`, `Subject: Re: ${original.subject}`,
	`Message-ID: <${run}-next@example.net>`, `In-Reply-To: <${run}-forwarded@example.net>`,
	`References: <${run}-forwarded@example.net>`, "", "Simulated threaded reply",
].join("\r\n");
const replyPath = new URLSearchParams({ from: sender, to: mailbox });
await request(`/cdn-cgi/local/email?${replyPath}`, { method: "POST", body: inboundReply }, [200, 202, 204]);
const refreshedInbox = await (await request(`${api}?folder=inbox`, {}, [200])).json();
const threadedInbound = refreshedInbox.emails.find((mail) => mail.subject === `Re: ${original.subject}`);
assert.equal(threadedInbound.thread_id, original.thread_id);
console.log("Local Worker inbound reply: actual Message-ID matched the stored thread");
