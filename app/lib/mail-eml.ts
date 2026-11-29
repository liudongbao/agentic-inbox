import { createMimeMessage } from "mimetext/browser";
import type { Email } from "~/types";

type EmlAttachment = { name: string; type: string; bytes: Uint8Array; contentId?: string; inline?: boolean };

function base64(bytes: Uint8Array) {
	let input = "";
	for (let i = 0; i < bytes.length; i += 8192) {
		input += String.fromCharCode(...bytes.subarray(i, i + 8192));
	}
	return btoa(input).match(/.{1,76}/g)?.join("\r\n") ?? "";
}

function addresses(value?: string) {
	return (value ?? "").split(/[,;]+/).map((address) => address.trim()).filter((address) =>
		/^[^\s<>@]+@[^\s<>@]+$/.test(address),
	);
}

function messageId(value?: string | null) {
	const normalized = (value ?? "").replace(/^<|>$/g, "");
	return /^[^\s<>@]+@[^\s<>@]+$/.test(normalized) ? `<${normalized}>` : "";
}

function storedHeaders(raw?: string | null) {
	const result = new Map<string, string>();
	try {
		const values: unknown = JSON.parse(raw ?? "null");
		if (Array.isArray(values)) for (const header of values) {
			if (typeof header?.key === "string" && typeof header.value === "string") {
				result.set(header.key.toLowerCase(), header.value.replace(/\r?\n[ \t]+/g, " ").trim());
			}
		}
	} catch { /* Older stored messages may have no valid header data. */ }
	return result;
}

export function buildEml(email: Email, attachments: EmlAttachment[]) {
	const message = createMimeMessage();
	message.setSender(addresses(email.sender)[0] ?? "unknown@invalid.invalid");
	const recipients = addresses(email.recipient);
	if (recipients.length) message.setTo(recipients);
	const cc = addresses(email.cc);
	if (cc.length) message.setCc(cc);
	message.setSubject(email.subject.replace(/[\r\n]/g, " "));
	const headers = storedHeaders(email.raw_headers);
	const originalDate = headers.get("date");
	const date = originalDate && Number.isFinite(Date.parse(originalDate)) ? originalDate : email.date;
	if (Number.isFinite(Date.parse(date))) message.setHeader("Date", new Date(date).toUTCString());
	const id = messageId(email.message_id);
	if (id) message.setHeader("Message-ID", id);
	const parent = messageId(email.in_reply_to);
	if (parent) message.setHeader("In-Reply-To", parent);
	let references: unknown;
	try { references = JSON.parse(email.email_references ?? "null"); } catch { references = null; }
	if (Array.isArray(references)) {
		const ids = references.filter((reference): reference is string => typeof reference === "string").map(messageId).filter(Boolean);
		if (ids.length) message.setHeader("References", ids.join(" "));
	}

	const body = email.body ?? "";
	const encoder = new TextEncoder();
	const contentType = headers.get("content-type")?.split(";")[0].trim().toLowerCase();
	const html = contentType === "text/html" || (contentType !== "text/plain"
		&& /<\/?(?:html|head|body|div|p|br|span|a|img|table|ul|ol|li|h[1-6]|strong|b|em|i|blockquote)(?=[\s/>])/i.test(body));
	// A MIME body is required even for attachment-only messages.
	message.addMessage({ data: base64(encoder.encode(body)) || "IA==", contentType: html ? "text/html" : "text/plain", encoding: "base64" });
	for (const attachment of attachments) {
		const safeMime = /^[\w.+-]+\/[\w.+-]+$/.test(attachment.type) ? attachment.type : "application/octet-stream";
		const cid = attachment.contentId?.replace(/[\x00-\x20<>]/g, "");
		message.addAttachment({
			filename: attachment.name.replace(/[\x00-\x1f"\\]/g, "_"),
			contentType: safeMime,
			data: base64(attachment.bytes),
			inline: Boolean(attachment.inline),
			headers: { "Content-Transfer-Encoding": "base64", ...(cid ? { "Content-ID": `<${cid}>` } : {}) },
		});
	}
	return message.asRaw();
}
