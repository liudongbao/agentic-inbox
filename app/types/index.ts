// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

export interface SignatureSettings {
	enabled: boolean;
	text: string;
	html?: string;
}

export interface MailboxSettings {
	fromName?: string;
	forwarding?: { enabled: boolean; email: string };
	signature?: SignatureSettings;
	autoReply?: { enabled: boolean; subject: string; message: string };
	agentSystemPrompt?: string;
}

export interface Mailbox {
	nameUnavailable?: boolean;
	id: string;
	email: string;
	name: string;
	settings?: MailboxSettings;
}

export interface Email {
	support_revision?: string | null;
	direction?: "incoming" | "outgoing" | null;
	id: string;
	customer_segment?: "business" | "personal" | null;
	thread_id?: string | null;
	folder_id?: string | null;
	subject: string;
	sender: string;
	recipient: string;
	cc?: string;
	bcc?: string;
	date: string;
	read: boolean;
	starred: boolean;
	body?: string | null;
	in_reply_to?: string | null;
	email_references?: string | null;
	message_id?: string | null;
	raw_headers?: string | null;
	attachments?: Attachment[];
	snippet?: string | null;
	// Thread aggregate fields (only present in threaded list view)
	thread_count?: number;
	thread_unread_count?: number;
	participants?: string;
	needs_reply?: boolean;
	reminder_due_at?: number | null;
	has_draft?: boolean;
}

export interface Attachment {
	id: string;
	filename: string;
	mimetype: string;
	size: number;
	content_id?: string;
	disposition?: string;
}

export interface Folder {
	id: string;
	name: string;
	unreadCount: number;
	pendingCount?: number;
}

type MailState = "submitted" | "delivered" | "bounced" | "unknown" | "not_sent";
export type OrderMailAttempt = { status: MailState; submittedAt: number | null; observedAt: number | null };
export type OrderMailView = {
	replacementKind?: "zip" | "download_link";
	resendUnavailable?: "authority_not_connected";
	orderId: string; orderState: "paid" | "refunded" | "recorded" | "revoked"; original: OrderMailAttempt; resend: OrderMailAttempt | null; canResend: boolean;
};
