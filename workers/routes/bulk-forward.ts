import type { Context } from "hono";
import { z } from "zod";
import { Folders } from "../../shared/folders";
import { attachmentLimitError, type OutboundAttachment } from "../../shared/outbound-attachments";
import { forwardOnce } from "../bulk-forward";
import { rejectedEmailCode, sendEmail } from "../email-sender";
import { storeAttachments } from "../lib/attachments";
import { providerMessageId, stripHtmlToText, textToHtml } from "../lib/email-helpers";
import type { MailboxContext } from "../lib/mailbox";

const payload = z.object({ to: z.email().max(254), trashOriginal: z.boolean() }).strict();
const header = (value: string | null) => (value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim();

function encodeAttachment(data: ArrayBuffer) {
	const bytes = new Uint8Array(data);
	const chunkSize = 24 * 1024; // A multiple of three keeps Base64 padding at the end.
	let encoded = "";
	for (let offset = 0; offset < bytes.length; offset += chunkSize) {
		encoded += btoa(String.fromCharCode(...bytes.subarray(offset, offset + chunkSize)));
	}
	return encoded;
}

export async function handleBulkForward(c: Context<MailboxContext>) {
	if (c.req.header("Origin") !== new URL(c.req.url).origin) return c.json({ error: "Origin denied" }, 403);
	const { to, trashOriginal } = payload.parse(await c.req.json());
	const mailbox = c.req.param("mailboxId")!;
	const id = c.req.param("id")!;
	const stub = c.var.mailboxStub;
	const key = "bulk-forward:" + JSON.stringify([id, to.toLowerCase()]);
	const previous = await stub.getBulkForwardResult(key);
	if (previous) return c.json({ ...previous, duplicate: true });
	const original = await stub.getEmail(id);
	if (!original) return c.json({ error: "Original email not found" }, 404);
	if (original.folder_id === Folders.DRAFT) return c.json({ error: "Unsent drafts cannot be forwarded" }, 409);
	const rateLimit = await stub.checkSendRateLimit();
	if (rateLimit) return c.json({ error: rateLimit }, 429);

	const attachments: OutboundAttachment[] = [];
	let size = 0;
	for (const item of original.attachments) {
		if (attachmentLimitError(original.attachments.length, size + item.size)) return c.json({ error: "Forward attachments exceed the size limit" }, 413);
		const object = await c.env.BUCKET.get(`attachments/${id}/${item.id}/${item.filename}`);
		if (!object || object.size !== item.size) return c.json({ error: "Original attachment unavailable" }, 422);
		const data = await object.arrayBuffer();
		size += data.byteLength;
		attachments.push({ filename: item.filename, type: item.mimetype, content: encodeAttachment(data), disposition: "attachment" });
	}
	const originalSubject = header(original.subject).slice(0, 230);
	const subject = /^(fw|fwd):/i.test(originalSubject) ? originalSubject : "Fwd: " + originalSubject;
	const body = original.body ?? "";
	const quoted = /<\/?[a-z][^>]*>/i.test(body) ? stripHtmlToText(body) : body;
	const text = `Forwarded message\nFrom: ${header(original.sender)}\nDate: ${header(original.date)}\nSubject: ${originalSubject}\n\n${quoted}`;
	const html = textToHtml(text);
	const sentId = crypto.randomUUID();
	const result = await forwardOnce({
		claim: () => stub.claimBulkForward(key),
		send: async () => {
			try {
				const result = await sendEmail(c.env.EMAIL, { from: mailbox, to, subject, text, html, attachments });
				return { status: "submitted", messageId: result.messageId };
			} catch (error) {
				return { status: rejectedEmailCode(error) ? "rejected" : "unknown" };
			}
		},
		record: result => stub.finishBulkForward(key, result),
		saveSent: async messageId => {
			const stored = await storeAttachments(c.env.BUCKET, sentId, attachments);
			// If the SQLite response is lost after commit, the saved message still needs its attachments.
			await stub.createEmail(Folders.SENT, {
				id: sentId, sender: mailbox, recipient: to, subject, body: html,
				date: new Date().toISOString(), thread_id: sentId, message_id: providerMessageId(messageId),
			}, stored);
		},
		trash: async () => {
			if (!await stub.moveEmail(id, Folders.TRASH, true)) throw Error("Could not move original to Trash");
		},
	}, trashOriginal);
	return c.json(result);
}
