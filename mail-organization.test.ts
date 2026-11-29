import assert from "node:assert/strict";
import { test } from "node:test";
import PostalMime from "postal-mime";
import { organizationRule, matchesRule } from "./shared/mail-organization";
import { buildEml } from "./app/lib/mail-eml";

test("exact domains and subjects match without accepting subdomains or look-alikes", () => {
	const rule = organizationRule.parse({ id: "560cbedf-3444-4606-93ca-93d89a44e5b1", domain: " EXAMPLE.COM ", subject: "Order", labelId: null, segment: "business", enabled: true });
	assert.equal(matchesRule(rule, "a@example.com", "New ORDER"), true);
	assert.equal(matchesRule(rule, "a@other.example.com", "New order"), false);
	assert.equal(matchesRule(rule, "a@example.com", "Shipping"), false);
	assert.equal(organizationRule.safeParse({ ...rule, domain: "", subject: "" }).success, false);
});

test("standard MIME round-trips Chinese text, thread headers and attachment bytes without exposing Bcc", async () => {
	const bytes = new Uint8Array([0, 255, 128, 75, 10]);
	const raw = buildEml({
		id: "local", sender: "operator@example.com", recipient: "customer@example.net", bcc: "private@example.com",
		subject: "交付测试", date: "2026-11-28T10:00:00Z", message_id: "test@example.com", in_reply_to: "parent@example.net",
		body: "<p>下载附件</p>", read: true, starred: false,
	}, [{ name: "交付.pdf", type: "application/pdf", bytes }]);
	const message = await PostalMime.parse(raw);
	assert.equal(message.subject, "交付测试");
	assert.match(message.html ?? "", /下载附件/);
	assert.equal(message.messageId, "<test@example.com>");
	assert.equal(message.inReplyTo, "<parent@example.net>");
	assert.equal(message.bcc, undefined);
	assert.equal(message.attachments[0].filename, "交付.pdf");
	assert.deepEqual(new Uint8Array(message.attachments[0].content as ArrayBuffer), bytes);
});

test("plain text addresses remain plain text and the original date is used", async () => {
	const raw = buildEml({
		id: "local", sender: "operator@example.com", recipient: "customer@example.net",
		subject: "Text", date: "2026-11-28T10:05:00Z", body: "Contact <support@example.net>",
		raw_headers: JSON.stringify([{ key: "content-type", value: "text/plain; charset=utf-8" }, { key: "date", value: "Sat, 28 Nov 2026 10:00:00 GMT" }]),
		read: true, starred: false,
	}, []);
	const message = await PostalMime.parse(raw);
	assert.match(message.text ?? "", /Contact <support@example.net>/);
	assert.equal(message.html, undefined);
	assert.equal(message.date, "2026-11-28T10:00:00.000Z");
});
