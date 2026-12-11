import {applyDefinitionChange} from "../lib/definition-bulk";
import type {DefinitionChange} from "../../shared/definition-bulk";
import { ContactStore } from "../lib/contact-store";
import type { ContactPatch } from "../../shared/contacts";
import type { ForwardResult } from "../bulk-forward";
// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { DurableObject } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/durable-sqlite";
import { eq, ne, and, or, asc, desc, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import * as schema from "../db/schema";
import { classifyCustomer } from "../inbox-automation";
import { matchesRule, type CustomerDomains, type MailLabel, type OrganizationRule } from "../../shared/mail-organization";
import { Folders } from "../../shared/folders";
import type { ReplyTemplate, SupportState } from "../../shared/support-workflow";
import type { Env } from "../types";
import { applyMigrations, mailboxMigrations } from "./migrations";

/**
 * SQL expression to normalize email subjects by stripping common
 * reply/forward prefixes (Re:, Fwd:, FW:, AW:, WG:, Réf:, SV:).
 * Used for conversation grouping. Hardcoded to the `subject` column.
 */
const NORMALIZED_SUBJECT_SQL = `LOWER(TRIM(
	REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
		LOWER(subject),
		'aw: ', ''), 'wg: ', ''), 'réf: ', ''), 'sv: ', ''),
		're: ', ''), 'fwd: ', ''), 'fw: ', '')
))`;

const ALLOWED_SORT_COLUMNS = [
	"id",
	"subject",
	"sender",
	"recipient",
	"date",
	"read",
	"starred",
] as const;

type SortColumn = (typeof ALLOWED_SORT_COLUMNS)[number];

/**
 * Map SortColumn string names to Drizzle column references for safe
 * ORDER BY construction (no string interpolation into SQL).
 */
const SORT_COLUMN_MAP = {
	id: schema.emails.id,
	subject: schema.emails.subject,
	sender: schema.emails.sender,
	recipient: schema.emails.recipient,
	date: schema.emails.date,
	read: schema.emails.read,
	starred: schema.emails.starred,
} satisfies Record<SortColumn, typeof schema.emails[keyof typeof schema.emails]>;

interface SearchFilterOptions {
	query: string;
	folder?: string;
	from?: string;
	to?: string;
	subject?: string;
	date_start?: string;
	date_end?: string;
	is_read?: boolean;
	is_starred?: boolean;
	has_attachment?: boolean;
	customer_segment?: string;
}

interface GetEmailsOptions {
	folder?: string;
	thread_id?: string;
	page?: number;
	limit?: number;
	sortColumn?: SortColumn;
	sortDirection?: "ASC" | "DESC";
}

interface EmailData {
	id: string;
	subject: string;
	sender: string;
	recipient: string;
	cc?: string | null;
	bcc?: string | null;
	date: string;
	body: string;
	read?: boolean;
	starred?: boolean;
	in_reply_to?: string | null;
	email_references?: string | null;
	thread_id?: string | null;
	message_id?: string | null;
	raw_headers?: string | null;
	customer_segment?: "business" | "personal" | null;
}

interface AttachmentData {
	id: string;
	email_id: string;
	filename: string;
	mimetype: string;
	size: number;
	content_id?: string | null;
	disposition?: string | null;
}

type SupportSnapshot = { thread_key: string; support_state: SupportState | null; last_inbound_id: string | null; last_inbound_date: string | null; last_inbound_sequence: number | null };

const supportThreadsSql = (scope = "") => `
WITH candidates AS (
	SELECT id, subject, sender, recipient, date, read, starred, thread_id, direction, folder_id,
		COALESCE(thread_id, id) AS thread_key,
		COALESCE(received_at, date) AS observed_at,
		COALESCE(receive_sequence, rowid) AS observed_sequence,
		CASE WHEN direction = 'incoming' THEN 1 WHEN direction = 'outgoing' THEN 0
			ELSE lower(sender) != lower(?1) AND folder_id != 'sent' END AS inbound
	FROM emails WHERE folder_id NOT IN ('draft', 'trash', 'spam') ${scope}
), ranked AS (
	SELECT candidates.*,
		FIRST_VALUE(CASE WHEN inbound THEN id END) OVER latest_inbound AS last_inbound_id,
		FIRST_VALUE(CASE WHEN inbound THEN observed_at END) OVER latest_inbound AS last_inbound_date,
		FIRST_VALUE(CASE WHEN inbound THEN observed_sequence END) OVER latest_inbound AS last_inbound_sequence,
		ROW_NUMBER() OVER (PARTITION BY thread_key ORDER BY observed_at DESC, observed_sequence DESC, id DESC) AS rank
	FROM candidates
	WINDOW latest_inbound AS (PARTITION BY thread_key ORDER BY inbound DESC, observed_at DESC, observed_sequence DESC, id DESC)
), support_queue AS (
	SELECT ranked.*,
		CASE WHEN support_threads.state IS NOT NULL THEN
			CASE WHEN ranked.last_inbound_id IS NOT NULL AND
				(support_threads.last_inbound_date IS NULL OR ranked.last_inbound_date > support_threads.last_inbound_date
				OR (ranked.last_inbound_date = support_threads.last_inbound_date AND ranked.last_inbound_sequence > support_threads.last_inbound_sequence))
				THEN 'pending' ELSE support_threads.state END
			WHEN ranked.inbound AND ranked.folder_id = 'inbox' THEN 'pending'
		END AS support_state
	FROM ranked LEFT JOIN support_threads USING (thread_key) WHERE rank = 1
)`;

export class MailboxDO extends DurableObject<Env> {
	declare __DURABLE_OBJECT_BRAND: never;
	db: ReturnType<typeof drizzle>;

	constructor(state: DurableObjectState, env: Env) {
		super(state, env);
		this.db = drizzle(this.ctx.storage, { schema });
		applyMigrations(this.ctx.storage.sql, mailboxMigrations, this.ctx.storage);
	}


 private contacts(){return new ContactStore(this.ctx.storage.sql,fn=>this.ctx.storage.transactionSync(fn));}
 async listContacts(options:Parameters<ContactStore['list']>[0]){return this.contacts().list(options);}
 async syncContacts(){return this.contacts().sync(this.env.EMAIL_ADDRESSES??[]);}
 async saveContact(input:ContactPatch,revision:number){return this.contacts().save(input,revision);}
 async contactHistory(email:string,options:Parameters<ContactStore['history']>[1]){return this.contacts().history(email,options);}
 async groupContacts(contacts:{email:string;revision:number}[]){return this.contacts().group(contacts);}
 async importContacts(contacts:ContactPatch[]){return this.contacts().import(contacts);}
 async setContactCollection(enabled:boolean){return this.contacts().setCollect(enabled);}

	// ── Email CRUD (Drizzle) ───────────────────────────────────────

	async getEmails(options: GetEmailsOptions = {}) {
		const {
			folder,
			thread_id,
			page = 1,
			limit: rawLimit = 25,
			sortColumn: rawSortColumn = "date",
			sortDirection = "DESC",
		} = options;

		// Cap pagination limit to prevent unbounded queries
		const limit = Math.min(Math.max(rawLimit, 1), 100);

		const sortColumn: SortColumn = ALLOWED_SORT_COLUMNS.includes(
			rawSortColumn as SortColumn,
		)
			? rawSortColumn
			: "date";

		const offset = (page - 1) * limit;

		const conditions: SQL[] = [];
		if (folder) {
			conditions.push(
				sql`${schema.emails.folder_id} = (SELECT id FROM folders WHERE name = ${folder} OR id = ${folder} LIMIT 1)`,
			);
		}
		if (thread_id) {
			conditions.push(eq(schema.emails.thread_id, thread_id));
		}

		const orderCol = SORT_COLUMN_MAP[sortColumn];
		const orderDir = sortDirection === "ASC" ? asc(orderCol) : desc(orderCol);

		const result = this.db
			.select({
				id: schema.emails.id,
				subject: schema.emails.subject,
				sender: schema.emails.sender,
				recipient: schema.emails.recipient,
				direction: schema.emails.direction,
				cc: schema.emails.cc,
				bcc: schema.emails.bcc,
				date: schema.emails.date,
				read: schema.emails.read,
				starred: schema.emails.starred,
				in_reply_to: schema.emails.in_reply_to,
				email_references: schema.emails.email_references,
				thread_id: schema.emails.thread_id,
				folder_id: schema.emails.folder_id,
				customer_segment: schema.emails.customer_segment,
				snippet: sql<string>`SUBSTR(${schema.emails.body}, 1, 300)`,
			})
			.from(schema.emails)
			.where(conditions.length > 0 ? and(...conditions) : undefined)
			.orderBy(orderDir)
			.limit(limit)
			.offset(offset)
			.all();

		return result.map((email) => ({
			...email,
			read: !!email.read,
			starred: !!email.starred,
		}));
	}

	/**
	 * Count total emails matching the given filters (for pagination).
	 */
	async countEmails(options: { folder?: string; thread_id?: string } = {}) {
		const { folder, thread_id } = options;
		const conditions: string[] = [];
		const params: (string | number)[] = [];

		if (folder) {
			conditions.push(
				"folder_id = (SELECT id FROM folders WHERE name = ?1 OR id = ?1 LIMIT 1)",
			);
			params.push(folder);
		}

		if (thread_id) {
			conditions.push(`thread_id = ?${params.length + 1}`);
			params.push(thread_id);
		}

		const where =
			conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
		const row = [
			...this.ctx.storage.sql.exec(
				`SELECT COUNT(*) as total FROM emails ${where}`,
				...params,
			),
		][0] as { total: number } | undefined;

		return row?.total ?? 0;
	}

	// ── Threaded queries (raw SQL — too complex for Drizzle's builder) ──

	async getThreadedEmails(options: GetEmailsOptions = {}) {
		const {
			folder,
			page = 1,
			limit: rawLimit = 25,
		} = options;
		const limit = Math.min(Math.max(rawLimit, 1), 100);

		if (!folder) {
			// Fallback to regular getEmails if no folder specified
			return this.getEmails(options);
		}

		const offset = (page - 1) * limit;

		// Thread grouping strategy:
		// For DRAFT folder: group by in_reply_to (the email being replied to).
		//   This ensures reply-drafts to different emails stay separate, even if
		//   they share a thread_id or subject. New drafts (no in_reply_to) each
		//   get their own group via their unique id.
		// For other folders:
		//   1. Primary: group by thread_id (from email threading headers)
		//   2. Fallback: group by normalized subject (strips Re:/Fwd:/FW: prefixes)
		//      for legacy emails that lack threading headers (thread_id IS NULL).
		const isDraftFolder = folder === Folders.DRAFT;

		if (isDraftFolder) {
			const result = this.ctx.storage.sql.exec(
				`WITH
				folder_emails AS (
					SELECT *,
						COALESCE(in_reply_to, id) as draft_group_key
					FROM emails
					WHERE folder_id = (SELECT id FROM folders WHERE name = ?1 OR id = ?1 LIMIT 1)
				),
				draft_stats AS (
					SELECT
						draft_group_key,
						COUNT(*) as thread_count,
						SUM(CASE WHEN read = 0 THEN 1 ELSE 0 END) as thread_unread_count,
						GROUP_CONCAT(DISTINCT sender) as participants
					FROM folder_emails
					GROUP BY draft_group_key
				),
				latest_per_group AS (
					SELECT
						fe.*,
						ROW_NUMBER() OVER (
							PARTITION BY fe.draft_group_key
							ORDER BY fe.date DESC
						) as rn
					FROM folder_emails fe
				)
				SELECT
					lp.id, lp.subject, lp.sender, lp.recipient, lp.date,
					lp.read, lp.starred, lp.thread_id, lp.folder_id, lp.direction,
					lp.in_reply_to, lp.email_references,
					SUBSTR(lp.body, 1, 300) as snippet,
					ds.thread_count, ds.thread_unread_count, ds.participants
				FROM latest_per_group lp
				JOIN draft_stats ds ON lp.draft_group_key = ds.draft_group_key
				WHERE lp.rn = 1
				ORDER BY lp.date DESC
				LIMIT ?2 OFFSET ?3`,
				folder, limit, offset
			);

			const rows = [...result];
			return rows.map((row: any) => ({
				...row,
				read: !!row.read,
				starred: !!row.starred,
				thread_count: row.thread_count || 1,
				thread_unread_count: row.thread_unread_count || 0,
				participants: row.participants || row.sender,
			}));
		}

		// Non-draft folders: full threading logic
		const result = this.ctx.storage.sql.exec(
			`WITH
			folder_emails AS (
				SELECT *,
					COALESCE(thread_id, id) as raw_thread_id,
					${NORMALIZED_SUBJECT_SQL} as normalized_subject
				FROM emails
				WHERE folder_id = (SELECT id FROM folders WHERE name = ?1 OR id = ?1 LIMIT 1)
				AND (?1 <> 'inbox' OR NOT EXISTS (
					SELECT 1 FROM mail_reminders WHERE thread_key = COALESCE(emails.thread_id, emails.id) AND due_at > unixepoch() * 1000
				))
			),
			thread_to_conversation AS (
				SELECT
					raw_thread_id,
					normalized_subject,
					CASE
						WHEN thread_id IS NOT NULL THEN raw_thread_id
						ELSE MIN(raw_thread_id) OVER (PARTITION BY normalized_subject)
					END as conversation_id
				FROM folder_emails
				GROUP BY raw_thread_id, normalized_subject, thread_id
			),
			all_emails_with_conversation AS (
				SELECT
					e.*,
					COALESCE(tc.conversation_id, COALESCE(e.thread_id, e.id)) as conversation_id
				FROM emails e
				LEFT JOIN thread_to_conversation tc
					ON COALESCE(e.thread_id, e.id) = tc.raw_thread_id
			),
			conversation_stats AS (
				SELECT
					conversation_id,
					COUNT(*) as thread_count,
					SUM(CASE WHEN read = 0 THEN 1 ELSE 0 END) as thread_unread_count,
					SUM(CASE WHEN read = 1 THEN 1 ELSE 0 END) as thread_read_count,
					GROUP_CONCAT(DISTINCT sender) as participants,
					SUM(CASE WHEN folder_id = (SELECT id FROM folders WHERE name = 'draft' LIMIT 1) THEN 1 ELSE 0 END) as has_draft
				FROM all_emails_with_conversation
				WHERE conversation_id IN (
					SELECT DISTINCT conversation_id FROM all_emails_with_conversation
					WHERE folder_id = (SELECT id FROM folders WHERE name = ?1 OR id = ?1 LIMIT 1)

				)
				GROUP BY conversation_id
			),
			latest_message_per_conversation AS (
				SELECT
					conversation_id,
					folder_id,
					ROW_NUMBER() OVER (PARTITION BY conversation_id ORDER BY date DESC) as rn
				FROM all_emails_with_conversation
			),
			latest_in_folder AS (
				SELECT
					fe.*,
					COALESCE(tc.conversation_id, fe.raw_thread_id) as conversation_id,
					ROW_NUMBER() OVER (
						PARTITION BY COALESCE(tc.conversation_id, fe.raw_thread_id)
						ORDER BY fe.date DESC
					) as rn
				FROM folder_emails fe
				LEFT JOIN thread_to_conversation tc
					ON fe.raw_thread_id = tc.raw_thread_id
			)
			SELECT
				lif.id, lif.subject, lif.sender, lif.recipient, lif.date,
				lif.read, lif.starred, lif.thread_id, lif.folder_id, lif.direction,
				lif.in_reply_to, lif.email_references, lif.customer_segment,
				SUBSTR(lif.body, 1, 300) as snippet,
				cs.thread_count, cs.thread_unread_count, cs.participants,
				CASE WHEN ?1 = 'inbox' THEN mr.due_at END AS reminder_due_at,
				CASE WHEN lmc.folder_id != (SELECT id FROM folders WHERE name = 'sent' LIMIT 1)
					AND lmc.folder_id != (SELECT id FROM folders WHERE name = 'draft' LIMIT 1)
					AND cs.thread_read_count > 0
					THEN 1 ELSE 0 END as needs_reply,
				CASE WHEN cs.has_draft > 0 THEN 1 ELSE 0 END as has_draft
			FROM latest_in_folder lif
			JOIN conversation_stats cs ON lif.conversation_id = cs.conversation_id
			LEFT JOIN latest_message_per_conversation lmc
				ON lmc.conversation_id = lif.conversation_id AND lmc.rn = 1
			LEFT JOIN mail_reminders mr
				ON mr.thread_key = COALESCE(lif.thread_id, lif.id) AND mr.due_at <= unixepoch() * 1000
			WHERE lif.rn = 1
			ORDER BY CASE WHEN ?1 = 'inbox' AND mr.due_at IS NOT NULL
				THEN MAX(lif.date, strftime('%Y-%m-%dT%H:%M:%fZ', mr.due_at / 1000.0, 'unixepoch'))
				ELSE lif.date END DESC, lif.id DESC
			LIMIT ?2 OFFSET ?3`,
			folder, limit, offset
		);

		const rows = [...result];
		return rows.map((row: any) => ({
			...row,
			read: !!row.read,
			starred: !!row.starred,
			thread_count: row.thread_count || 1,
			thread_unread_count: row.thread_unread_count || 0,
			participants: row.participants || row.sender,
			needs_reply: !!row.needs_reply,
			has_draft: !!row.has_draft,
		}));
	}

	/**
	 * Count threaded conversations in a folder (for pagination).
	 * Returns the number of conversation groups, not individual emails.
	 */
	async countThreadedEmails(folder: string) {
		const isDraftFolder = folder === Folders.DRAFT;

		if (isDraftFolder) {
			const row = [
				...this.ctx.storage.sql.exec(
					`SELECT COUNT(DISTINCT COALESCE(in_reply_to, id)) as total
					 FROM emails
					 WHERE folder_id = (SELECT id FROM folders WHERE name = ?1 OR id = ?1 LIMIT 1)
`,
					folder,
				),
			][0] as { total: number } | undefined;
			return row?.total ?? 0;
		}

		const row = [
			...this.ctx.storage.sql.exec(
				`WITH
				folder_emails AS (
					SELECT
						COALESCE(thread_id, id) as raw_thread_id,
						thread_id,
					${NORMALIZED_SUBJECT_SQL} as normalized_subject
					FROM emails
					WHERE folder_id = (SELECT id FROM folders WHERE name = ?1 OR id = ?1 LIMIT 1)
				AND (?1 <> 'inbox' OR NOT EXISTS (
					SELECT 1 FROM mail_reminders WHERE thread_key = COALESCE(emails.thread_id, emails.id) AND due_at > unixepoch() * 1000
				))
				),
				thread_to_conversation AS (
					SELECT
						raw_thread_id,
						CASE
							WHEN thread_id IS NOT NULL THEN raw_thread_id
							WHEN normalized_subject != '' THEN MIN(raw_thread_id) OVER (PARTITION BY normalized_subject)
							ELSE raw_thread_id
						END as conversation_id
					FROM folder_emails
					GROUP BY raw_thread_id, normalized_subject, thread_id
				)
				SELECT COUNT(DISTINCT conversation_id) as total
				FROM thread_to_conversation`,
				folder,
			),
		][0] as { total: number } | undefined;
		return row?.total ?? 0;
	}

	// ── Single email operations (Drizzle) ──────────────────────────

	async getEmail(id: string) {
		const email = this.db
			.select()
			.from(schema.emails)
			.where(eq(schema.emails.id, id))
			.get();

		if (!email) return null;

		const emailAttachments = this.db
			.select()
			.from(schema.attachments)
			.where(eq(schema.attachments.email_id, id))
			.all();

		return {
			...email,
			read: !!email.read,
			starred: !!email.starred,
			attachments: emailAttachments,
		};
	}

	/**
	 * Fetch all emails in a thread with full bodies and attachments in
	 * two queries (one for emails, one for attachments) instead of
	 * N+1 individual getEmail calls.
	 */
	async getThreadEmails(threadId: string) {
		const emailRows = [
			...this.ctx.storage.sql.exec(
				`SELECT * FROM emails WHERE thread_id = ?1 ORDER BY date ASC`,
				threadId,
			),
		] as any[];

		if (emailRows.length === 0) return [];

		const emailIds = emailRows.map((e) => e.id as string);

		// Batch-fetch all attachments for the thread in a single query
		const placeholders = emailIds.map((_, i) => `?${i + 1}`).join(",");
		const attachmentRows = [
			...this.ctx.storage.sql.exec(
				`SELECT * FROM attachments WHERE email_id IN (${placeholders})`,
				...emailIds,
			),
		] as any[];

		// Group attachments by email_id
		const attachmentsByEmail = new Map<string, any[]>();
		for (const att of attachmentRows) {
			const list = attachmentsByEmail.get(att.email_id) || [];
			list.push(att);
			attachmentsByEmail.set(att.email_id, list);
		}

		return emailRows.map((email) => ({
			...email,
			read: !!email.read,
			starred: !!email.starred,
			attachments: attachmentsByEmail.get(email.id) || [],
		}));
	}

	async updateEmail(
		id: string,
		{ read, starred }: { read?: boolean; starred?: boolean },
	) {
		const data: { read?: number; starred?: number } = {};
		if (read !== undefined) {
			data.read = read ? 1 : 0;
		}
		if (starred !== undefined) {
			data.starred = starred ? 1 : 0;
		}

		if (Object.keys(data).length === 0) {
			return this.getEmail(id);
		}

		this.db
			.update(schema.emails)
			.set(data)
			.where(eq(schema.emails.id, id))
			.run();

		return this.getEmail(id);
	}

	async markThreadRead(threadId: string) {
		this.ctx.storage.sql.exec(
			`UPDATE emails SET read = 1 WHERE thread_id = ? AND read = 0`,
			threadId,
		);
		return { threadId, markedRead: true };
	}

	async deleteEmail(id: string, expectedFolder?: string) {
		const email = this.db
			.select({ folder: schema.emails.folder_id })
			.from(schema.emails)
			.where(eq(schema.emails.id, id))
			.get();

		if (!email || (expectedFolder && expectedFolder !== email.folder)) return null;

		const emailAttachments = this.db
			.select({
				id: schema.attachments.id,
				filename: schema.attachments.filename,
			})
			.from(schema.attachments)
			.where(eq(schema.attachments.email_id, id))
			.all();

		this.db
			.delete(schema.emails)
			.where(eq(schema.emails.id, id))
			.run();

		return emailAttachments;
	}

	async getAttachment(id: string) {
		return (
			this.db
				.select()
				.from(schema.attachments)
				.where(eq(schema.attachments.id, id))
				.get() ?? null
		);
	}

	// ── Folders (Drizzle) ──────────────────────────────────────────

	async getSupportQueue(mailboxId: string, state: SupportState, page = 1) {
		const size = 25;
		const count = this.ctx.storage.sql.exec<{ n: number }>(`${supportThreadsSql()} SELECT COUNT(*) AS n FROM support_queue WHERE support_state = ?2`, mailboxId, state).one().n;
		const emails = [...this.ctx.storage.sql.exec(`
			${supportThreadsSql()}
			SELECT id, subject, sender, recipient, date, read, starred, thread_id, direction, folder_id, last_inbound_id AS support_revision
			FROM support_queue WHERE support_state = ?2 ORDER BY observed_at DESC, observed_sequence DESC, id DESC LIMIT ?3 OFFSET ?4`,
			mailboxId, state, size, (page - 1) * size,
		)].map((row) => ({ ...row, read: Boolean(row.read), starred: Boolean(row.starred) }));
		return { emails, totalCount: count };
	}

	#getSupportSnapshot(mailboxId: string, emailId: string) {
		return this.ctx.storage.sql.exec<SupportSnapshot>(`
			${supportThreadsSql("AND COALESCE(thread_id, id) = (SELECT COALESCE(thread_id, id) FROM emails WHERE id = ?2 AND folder_id NOT IN ('draft', 'trash', 'spam'))")}
			SELECT thread_key, support_state, last_inbound_id, last_inbound_date, last_inbound_sequence FROM support_queue`, mailboxId, emailId).toArray()[0];
	}

	#withSupportRevisions<T extends { id: unknown }>(rows: T[], mailboxId?: string) {
		if (!mailboxId || !rows.length) return rows;
		// One JSON parameter also supports the existing 100-result search page without 101 bindings.
		const ids = "SELECT value FROM json_each(?2)";
		const scope = `AND COALESCE(thread_id,id) IN (SELECT COALESCE(thread_id,id) FROM emails WHERE id IN (${ids}))`;
		const revisions = new Map(this.ctx.storage.sql.exec<{ id: string; support_revision: string | null }>(`
			${supportThreadsSql(scope)}
			SELECT e.id, s.last_inbound_id AS support_revision FROM emails e
			LEFT JOIN support_queue s ON s.thread_key = COALESCE(e.thread_id,e.id)
			WHERE e.id IN (${ids})`, mailboxId, JSON.stringify(rows.map(row => String(row.id)))).toArray().map(row => [row.id, row.support_revision]));
		return rows.map(row => ({ ...row, support_revision: revisions.get(String(row.id)) ?? null }));
	}

	async getSupportState(mailboxId: string, emailId: string) {
		const row = this.#getSupportSnapshot(mailboxId, emailId);
		return row ? { state: row.support_state, revision: row.last_inbound_id } : null;
	}

	#writeSupportState(row: SupportSnapshot, state: SupportState) {
		this.ctx.storage.sql.exec(`INSERT INTO support_threads (thread_key, state, last_inbound_id, last_inbound_date, last_inbound_sequence) VALUES (?, ?, ?, ?, ?)
			ON CONFLICT(thread_key) DO UPDATE SET state = excluded.state, last_inbound_id = excluded.last_inbound_id, last_inbound_date = excluded.last_inbound_date, last_inbound_sequence = excluded.last_inbound_sequence`,
			row.thread_key, state, row.last_inbound_id, row.last_inbound_date, row.last_inbound_sequence);
	}

	async setSupportState(mailboxId: string, emailId: string, state: SupportState, revision: string | null) {
		return this.ctx.storage.transactionSync(() => {
			const row = this.#getSupportSnapshot(mailboxId, emailId);
			if (!row) return "missing";
			if (row.last_inbound_id !== revision) return "changed";
			this.#writeSupportState(row, state);
			return "saved";
		});
	}

	#getCustomerDomains(): CustomerDomains | null {
		const row = this.ctx.storage.sql.exec<{ value: string }>("SELECT value FROM mail_customer_domains WHERE id = 1").toArray()[0];
		return row ? JSON.parse(row.value) as CustomerDomains : null;
	}

	async setCustomerDomains(value: CustomerDomains | null) {
		const sql = this.ctx.storage.sql;
		if (!value) sql.exec("DELETE FROM mail_customer_domains WHERE id = 1");
		else sql.exec("INSERT INTO mail_customer_domains (id, value) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET value = excluded.value", JSON.stringify(value));
	}

 async manageMailDefinition(change:DefinitionChange){return this.ctx.storage.transactionSync(()=>applyDefinitionChange(this.ctx.storage.sql,change));}

	async listMailOrganization() {
		const sql = this.ctx.storage.sql;
		return {
			customerDomains: this.#getCustomerDomains(),
			labels: sql.exec<MailLabel>("SELECT id, name FROM mail_labels ORDER BY name, id").toArray(),
			rules: sql.exec("SELECT id, domain, subject, label_id AS labelId, segment, enabled FROM mail_rules ORDER BY rowid").toArray()
				.map((row) => ({ ...row, enabled: Boolean(row.enabled) } as OrganizationRule)),
		};
	}

	async putMailLabel(label: MailLabel) {
		return this.ctx.storage.transactionSync(() => {
			const sql = this.ctx.storage.sql;
			if (sql.exec("SELECT id FROM mail_labels WHERE id <> ? AND name = ?", label.id, label.name).toArray().length) return "duplicate";
			if (sql.exec<{ n: number }>("SELECT count(*) AS n FROM mail_labels WHERE id <> ?", label.id).one().n >= 50) return "limit";
			sql.exec("INSERT INTO mail_labels (id, name) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name", label.id, label.name);
			return "saved";
		});
	}

	async deleteMailLabel(id: string) {
		return this.ctx.storage.transactionSync(() => {
			const sql = this.ctx.storage.sql;
			if (sql.exec("SELECT id FROM mail_rules WHERE label_id = ? LIMIT 1", id).toArray().length) return false;
			sql.exec("DELETE FROM mail_labels WHERE id = ?", id);
			return true;
		});
	}

	async putMailRule(rule: OrganizationRule) {
		return this.ctx.storage.transactionSync(() => {
			const sql = this.ctx.storage.sql;
			if (rule.labelId && !sql.exec("SELECT id FROM mail_labels WHERE id = ?", rule.labelId).toArray().length) return "label_missing";
			if (sql.exec<{ n: number }>("SELECT count(*) AS n FROM mail_rules WHERE id <> ?", rule.id).one().n >= 50) return "limit";
			sql.exec(`INSERT INTO mail_rules (id, domain, subject, label_id, segment, enabled) VALUES (?, ?, ?, ?, ?, ?)
				ON CONFLICT(id) DO UPDATE SET domain = excluded.domain, subject = excluded.subject,
				label_id = excluded.label_id, segment = excluded.segment, enabled = excluded.enabled`,
				rule.id, rule.domain, rule.subject, rule.labelId, rule.segment, Number(rule.enabled));
			return "saved";
		});
	}

	async deleteMailRule(id: string) {
		this.ctx.storage.sql.exec("DELETE FROM mail_rules WHERE id = ?", id);
	}

	async previewMailRule(mailbox: string, rule: OrganizationRule, page: number) {
		const sql = this.ctx.storage.sql;
		const where = `FROM emails WHERE (direction = 'incoming' OR (direction IS NULL AND lower(sender) <> lower(?3) AND folder_id <> 'sent'))
			AND folder_id NOT IN ('draft', 'trash', 'spam')
			AND (?1 = '' OR (instr(sender, '@') > 1 AND lower(substr(trim(sender), instr(trim(sender), '@') + 1)) = ?1))
			AND (?2 = '' OR instr(lower(subject), lower(?2)) > 0)`;
		const totalCount = sql.exec<{ n: number }>(`SELECT count(*) AS n ${where}`, rule.domain, rule.subject, mailbox).one().n;
		const emails = sql.exec<{ id: string; sender: string; recipient: string; folder_id: string; direction: string|null; subject: string; date: string }>(`SELECT id, sender, recipient, folder_id, direction, subject, date ${where} ORDER BY date DESC, id DESC LIMIT 25 OFFSET ?4`,
			rule.domain, rule.subject, mailbox, (page - 1) * 25).toArray();
		return { emails: this.#withSupportRevisions(emails, mailbox), totalCount };
	}

	async listOrganizedMessages(labelId: string | null, page: number, mailboxId?: string) {
		const sql = this.ctx.storage.sql;
		const source = labelId
			? "JOIN mail_label_assignments a ON a.email_id = e.id WHERE a.label_id = ?1"
			: "JOIN mail_reminders a ON a.anchor_id = e.id WHERE ?1 IS NULL AND e.folder_id = 'inbox'";
		const fields = "e.id, e.sender, e.recipient, e.folder_id, e.direction, e.subject, e.date";
		const totalCount = sql.exec<{ n: number }>(`SELECT count(*) AS n FROM emails e ${source}`, labelId).one().n;
		const emails = sql.exec<{ id: string; sender: string; recipient: string; folder_id: string; direction: string|null; subject: string; date: string }>(`SELECT ${fields}${labelId ? "" : ", a.due_at AS dueAt"} FROM emails e ${source}
			ORDER BY ${labelId ? "e.date DESC" : "a.due_at ASC"}, e.id DESC LIMIT 25 OFFSET ?2`, labelId, (page - 1) * 25).toArray();
		return { emails: this.#withSupportRevisions(emails, mailboxId), totalCount };
	}

	async getEmailOrganization(emailId: string) {
		const sql = this.ctx.storage.sql;
		const target = sql.exec<{ thread_key: string }>(
			"SELECT COALESCE(thread_id, id) AS thread_key FROM emails WHERE id = ?", emailId,
		).toArray()[0];
		if (!target) return null;
		return {
			labelIds: sql.exec<{ id: string }>("SELECT label_id AS id FROM mail_label_assignments WHERE email_id = ?", emailId).toArray().map(({ id }) => id),
			dueAt: sql.exec<{ due_at: number }>("SELECT due_at FROM mail_reminders WHERE thread_key = ?", target.thread_key).toArray()[0]?.due_at ?? null,
		};
	}

	async setEmailLabel(emailId: string, labelId: string, active: boolean) {
		return this.ctx.storage.transactionSync(() => {
			const sql = this.ctx.storage.sql;
			if (!sql.exec("SELECT id FROM emails WHERE id = ?", emailId).toArray().length
				|| !sql.exec("SELECT id FROM mail_labels WHERE id = ?", labelId).toArray().length) return false;
			if (active) sql.exec("INSERT OR IGNORE INTO mail_label_assignments (label_id, email_id) VALUES (?, ?)", labelId, emailId);
			else sql.exec("DELETE FROM mail_label_assignments WHERE label_id = ? AND email_id = ?", labelId, emailId);
			return true;
		});
	}

	async setEmailReminder(emailId: string, dueAt: number | null) {
		return this.ctx.storage.transactionSync(() => {
			const sql = this.ctx.storage.sql;
			const target = sql.exec<{ thread_key: string }>(
				"SELECT COALESCE(thread_id, id) AS thread_key FROM emails WHERE id = ? AND folder_id = 'inbox'", emailId,
			).toArray()[0];
			if (!target) return false;
			if (dueAt === null) sql.exec("DELETE FROM mail_reminders WHERE thread_key = ?", target.thread_key);
			else sql.exec(`INSERT INTO mail_reminders (thread_key, anchor_id, due_at) VALUES (?, ?, ?)
				ON CONFLICT(thread_key) DO UPDATE SET anchor_id = excluded.anchor_id, due_at = excluded.due_at`, target.thread_key, emailId, dueAt);
			return true;
		});
	}

	async listReplyTemplates() {
		return this.ctx.storage.sql.exec<ReplyTemplate>("SELECT id, name, body FROM reply_templates ORDER BY name COLLATE NOCASE, id").toArray();
	}

	async putReplyTemplate(template: ReplyTemplate) {
		return this.ctx.storage.transactionSync(() => {
			const count = this.ctx.storage.sql.exec<{ n: number }>("SELECT count(*) AS n FROM reply_templates WHERE id != ?", template.id).one().n;
			if (count >= 20) return false;
			this.ctx.storage.sql.exec(`INSERT INTO reply_templates (id, name, body) VALUES (?, ?, ?)
				ON CONFLICT(id) DO UPDATE SET name = excluded.name, body = excluded.body`, template.id, template.name, template.body);
			return true;
		});
	}

	async deleteReplyTemplate(id: string) {
		this.ctx.storage.sql.exec("DELETE FROM reply_templates WHERE id = ?", id);
	}

	async getFolders(supportMailboxId?: string) {
		const result = this.db
			.select({
				id: schema.folders.id,
				name: schema.folders.name,
				unreadCount: sql<number>`COALESCE(SUM(CASE WHEN ${schema.emails.read} = 0 THEN 1 ELSE 0 END), 0)`.mapWith(Number),
			})
			.from(schema.folders)
			.leftJoin(schema.emails, eq(schema.emails.folder_id, schema.folders.id))
			.groupBy(schema.folders.id, schema.folders.name)
			.all();
		if (!supportMailboxId) return result;
		const { n: pendingCount } = this.ctx.storage.sql.exec<{ n: number }>(
			`${supportThreadsSql()} SELECT COUNT(*) AS n FROM support_queue WHERE support_state = 'pending'`, supportMailboxId,
		).one();
		return result.map((folder) => folder.id === Folders.INBOX ? { ...folder, pendingCount } : folder);
	}

	async createFolder(id: string, name: string, is_deletable: number = 1) {
		try {
			const result = this.db
				.insert(schema.folders)
				.values({ id, name, is_deletable })
				.returning({ id: schema.folders.id, name: schema.folders.name })
				.get();
			return { ...result, unreadCount: 0 };
		} catch (e: unknown) {
			if (e instanceof Error && e.message.includes("UNIQUE constraint failed")) {
				return null;
			}
			throw e;
		}
	}

	async updateFolder(id: string, name: string) {
		const result = this.db
			.update(schema.folders)
			.set({ name })
			.where(eq(schema.folders.id, id))
			.returning({ id: schema.folders.id, name: schema.folders.name })
			.get();
		return result;
	}

	async deleteFolder(id: string) {
		const folder = this.db
			.select({ is_deletable: schema.folders.is_deletable })
			.from(schema.folders)
			.where(eq(schema.folders.id, id))
			.get();

		if (!folder || folder.is_deletable === 0) {
			return false;
		}

		this.db
			.delete(schema.folders)
			.where(eq(schema.folders.id, id))
			.run();

		return true;
	}

	async moveEmail(id: string, folderId: string, protectDraft = false) {
		const folder = this.db
			.select({ id: schema.folders.id })
			.from(schema.folders)
			.where(eq(schema.folders.id, folderId))
			.get();

		if (!folder) return false;

		return this.ctx.storage.transactionSync(() => {
			const moved = this.db.update(schema.emails).set({ folder_id: folderId }).where(protectDraft ? and(eq(schema.emails.id, id), ne(schema.emails.folder_id, Folders.DRAFT)) : eq(schema.emails.id, id)).returning({ id: schema.emails.id }).get();
			if (!moved) return false;
			if (folderId !== Folders.INBOX) {
				this.ctx.storage.sql.exec("DELETE FROM mail_reminders WHERE anchor_id = ?", id);
			}
			return true;
		});
	}

	// ── Search (raw SQL — dynamic condition builder) ───────────────

	/**
	 * Build WHERE conditions and params for search queries.
	 * Shared between searchEmails and countSearchResults.
	 */
	#buildSearchConditions(
		options: SearchFilterOptions,
		tableAlias = "",
	): { conditions: string[]; params: (string | number)[] } {
		const { query, folder, from, to, subject, date_start, date_end, is_read, is_starred, has_attachment, customer_segment } = options;
		const prefix = tableAlias ? `${tableAlias}.` : "";
		const conditions: string[] = [];
		const params: (string | number)[] = [];
		let paramIdx = 0;

		const addParam = (value: string | number) => {
			paramIdx++;
			params.push(value);
			return `?${paramIdx}`;
		};

		if (query) {
			const p1 = addParam(`%${query}%`);
			const p2 = addParam(`%${query}%`);
			const p3 = addParam(`%${query}%`);
			const p4 = addParam(`%${query}%`);
			conditions.push(`(${prefix}subject LIKE ${p1} OR ${prefix}body LIKE ${p2} OR ${prefix}sender LIKE ${p3} OR ${prefix}recipient LIKE ${p4} OR ${prefix}cc LIKE ${p4} OR ${prefix}bcc LIKE ${p4})`);
		}
		if (folder) {
			const p = addParam(folder);
			conditions.push(`${prefix}folder_id = (SELECT id FROM folders WHERE name = ${p} OR id = ${p} LIMIT 1)`);
		}
		if (from) { const p = addParam(`%${from}%`); conditions.push(`${prefix}sender LIKE ${p}`); }
		if (to) { const p = addParam(`%${to}%`); conditions.push(`(${prefix}recipient LIKE ${p} OR ${prefix}cc LIKE ${p} OR ${prefix}bcc LIKE ${p})`); }
		if (subject) { const p = addParam(`%${subject}%`); conditions.push(`${prefix}subject LIKE ${p}`); }
		if (date_start) { const p = addParam(date_start); conditions.push(`${prefix}date >= ${p}`); }
		if (date_end) { const p = addParam(date_end); conditions.push(`${prefix}date <= ${p}`); }
		if (is_read !== undefined) { const p = addParam(is_read ? 1 : 0); conditions.push(`${prefix}read = ${p}`); }
		if (is_starred !== undefined) { const p = addParam(is_starred ? 1 : 0); conditions.push(`${prefix}starred = ${p}`); }
		if (has_attachment) { conditions.push(`${prefix}id IN (SELECT DISTINCT email_id FROM attachments)`); }
		if (customer_segment === "business" || customer_segment === "personal") {
			conditions.push(`${prefix}customer_segment = ${addParam(customer_segment)}`);
		}

		return { conditions, params };
	}

	async searchEmails(options: SearchFilterOptions & { page?: number; limit?: number; supportMailboxId?: string }) {
		const { page = 1, limit: rawLimit = 25 } = options;
		const limit = Math.min(Math.max(rawLimit, 1), 100);
		const { conditions, params } = this.#buildSearchConditions(options, "e");

		const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
		const offset = (page - 1) * limit;

		const query = `
			SELECT e.id, e.subject, e.sender, e.recipient, e.cc, e.bcc, e.date,
				e.read, e.starred, e.in_reply_to, e.email_references,
				e.thread_id, e.folder_id, e.direction,
				SUBSTR(e.body, 1, 300) as snippet,
				f.name as folder_name
			FROM emails e
			LEFT JOIN folders f ON e.folder_id = f.id
			${where}
			ORDER BY e.date DESC LIMIT ?${params.length + 1} OFFSET ?${params.length + 2}`;
		params.push(limit, offset);

		const result = this.ctx.storage.sql.exec(query, ...params);
		return this.#withSupportRevisions([...result].map((row: any) => ({
			...row,
			read: !!row.read,
			starred: !!row.starred,
		})), options.supportMailboxId);
	}

	/**
	 * Count total search results matching the given filters (for pagination).
	 */
	async countSearchResults(options: SearchFilterOptions) {
		const { conditions, params } = this.#buildSearchConditions(options);

		const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
		const query = `SELECT COUNT(*) as total FROM emails ${where}`;

		const row = [...this.ctx.storage.sql.exec(query, ...params)][0] as
			| { total: number }
			| undefined;
		return row?.total ?? 0;
	}

	// ── Threading helpers (raw SQL) ────────────────────────────────

	async findThreadByMessageIds(ids: string[]): Promise<string | null> {
		const candidates = [...new Set(ids)].slice(0, 100);
		if (candidates.length === 0) return null;
		const placeholders = candidates.map(() => "?").join(", ");
		const matches = [...this.ctx.storage.sql.exec<{ message_id: string; thread_id: string }>(
			`SELECT message_id, thread_id FROM emails
			 WHERE message_id IN (${placeholders}) AND thread_id IS NOT NULL
			 ORDER BY date DESC`,
			...candidates,
		)];
		for (const id of candidates) {
			const row = matches.find((entry) => entry.message_id === id);
			if (row) return row.thread_id;
		}
		return null;
	}

	async findThreadBySubject(subject: string, senderAddress?: string): Promise<string | null> {
		const normalized = subject
			.replace(/^(?:(?:re|fwd?|fw|aw|wg|r[eé]f|sv)\s*:\s*)+/i, "")
			.trim()
			.toLowerCase();

		if (!normalized) return null;

		const result = this.ctx.storage.sql.exec(
			`SELECT thread_id, subject,
			        GROUP_CONCAT(DISTINCT LOWER(sender)) as senders,
			        GROUP_CONCAT(DISTINCT LOWER(recipient)) as recipients
			 FROM emails
			 WHERE thread_id IS NOT NULL
			   AND thread_id != id
			   AND date >= datetime('now', '-7 days')
			 GROUP BY thread_id
			 ORDER BY MAX(date) DESC
			 LIMIT 50`,
		);

		const normalizedSender = senderAddress?.toLowerCase().trim();

		for (const row of result) {
			const rowSubject = String((row as any).subject || "")
				.replace(/^(?:(?:re|fwd?|fw|aw|wg|r[eé]f|sv)\s*:\s*)+/i, "")
				.trim()
				.toLowerCase();
			if (rowSubject !== normalized) continue;

			if (normalizedSender) {
				const threadSenders = String((row as any).senders || "");
				const threadRecipients = String((row as any).recipients || "");
				const allParticipants = `${threadSenders},${threadRecipients}`;
				if (!allParticipants.includes(normalizedSender)) {
					continue;
				}
			}

			return String((row as any).thread_id);
		}
		return null;
	}

	// ── Rate limiting (raw SQL) ────────────────────────────────────

	/**
	 * Check if the mailbox has exceeded the send rate limit.
	 * Limits: 20 emails per hour, 100 per day per mailbox.
	 * Returns null if under limit, or an error message string if exceeded.
	 */
	async checkSendRateLimit(): Promise<string | null> {
		// Normalize stored timestamps before comparing the rolling send windows.
		const hourRow = [...this.ctx.storage.sql.exec(
			`SELECT COUNT(*) as cnt FROM emails
			 WHERE folder_id = ?1
			   AND julianday(date) >= julianday('now', '-1 hour')`,
			Folders.SENT,
		)][0] as { cnt: number } | undefined;

		if ((hourRow?.cnt ?? 0) >= 20) {
			return "Rate limit exceeded: max 20 emails per hour per mailbox";
		}

		const dayRow = [...this.ctx.storage.sql.exec(
			`SELECT COUNT(*) as cnt FROM emails
			 WHERE folder_id = ?1
			   AND julianday(date) >= julianday('now', '-1 day')`,
			Folders.SENT,
		)][0] as { cnt: number } | undefined;

		if ((dayRow?.cnt ?? 0) >= 100) {
			return "Rate limit exceeded: max 100 emails per day per mailbox";
		}

		return null;
	}

	// ── Email creation (Drizzle) ───────────────────────────────────

	async claimInboxAutomation(key: string): Promise<boolean> {
		const rows = this.ctx.storage.sql.exec(
			"INSERT INTO inbox_automation_attempts (key, started_at, status) VALUES (?, ?, 'started') ON CONFLICT(key) DO NOTHING RETURNING key",
			key, Date.now(),
		);
		return rows.toArray().length === 1;
	}

	async getBulkForwardResult(key: string): Promise<ForwardResult | undefined> {
		const row = this.ctx.storage.sql.exec<{ status: string }>(
			"SELECT status FROM inbox_automation_attempts WHERE key = ?", key,
		).toArray()[0];
		if (!row) return undefined;
		if (row.status === "submitted_needs_check") return { status: "submitted", cleanupFailed: true };
		if (row.status === "submitted" || row.status === "rejected") return { status: row.status };
		return { status: "unknown" };
	}

	async claimBulkForward(key: string): Promise<ForwardResult | undefined> {
		if (await this.claimInboxAutomation(key)) return undefined;
		return await this.getBulkForwardResult(key) ?? { status: "unknown" };
	}

	async finishBulkForward(key: string, result: ForwardResult): Promise<void> {
		const status = result.cleanupFailed ? "submitted_needs_check" : result.status;
		this.ctx.storage.sql.exec(
			"UPDATE inbox_automation_attempts SET status = ? WHERE key = ? AND status IN ('started', 'submitted_needs_check')", status, key,
		);
	}

	async issueMcpGrant(grant: { mailbox: string; digest: string; expiresAt: number }): Promise<void> {
		await this.ctx.storage.put("operator-mcp-grant", grant);
	}

	async hasMcpGrant(mailbox: string, digest: string): Promise<boolean> {
		const grant = await this.ctx.storage.get<{ mailbox: string; digest: string; expiresAt: number }>("operator-mcp-grant");
		return !!grant && grant.mailbox === mailbox && grant.expiresAt > Date.now() && grant.digest === digest;
	}

	async claimScopedAiDraft(key: string, maximum: number): Promise<"ok" | "duplicate" | "limit"> {
		const day = new Date().toISOString().slice(0, 10);
		const start = "ai-draft-usage:" + day + ":";
		const end = "ai-draft-usage:" + day + ";";
		return this.ctx.storage.transactionSync(() => {
			const sql = this.ctx.storage.sql;
			if (sql.exec("SELECT 1 FROM inbox_automation_attempts WHERE key = ?", key).toArray().length) return "duplicate";
			const { used } = sql.exec<{ used: number }>(
				"SELECT COUNT(*) AS used FROM inbox_automation_attempts WHERE key >= ? AND key < ?", start, end,
			).one();
			if (used >= maximum) return "limit";
			const now = Date.now();
			sql.exec("INSERT INTO inbox_automation_attempts (key, started_at, status) VALUES (?, ?, 'started'), (?, ?, 'started')",
				key, now, start + crypto.randomUUID(), now,
			);
			return "ok";
		});
	}

	async finishInboxAutomation(key: string, success: boolean): Promise<void> {
		this.ctx.storage.sql.exec(
			"UPDATE inbox_automation_attempts SET status = ? WHERE key = ? AND status = 'started'",
			success ? "completed" : "failed_or_unknown", key,
		);
	}

	async createEmail(
		folder: string,
		email: EmailData,
		attachments: AttachmentData[],
		manualReply?: { mailboxId: string; originalId: string },
	) {
		// Resolve folder name or ID to the actual folder ID.
		const folderRow = this.db
			.select({ id: schema.folders.id })
			.from(schema.folders)
			.where(or(eq(schema.folders.id, folder), eq(schema.folders.name, folder)))
			.limit(1)
			.get();

		if (!folderRow) {
			throw new Error(
				`createEmail: folder "${folder}" not found. ` +
					"Ensure the folder exists before inserting an email.",
			);
		}

		const folderId = folderRow.id;
		const isSent = folderId === Folders.SENT;

		const isReceived = folderId === Folders.INBOX;
		this.ctx.storage.transactionSync(() => {
			const sql = this.ctx.storage.sql;
			const rules = isReceived ? sql.exec(
				"SELECT id, domain, subject, label_id AS labelId, segment FROM mail_rules WHERE enabled = 1 ORDER BY rowid",
			).toArray().map((rule) => ({ ...rule, enabled: true } as OrganizationRule)).filter(
				(rule) => matchesRule(rule, email.sender, email.subject),
			) : [];
			const localDomains = isReceived ? this.#getCustomerDomains() : null;
			const receiveSequence = isReceived
				? this.ctx.storage.sql.exec<{ sequence: number }>(
					"UPDATE support_receive_clock SET sequence = sequence + 1 WHERE id = 1 RETURNING sequence",
				).one().sequence
				: null;
			if (isSent && manualReply) {
				const snapshot = this.#getSupportSnapshot(manualReply.mailboxId, manualReply.originalId);
				if (snapshot?.last_inbound_id === manualReply.originalId) {
					this.#writeSupportState(snapshot, "done");
					sql.exec(
						"UPDATE emails SET read = 1 WHERE COALESCE(thread_id, id) = ? AND read = 0 AND folder_id NOT IN ('draft', 'trash', 'spam')",
						snapshot.thread_key,
					);
				} else if (snapshot?.support_state === "pending") {
					// Filing an outgoing reply to an older message must not hide a newer pending inbound.
					this.#writeSupportState(snapshot, "pending");
				}
			}
			// Sent emails are always read — the sender obviously knows what they wrote.
			// This prevents sent replies from inflating thread_unread_count.
			this.db
				.insert(schema.emails)
				.values({
					id: email.id,
					folder_id: folderId,
					subject: email.subject,
					sender: email.sender,
					recipient: email.recipient,
					cc: email.cc ?? null,
					bcc: email.bcc ?? null,
					date: email.date,
					read: isSent ? 1 : (email.read ? 1 : 0),
					starred: email.starred ? 1 : 0,
					body: email.body,
					in_reply_to: email.in_reply_to ?? null,
					email_references: email.email_references ?? null,
					thread_id: email.thread_id ?? null,
					message_id: email.message_id ?? null,
					raw_headers: email.raw_headers ?? null,
					customer_segment: rules.find((rule) => rule.segment)?.segment ?? (localDomains ? classifyCustomer(email.sender, localDomains) : email.customer_segment ?? null),
					direction: folderId === Folders.INBOX ? "incoming" : isSent ? "outgoing" : null,
					received_at: isReceived ? new Date().toISOString() : null,
					receive_sequence: receiveSequence,
				})
				.run();

			if (attachments.length > 0) {
				this.db.insert(schema.attachments).values(attachments).run();
			}
			if (isReceived && email.thread_id) {
				sql.exec("DELETE FROM mail_reminders WHERE thread_key = ? AND due_at > unixepoch() * 1000", email.thread_id);
			}
			for (const rule of rules) {
				if (rule.labelId) sql.exec("INSERT OR IGNORE INTO mail_label_assignments (label_id, email_id) VALUES (?, ?)", rule.labelId, email.id);
			}
		});
        // Index failure must not make an accepted/stored email appear to have failed.
        try { this.contacts().record({...email,folder_id:folderId,direction:isReceived?'incoming':isSent?'outgoing':null},this.env.EMAIL_ADDRESSES??[]); }
        catch { console.warn('Contact index deferred; bounded sync can recover it.'); }
	}
}
