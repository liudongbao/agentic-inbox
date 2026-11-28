export const MAX_ATTACHMENT_COUNT = 32;
export const MAX_ATTACHMENT_BYTES = 16 * 1024 * 1024;

export interface OutboundAttachment {
	content: string;
	filename: string;
	type: string;
	disposition: "attachment" | "inline";
	contentId?: string;
}

export function attachmentLimitError(count: number, bytes: number) {
	if (count > MAX_ATTACHMENT_COUNT) return "Use at most 32 attachments.";
	if (bytes > MAX_ATTACHMENT_BYTES) return "Attachments must total 16 MiB or less.";
	return null;
}
