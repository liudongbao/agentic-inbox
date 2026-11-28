import { attachmentLimitError, type OutboundAttachment } from "../../shared/outbound-attachments";
import api from "~/services/api";
import type { Attachment } from "~/types";

export type ComposeAttachment = {
	key: string;
	filename: string;
	size: number;
} & ({ file: File } | { emailId: string; attachment: Attachment });

export function storedComposeAttachments(emailId: string, attachments: Attachment[] = []): ComposeAttachment[] {
	return attachments.map((attachment) => ({
		key: `${emailId}/${attachment.id}`,
		filename: attachment.filename,
		size: attachment.size,
		emailId,
		attachment,
	}));
}

export function composeAttachmentLimit(items: { size: number }[]) {
	return attachmentLimitError(items.length, items.reduce((bytes, { size }) => bytes + size, 0));
}

function base64Content(file: Blob) {
	return new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			const url = String(reader.result);
			resolve(url.slice(url.indexOf(",") + 1));
		};
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(file);
	});
}

export async function prepareComposeAttachments(mailboxId: string, items: ComposeAttachment[]) {
	const error = composeAttachmentLimit(items);
	if (error) throw new Error(error);
	const attachments: OutboundAttachment[] = [];
	let bytes = 0;
	for (const item of items) {
		let blob: Blob;
		let mime: string;
		try {
			blob = "file" in item ? item.file : await api.getAttachment(mailboxId, item.emailId, item.attachment.id);
			mime = "file" in item ? blob.type : item.attachment.mimetype;
		} catch {
			throw new Error(`Could not load ${item.filename}. Try again or remove the attachment.`);
		}
		bytes += blob.size;
		const limit = attachmentLimitError(items.length, bytes);
		if (limit) throw new Error(limit);
		let content: string;
		try {
			content = await base64Content(blob);
		} catch {
			throw new Error(`Could not read ${item.filename}. Try again or remove the attachment.`);
		}
		attachments.push({
			filename: item.filename,
			type: /^[\w!#$&^.+-]+\/[\w!#$&^.+-]+$/.test(mime) ? mime : "application/octet-stream",
			disposition: "attachment",
			content,
		});
	}
	return attachments;
}
