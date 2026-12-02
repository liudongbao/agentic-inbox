// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import type { CustomerDomains, MailLabel, OrganizationRule } from "../../shared/mail-organization";
import type { Attachment, Email, Folder, Mailbox, OrderMailView } from "~/types";
import type { ReplyTemplate, SupportState } from "../../shared/support-workflow";
import type { OutboundAttachment } from "../../shared/outbound-attachments";

const REQUEST_TIMEOUT_MS = 30_000;

export class ApiError extends Error {
	status: number;
	body: Record<string, unknown>;

	constructor(status: number, body: Record<string, unknown>) {
		super((body.error as string) || `Request failed: ${status}`);
		this.name = "ApiError";
		this.status = status;
		this.body = body;
	}
}

async function request<T>(
	url: string,
	options: RequestInit = {},
	responseType?: "blob",
): Promise<T> {
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

	// Combine caller signal (e.g. TanStack Query abort) with our timeout signal
	const signal = options.signal
		? AbortSignal.any([options.signal, controller.signal])
		: controller.signal;

	try {
		const res = await fetch(url, {
			...options,
			signal,
			headers: {
				"Content-Type": "application/json",
				...(options.headers as Record<string, string>),
			},
		});

		if (!res.ok) {
			const body = await res.json().catch(() => ({}));
			throw new ApiError(res.status, body as Record<string, unknown>);
		}

		if (res.status === 204) return undefined as T;

		const contentType = res.headers.get("content-type") ?? "";
		if (responseType !== "blob" && contentType.includes("application/json")) {
			return res.json() as Promise<T>;
		}
		return res.blob() as unknown as T;
	} finally {
		clearTimeout(timeout);
	}
}

function get<T>(url: string, opts?: { params?: Record<string, string>; responseType?: "blob"; signal?: AbortSignal }) {
	const query = opts?.params ? `?${new URLSearchParams(opts.params)}` : "";
	return request<T>(`${url}${query}`, {
		method: "GET",
		signal: opts?.signal,
		...(opts?.responseType === "blob" ? { headers: { Accept: "*/*" } } : {}),
	}, opts?.responseType);
}

function post<T>(url: string, body?: unknown, opts?: { signal?: AbortSignal }) {
	return request<T>(url, {
		method: "POST",
		signal: opts?.signal,
		body: body != null ? JSON.stringify(body) : undefined,
	});
}

function put<T>(url: string, body?: unknown) {
	return request<T>(url, {
		method: "PUT",
		body: body != null ? JSON.stringify(body) : undefined,
	});
}

function del<T>(url: string) {
	return request<T>(url, { method: "DELETE" });
}

// ---------- Typed response shapes ----------

interface EmailListResponse {
	emails: Email[];
	totalCount: number;
}

export type OrganizedMessage = Pick<Email, "id" | "sender" | "recipient" | "folder_id" | "direction" | "subject" | "date"> & { dueAt?: number; support_revision?: string | null };
type OrganizedMessages = { emails: OrganizedMessage[]; totalCount: number };
type Organization = CustomerDomains & { labels: MailLabel[]; rules: OrganizationRule[]; customizedDomains: boolean };
const organization = (mailbox: string) => `/api/v1/mailboxes/${encodeURIComponent(mailbox)}/organization`;
const organizeEmail = (mailbox: string, id: string) => `/api/v1/mailboxes/${encodeURIComponent(mailbox)}/emails/${encodeURIComponent(id)}/organization`;

// ---------- API client ----------

