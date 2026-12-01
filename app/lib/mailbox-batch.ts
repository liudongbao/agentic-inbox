// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
import { strToU8, zipSync, type Zippable } from "fflate";
import type { Email } from "~/types";
import api from "~/services/api";
import { buildEml } from "./mail-eml";

const EXPORT_LIMIT = 32 * 1024 * 1024;

function filePart(value: string) {
	return value.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/[. ]+$/, "").slice(0, 96) || "file";
}

export async function downloadSelected(
	mailboxId: string,
	items: Array<Pick<Email, "id">>,
	includeMessages: boolean,
	tooLarge: string,
) {
	return downloadAcrossMailboxes(items.map((item) => ({ ...item, mailboxId })), includeMessages, tooLarge);
}

/** One ZIP and one aggregate byte limit for the entire cross-mailbox selection. */
export async function downloadAcrossMailboxes(
	items: Array<{ id: string; mailboxId: string }>, includeMessages: boolean, tooLarge: string,
) {
	const files: Zippable = Object.create(null);
	let bytes = 0;
	const add = (name: string, body: Uint8Array) => {
		bytes += body.byteLength;
		if (bytes > EXPORT_LIMIT) throw new Error(tooLarge);
		files[name] = body;
	};
	for (const [index, item] of items.entries()) {
		const mailboxId = item.mailboxId;
		const email = await api.getEmail(mailboxId, item.id);
		const folder = `${filePart(mailboxId)}/${index + 1}-${filePart(email.subject)}`;
		const emlAttachments: Parameters<typeof buildEml>[1] = [];
		let attachmentBytes = 0;
		for (const [number, attachment] of (email.attachments ?? []).entries()) {
			if (bytes + attachmentBytes + attachment.size > EXPORT_LIMIT) throw new Error(tooLarge);
			const blob = await api.getAttachment(mailboxId, email.id, attachment.id);
			const content = new Uint8Array(await blob.arrayBuffer());
			if (includeMessages) {
				attachmentBytes += content.byteLength;
				if (bytes + attachmentBytes > EXPORT_LIMIT) throw new Error(tooLarge);
				emlAttachments.push({
					name: attachment.filename, type: attachment.mimetype, bytes: content,
					inline: attachment.disposition === "inline", contentId: attachment.content_id,
				});
			} else {
				add(`${folder}/attachments/${number + 1}-${filePart(attachment.filename)}`, content);
			}
		}
		if (includeMessages) add(`${folder}.eml`, strToU8(buildEml(email, emlAttachments)));
	}
	if (Object.keys(files).length === 0) return false;
	const archive = zipSync(files, { level: 0 });
	const url = URL.createObjectURL(new Blob([new Uint8Array(archive)], { type: "application/zip" }));
	const link = document.createElement("a");
	link.href = url;
	link.download = includeMessages ? "emails.zip" : "attachments.zip";
	document.body.appendChild(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 30_000);
	return true;
}
