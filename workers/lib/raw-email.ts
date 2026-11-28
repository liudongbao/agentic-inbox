// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache License, Version 2.0.

import { EmailMessage } from "cloudflare:email";
import { createMimeMessage, Mailbox } from "mimetext";
import type { SendEmailParams } from "../email-sender";

export class PartialEmailDelivery extends Error {}

function wrapBase64(content: string) {
	return content.match(/.{1,76}/g)?.join("\r\n") ?? "";
}

export async function sendRawEmail(binding: SendEmail, params: SendEmailParams) {
	const message = createMimeMessage();
	const sender = typeof params.from === "string" ? { email: params.from, name: "" } : params.from;
	const to = [params.to].flat();
	const cc = params.cc ? [params.cc].flat() : [];
	const bcc = params.bcc ? [params.bcc].flat() : [];
	const recipients = [...new Set([...to, ...cc, ...bcc])];
	if (to.length + cc.length + bcc.length > 50) {
		throw Object.assign(new Error("Too many recipients"), { code: "E_TOO_MANY_RECIPIENTS" });
	}

	const address = (value: string | { email: string; name: string }) => typeof value === "string"
		? value
		: { addr: value.email, name: value.name.replace(/[\x00-\x1f"\\]/g, " ") };
	message.setSender(address(sender));
	message.setTo(to);
	if (cc.length) message.setCc(cc);
	if (params.replyTo) message.setHeader("Reply-To", new Mailbox(address(params.replyTo)));
	message.setSubject(params.subject);
	for (const [name, value] of Object.entries(params.headers ?? {})) {
		if (!/^[A-Za-z][A-Za-z0-9-]*$/.test(name) || /[\r\n]/.test(value)) {
			throw Object.assign(new Error("Invalid mail header"), { code: "E_HEADER_VALUE_INVALID" });
		}
		message.setHeader(name, value);
	}
	if (params.text) message.addMessage({ data: wrapBase64(message.toBase64(params.text)), contentType: "text/plain", encoding: "base64" });
	if (params.html) message.addMessage({ data: wrapBase64(message.toBase64(params.html)), contentType: "text/html", encoding: "base64" });
	for (const attachment of params.attachments ?? []) {
		const inline = attachment.disposition === "inline";
		const contentId = attachment.contentId?.replace(/[\x00-\x20<>]/g, "");
		message.addAttachment({
			filename: attachment.filename.replace(/[\x00-\x1f"\\]/g, "_"),
			contentType: /^[\w.+-]+\/[\w.+-]+$/.test(attachment.type) ? attachment.type : "application/octet-stream",
			data: wrapBase64(attachment.content),
			inline,
			headers: {
				"Content-Transfer-Encoding": "base64",
				...(inline && contentId ? { "Content-ID": `<${contentId}>` } : {}),
			},
		});
	}

	const raw = message.asRaw();
	// The raw binding accepts one SMTP recipient at a time. Bcc addresses stay out of MIME headers.
	const results = await Promise.allSettled(recipients.map((to) => binding.send(new EmailMessage(sender.email, to, raw))));
	const sent = results.filter((result) => result.status === "fulfilled");
	const failure = results.find((result) => result.status === "rejected");
	if (failure && sent.length) throw new PartialEmailDelivery(`${sent.length} of ${results.length} recipients accepted. Check Email Sending Activity before retrying.`);
	if (failure) throw failure.reason;
	return sent[0].value;
}