const api = {
	// Config
	getConfig: () =>
		get<{ domains: string[]; emailAddresses: string[]; orderMailMailbox?: string; orderMailMailboxes?: string[]; aiDraftMailbox?: string; mcpEnabled?: boolean }>("/api/v1/config"),

	issueMcpMailboxCode: (mailbox: string) =>
		post<{ code: string; expiresAt: number }>("/api/v1/mcp-mailbox-access", { mailbox }),

	requestAiDraft: (mailbox: string, email: string) =>
		post<{ draftId: string; threadId: string }>(`/api/v1/mailboxes/${encodeURIComponent(mailbox)}/emails/${encodeURIComponent(email)}/ai-draft`, {}),

	// Mailboxes
	listMailboxes: () => get<Mailbox[]>("/api/v1/mailboxes"),
	createMailbox: (email: string, name: string, settings?: unknown) =>
		post<Mailbox>("/api/v1/mailboxes", { email, name, settings }),
	getMailbox: (mailboxId: string) =>
		get<Mailbox>(`/api/v1/mailboxes/${mailboxId}`),
	updateMailbox: (mailboxId: string, settings: unknown) =>
		put<Mailbox>(`/api/v1/mailboxes/${mailboxId}`, { settings }),
	deleteMailbox: (mailboxId: string) =>
		del<void>(`/api/v1/mailboxes/${mailboxId}`),

	// Emails
	listEmails: (mailboxId: string, params: Record<string, string>, opts?: { signal?: AbortSignal }) =>
		get<EmailListResponse | Email[]>(`/api/v1/mailboxes/${mailboxId}/emails`, { params, signal: opts?.signal }),
	sendEmail: (mailboxId: string, email: unknown) =>
		post<void>(`/api/v1/mailboxes/${mailboxId}/emails`, email),
	getEmail: (mailboxId: string, id: string, opts?: { signal?: AbortSignal }) =>
		get<Email>(`/api/v1/mailboxes/${mailboxId}/emails/${encodeURIComponent(id)}`, { signal: opts?.signal }),
	updateEmail: (mailboxId: string, id: string, data: unknown) =>
		put<Email>(`/api/v1/mailboxes/${mailboxId}/emails/${id}`, data),
	deleteEmail: (mailboxId: string, id: string) =>
		del<void>(`/api/v1/mailboxes/${mailboxId}/emails/${id}`),
	moveEmail: (mailboxId: string, id: string, folderId: string, protectDraft = false) =>
		post<void>(`/api/v1/mailboxes/${mailboxId}/emails/${id}/move`, { folderId, protectDraft }),
	getThread: (mailboxId: string, threadId: string, opts?: { signal?: AbortSignal }) =>
		get<Email[]>(`/api/v1/mailboxes/${mailboxId}/threads/${threadId}`, { signal: opts?.signal }),
	markThreadRead: (mailboxId: string, threadId: string) =>
		post<void>(`/api/v1/mailboxes/${mailboxId}/threads/${threadId}/read`),
	getAttachment: (mailboxId: string, emailId: string, attachmentId: string) =>
		get<Blob>(`/api/v1/mailboxes/${mailboxId}/emails/${emailId}/attachments/${attachmentId}`, { responseType: "blob" }),
	saveDraft: (
		mailboxId: string,
		draft: {
			to?: string;
			cc?: string;
			bcc?: string;
			subject?: string;
			body: string;
			in_reply_to?: string;
			thread_id?: string;
			draft_id?: string;
			attachments?: OutboundAttachment[];
		},
	) => post<{ id: string; attachments: Attachment[] }>(`/api/v1/mailboxes/${mailboxId}/drafts`, draft),
	replyToEmail: (mailboxId: string, emailId: string, email: unknown) =>
		post<void>(`/api/v1/mailboxes/${mailboxId}/emails/${emailId}/reply`, email),
	forwardEmail: (mailboxId: string, emailId: string, email: unknown) =>
		post<void>(`/api/v1/mailboxes/${mailboxId}/emails/${emailId}/forward`, email),
	bulkForwardEmail: (mailboxId: string, emailId: string, to: string, trashOriginal: boolean) =>
		post<{ status: "submitted" | "rejected" | "unknown"; duplicate?: boolean; cleanupFailed?: boolean }>(
			`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/emails/${encodeURIComponent(emailId)}/bulk-forward`, { to, trashOriginal }),

	// Folders
	listFolders: (mailboxId: string, includeSupport = false) =>
		get<Folder[]>(`/api/v1/mailboxes/${mailboxId}/folders`, includeSupport ? { params: { support: "1" } } : undefined),
	createFolder: (mailboxId: string, name: string) =>
		post<Folder>(`/api/v1/mailboxes/${mailboxId}/folders`, { name }),
	updateFolder: (mailboxId: string, id: string, name: string) =>
		put<Folder>(`/api/v1/mailboxes/${mailboxId}/folders/${id}`, { name }),
	deleteFolder: (mailboxId: string, id: string) =>
		del<void>(`/api/v1/mailboxes/${mailboxId}/folders/${id}`),

	getSupportQueue: (mailboxId: string, state: SupportState, page: number, signal?: AbortSignal) =>
		get<{ emails: Email[]; totalCount: number }>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/support`, { params: { state, page: String(page) }, signal }),
	getSupportState: (mailboxId: string, emailId: string, signal?: AbortSignal) =>
		get<{ state: SupportState | null; revision: string | null }>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/emails/${encodeURIComponent(emailId)}/support`, { signal }),
	setSupportState: (mailboxId: string, emailId: string, state: SupportState, revision: string | null) =>
		put<{ state: SupportState }>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/emails/${encodeURIComponent(emailId)}/support`, { state, revision }),
	listReplyTemplates: (mailboxId: string, signal?: AbortSignal) =>
		get<ReplyTemplate[]>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/reply-templates`, { signal }),
	saveReplyTemplate: (mailboxId: string, template: ReplyTemplate) =>
		put<ReplyTemplate>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/reply-templates/${encodeURIComponent(template.id)}`, template),
	deleteReplyTemplate: (mailboxId: string, id: string) =>
		del<void>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/reply-templates/${encodeURIComponent(id)}`),

	getOrderMail: (mailboxId: string, orderId: string, signal?: AbortSignal) =>
		get<OrderMailView>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/order-mail`, {params: {orderId}, signal}),
	resendOrderMail: (mailboxId: string, orderId: string) =>
		post<{result:string}>(`/api/v1/mailboxes/${encodeURIComponent(mailboxId)}/order-mail`, {orderId}),

	getOrganization: (mailbox: string) => get<Organization>(organization(mailbox)),
	saveCustomerDomains: (mailbox: string, domains: CustomerDomains | null) =>
		put<void>(`${organization(mailbox)}/customer-domains`, { domains }),
	saveMailLabel: (mailbox: string, label: MailLabel) => put<MailLabel>(`${organization(mailbox)}/labels/${label.id}`, label),
	deleteMailLabel: (mailbox: string, id: string) => del<void>(`${organization(mailbox)}/labels/${id}`),
	saveMailRule: (mailbox: string, rule: OrganizationRule) => put<OrganizationRule>(`${organization(mailbox)}/rules/${rule.id}`, rule),
	deleteMailRule: (mailbox: string, id: string) => del<void>(`${organization(mailbox)}/rules/${id}`),
	previewMailRule: (mailbox: string, rule: OrganizationRule, page: number) =>
		post<OrganizedMessages>(`${organization(mailbox)}/preview?page=${page}`, rule),
	getOrganizedMessages: (mailbox: string, labelId: string | null, page: number) =>
		get<OrganizedMessages>(`${organization(mailbox)}/messages`, { params: { ...(labelId ? { labelId } : {}), page: String(page) } }),
	getEmailOrganization: (mailbox: string, id: string) =>
		get<{ labelIds: string[]; dueAt: number | null }>(organizeEmail(mailbox, id)),
	setEmailLabel: (mailbox: string, id: string, labelId: string, active: boolean) =>
		put<void>(`${organizeEmail(mailbox, id)}/labels/${labelId}`, { active }),
	setEmailReminder: (mailbox: string, id: string, dueAt: number | null) =>
		put<void>(`${organizeEmail(mailbox, id)}/reminder`, { dueAt }),

	// Search
	searchEmails: (mailboxId: string, params: Record<string, string>, signal?: AbortSignal) =>
		get<EmailListResponse | Email[]>(`/api/v1/mailboxes/${mailboxId}/search`, { params, signal }),
};

export default api;


const contactsUrl=(mailbox:string)=>`/api/v1/mailboxes/${encodeURIComponent(mailbox)}/contacts`;
export const contactsApi={
 list:(mailbox:string,params:Record<string,string>)=>get<{contacts:import('../../shared/contacts').Contact[];totalCount:number;collect:boolean;tags:string[]}>(contactsUrl(mailbox),{params}),
 sync:(mailbox:string)=>post<{more:boolean;processed:number}>(`${contactsUrl(mailbox)}/sync`),
 save:(mailbox:string,contact:import('../../shared/contacts').ContactPatch,revision:number)=>put<{ok:boolean}>(contactsUrl(mailbox),{contact,revision}),
 collection:(mailbox:string,enabled:boolean)=>put(`${contactsUrl(mailbox)}/collection`,{enabled}),
 group:(mailbox:string,contacts:{email:string;revision:number}[])=>post(`${contactsUrl(mailbox)}/group`,{contacts}),
 import:(mailbox:string,contacts:import('../../shared/contacts').ContactPatch[])=>post<{ok:boolean}[]>(`${contactsUrl(mailbox)}/import`,{contacts}),
 history:(mailbox:string,email:string,page=1,includeRemoved=false)=>get<{emails:ContactHistoryMail[];totalCount:number;aliases:string[]}>(`${contactsUrl(mailbox)}/history`,{params:{email,page:String(page),includeRemoved:includeRemoved?'1':'0'}}),
};
export type ContactHistoryMail={id:string;sender:string;recipient:string;date:string;folder_id:string;direction:string|null;subject:string;snippet:string};

export const manageDefinition=(mailbox:string,change:import('../../shared/definition-bulk').DefinitionChange)=>post<{status:'ok'|'changed'|'missing'|'referenced'}>(`/api/v1/mailboxes/${encodeURIComponent(mailbox)}/management`,change);
