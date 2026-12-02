import { aiDraftMailbox, DraftUnavailable, productionDraftsPerDay, saveAiReplyDraft } from "./draft-pilot";
import { orderMailServices } from "./lib/order-mail-services";
// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { type Context, Hono } from "hono";
import { cors } from "hono/cors";
import PostalMime from "postal-mime";
import { z } from "zod";
import { sendFromInbox } from "./email-sender";
import { deleteStoredAttachments, storeAttachments, type StoredAttachment } from "./lib/attachments";
import {
	validateSender,
	SenderValidationError,
	providerMessageId,
	buildThreadingHeaders,
	listMailboxes,
} from "./lib/email-helpers";
import { OutboundAttachmentsSchema, SendEmailRequestSchema } from "./lib/schemas";
import { handleReplyEmail, handleForwardEmail } from "./routes/reply-forward";
import { handleBulkForward } from "./routes/bulk-forward";
import { Folders } from "../shared/folders";
import type { Env } from "./types";
import { isActiveMailbox, requireActiveMailbox, requireMailbox, type MailboxContext } from "./lib/mailbox";
import { customerDomains, mailLabel, organizationRule } from "../shared/mail-organization";
import { issueMcpGrant, mcpEnabled } from "./mcp-access";
import { classifyCustomer, configuredAutomation, runInboxAutomation } from "./inbox-automation";

type AppContext = Context<MailboxContext>;

// -- Request body schemas (kept for validation) ---------------------

const CreateMailboxBody = z.object({
	email: z.string().email(),
	name: z.string().min(1),
	settings: z.record(z.string(), z.unknown()).optional(),
});

const DraftBody = z.object({
	to: z.string().optional(),
	cc: z.string().optional(),
	bcc: z.string().optional(),
	subject: z.string().optional(),
	body: z.string(),
	in_reply_to: z.string().optional(),
	thread_id: z.string().optional(),
	draft_id: z.string().optional(),
	attachments: OutboundAttachmentsSchema.optional(),
});

// -- Helpers --------------------------------------------------------

function slugify(text: string) { // can return "" for non-alphanumeric input
	return text.toString().toLowerCase()
		.replace(/\s+/g, "-").replace(/[^\w-]+/g, "")
		.replace(/--+/g, "-").replace(/^-+/, "").replace(/-+$/, "");
}

function intQuery(c: AppContext, key: string): number | undefined {
	const v = c.req.query(key);
	if (!v) return undefined;
	const n = Number(v);
	return Number.isNaN(n) ? undefined : n;
}

function boolQuery(c: AppContext, key: string): boolean | undefined {
	const v = c.req.query(key);
	if (v === undefined || v === "") return undefined;
	return v === "true" || v === "1";
}

// -- App & middleware -----------------------------------------------

const app = new Hono<MailboxContext>();
app.onError((error, c) => {
	if (error instanceof z.ZodError) return c.json({ error: error.issues[0]?.message || "Invalid email data." }, 400);
	console.error(error);
	return c.text("Internal Server Error", 500);
});
app.use("/api/*", cors({
	origin: (origin) => {
		// Same-origin requests have no Origin header — allow them.
		if (!origin) return origin;
		// In development, allow localhost for Vite dev server.
		try {
			const url = new URL(origin);
			if (url.hostname === "localhost" || url.hostname === "127.0.0.1") return origin;
		} catch { /* invalid origin */ }
		// Block all other cross-origin requests. The app is served from the
		// same origin as the API, so legitimate browser requests never send
		// an Origin header. Returning undefined omits Access-Control-Allow-Origin.
		return undefined;
	},
}));
app.use("/api/v1/mailboxes/:mailboxId/*", requireMailbox);

// -- Config ---------------------------------------------------------

app.get("/api/v1/config", (c) => {
	const domainsRaw = c.env.DOMAINS || "";
	const domains = domainsRaw.split(",").map((d) => d.trim()).filter(Boolean);
	const emailAddresses = c.env.EMAIL_ADDRESSES ?? [];
	const orderMailMailbox = c.env.ORDER_MAIL_OPERATIONS ? c.env.ORDER_MAIL_MAILBOX : undefined;
	return c.json({ domains, emailAddresses, aiDraftMailbox: aiDraftMailbox(c.env), mcpEnabled: mcpEnabled(c.env), orderMailMailbox, orderMailMailboxes: [...orderMailServices(c.env).keys()].filter((mailbox) => isActiveMailbox(c.env, mailbox)) });
});

app.post("/api/v1/mcp-mailbox-access", async (c) => {
	if (!mcpEnabled(c.env)) return c.notFound();
	if (c.req.header("Origin") !== new URL(c.req.url).origin) return c.text("Origin denied", 403);
	const { mailbox } = z.object({ mailbox: z.email().max(254) }).parse(await c.req.json());
	const normalized = mailbox.toLowerCase();
	if (!isActiveMailbox(c.env, normalized)) return c.notFound();
	const grant = await issueMcpGrant(c.env, normalized);
	return c.json(grant, 201, { "Cache-Control": "no-store" });
});

const OrderMailAttempt = z.object({
 status: z.enum(["submitted", "delivered", "bounced", "unknown", "not_sent"]),
 submittedAt: z.number().finite().nullable(), observedAt: z.number().finite().nullable(),
});
const OrderMailView = z.object({
 orderId: z.string(), orderState: z.enum(["paid", "refunded", "recorded", "revoked"]),
 original: OrderMailAttempt, resend: OrderMailAttempt.nullable(), canResend: z.boolean(),
 replacementKind: z.enum(["zip", "download_link"]).optional(),
 resendUnavailable: z.literal("authority_not_connected").optional(),
});

// -- Order email operations (behind the Worker Access check) --------

app.on(["GET", "POST"], "/api/v1/mailboxes/:mailboxId/order-mail", requireActiveMailbox, async (c) => {
	const mailbox = c.req.param("mailboxId")!;
	const ops = orderMailServices(c.env).get(mailbox.toLowerCase());
	if (!ops) {
		return c.json({ error: "Order mail is unavailable for this mailbox" }, 404);
	}
	c.header("Cache-Control", "no-store");
	const order = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
	if (c.req.method === "POST") {
		const origin = c.req.header("Origin");
		if (!origin || origin !== new URL(c.req.url).origin || !/^application\/json(?:;|$)/i.test(c.req.header("Content-Type") ?? "")) {
			return c.json({ error: "Forbidden" }, 403);
		}
		const body = z.object({ orderId: order }).strict().parse(await c.req.json());
		const result = await ops.resend(body.orderId);
		if (result.httpStatus === 404) return c.json({ code: result.result }, 404);
		if (result.httpStatus === 503) return c.json({ code: result.result }, 503);
		if (result.httpStatus === 409) return c.json({ code: result.result }, 409);
		if (result.httpStatus !== 200 || result.result !== "submitted") return c.json({ code: "invalid_response" }, 502);
		return c.json({ result: result.result });
	}
	const result = await ops.lookup(order.parse(c.req.query("orderId")));
	if (result.httpStatus !== 200 || !result.order) return c.json({ error: "Order not found or unavailable" }, 404);
	const view = OrderMailView.safeParse(result.order);
	if (!view.success || view.data.orderId !== c.req.query("orderId")) return c.json({ error: "Invalid order mail response" }, 502);
	return c.json(view.data);
});

// -- Mailboxes ------------------------------------------------------

app.get("/api/v1/mailboxes", async (c) => {
	const allMailboxes = await listMailboxes(c.env.BUCKET);
	return c.json(allMailboxes);
});

app.post("/api/v1/mailboxes", async (c) => {
	const { name, settings, email: rawEmail } = CreateMailboxBody.parse(await c.req.json());
	const email = rawEmail.toLowerCase();
	const allowedAddresses = (c.env.EMAIL_ADDRESSES ?? []) as string[];
	if (allowedAddresses.length > 0 && !allowedAddresses.map((a) => a.toLowerCase()).includes(email)) {
		return c.json({ error: "Mailbox creation is restricted to configured EMAIL_ADDRESSES" }, 403);
	}
	const key = `mailboxes/${email}.json`;
	if (await c.env.BUCKET.head(key)) return c.json({ error: "Mailbox already exists" }, 409);
	const defaultSettings = { fromName: name, forwarding: { enabled: false, email: "" }, signature: { enabled: false, text: "" }, autoReply: { enabled: false, subject: "", message: "" } };
	const finalSettings = { ...defaultSettings, ...settings };
	await c.env.BUCKET.put(key, JSON.stringify(finalSettings));
	const stub = c.env.MAILBOX.get(c.env.MAILBOX.idFromName(email));
	await stub.getFolders();
	return c.json({ id: email, email, name, settings: finalSettings }, 201);
});

app.get("/api/v1/mailboxes/:mailboxId", async (c) => {
	const mailboxId = c.req.param("mailboxId")!;
	const obj = await c.env.BUCKET.get(`mailboxes/${mailboxId}.json`);
	if (!obj) return c.json({ error: "Not found" }, 404);
	return c.json({ id: mailboxId, name: mailboxId, email: mailboxId, settings: await obj.json() });
});

app.put("/api/v1/mailboxes/:mailboxId", async (c) => {
	const mailboxId = c.req.param("mailboxId")!;
	const { settings } = (await c.req.json()) as { settings: Record<string, unknown> };
	const key = `mailboxes/${mailboxId}.json`;
	if (!(await c.env.BUCKET.head(key))) return c.json({ error: "Not found" }, 404);
	await c.env.BUCKET.put(key, JSON.stringify(settings));
	return c.json({ id: mailboxId, name: mailboxId, email: mailboxId, settings });
});

app.delete("/api/v1/mailboxes/:mailboxId", async (c) => {
	const mailboxId = c.req.param("mailboxId")!;
	const key = `mailboxes/${mailboxId}.json`;
	if (!(await c.env.BUCKET.head(key))) return c.json({ error: "Not found" }, 404);
	await c.env.BUCKET.delete(key); // TODO: also delete DO data and R2 attachment blobs
	return c.body(null, 204);
});

// -- Emails ---------------------------------------------------------

app.get("/api/v1/mailboxes/:mailboxId/emails", async (c: AppContext) => {
	const folder = c.req.query("folder");
	const thread_id = c.req.query("thread_id");
	const threaded = boolQuery(c, "threaded");
	const page = intQuery(c, "page");
	const limit = intQuery(c, "limit");
	const sortColumn = c.req.query("sortColumn") as any;
	const sortDirection = c.req.query("sortDirection") as "ASC" | "DESC" | undefined;
	const stub = c.var.mailboxStub;

	if (threaded && folder) {
		const emails = await (stub as any).getThreadedEmails({ folder, page, limit });
		const totalCount = await (stub as any).countThreadedEmails(folder);
		return c.json({ emails, totalCount });
	}
	const emails = await stub.getEmails({ folder, thread_id, page, limit, sortColumn, sortDirection });
	if (folder) {
		const totalCount = await stub.countEmails({ folder, thread_id });
		return c.json({ emails, totalCount });
	}
	return c.json(emails);
});

app.post("/api/v1/mailboxes/:mailboxId/emails", requireActiveMailbox, async (c: AppContext) => {
	const mailboxId = c.req.param("mailboxId")!;
	const body = SendEmailRequestSchema.parse(await c.req.json());
	const { to, cc, bcc, from, subject, html, text, attachments, in_reply_to, references, thread_id } = body;

	let toStr: string, fromEmail: string;
	try {
		({ toStr, fromEmail } = validateSender(to, from, mailboxId));
	} catch (e) {
		if (e instanceof SenderValidationError) return c.json({ error: e.message }, 400);
		throw e;
	}

	const messageId = crypto.randomUUID();
	const stub = c.var.mailboxStub;
	const rateLimitError = await (stub as any).checkSendRateLimit();
	if (rateLimitError) return c.json({ error: rateLimitError }, 429);
	const delivery = await sendFromInbox(c.env.EMAIL, {
		to, cc, bcc, from, subject, html, text, attachments,
		...(in_reply_to ? { headers: buildThreadingHeaders(in_reply_to, references || []) } : {}),
	});
	if ("error" in delivery) return c.json({ error: delivery.error }, 502);
	const outgoingMessageId = providerMessageId(delivery.messageId);
	const attachmentData = await storeAttachments(c.env.BUCKET, messageId, attachments);

	await stub.createEmail(Folders.SENT, {
		id: messageId, subject, sender: fromEmail, recipient: toStr,
		cc: cc ? (Array.isArray(cc) ? cc.join(", ") : cc).toLowerCase() : null,
		bcc: bcc ? (Array.isArray(bcc) ? bcc.join(", ") : bcc).toLowerCase() : null,
		date: new Date().toISOString(), body: html || text || "",
		in_reply_to: in_reply_to || null, email_references: references ? JSON.stringify(references) : null,
		thread_id: thread_id || in_reply_to || messageId, message_id: outgoingMessageId,
		raw_headers: JSON.stringify([
			{ key: "from", value: typeof from === "string" ? from : `${from.name} <${from.email}>` },
			{ key: "to", value: Array.isArray(to) ? to.join(", ") : to },
			...(cc ? [{ key: "cc", value: Array.isArray(cc) ? cc.join(", ") : cc }] : []),
			...(bcc ? [{ key: "bcc", value: Array.isArray(bcc) ? bcc.join(", ") : bcc }] : []),
			{ key: "subject", value: subject }, { key: "date", value: new Date().toISOString() },
			...(outgoingMessageId ? [{ key: "message-id", value: `<${outgoingMessageId}>` }] : []),
		]),
	}, attachmentData);

	return c.json({ id: messageId, status: "sent", delivery_status: "submitted" }, 202);
});

app.post("/api/v1/mailboxes/:mailboxId/drafts", async (c: AppContext) => {
	const mailboxId = c.req.param("mailboxId")!;
	const { to, cc, bcc, subject, body, in_reply_to, thread_id, draft_id, attachments } = DraftBody.parse(await c.req.json());
	const stub = c.var.mailboxStub;
	const previousDraft = draft_id ? await stub.getEmail(draft_id) : null;
	if (previousDraft && previousDraft.folder_id !== Folders.DRAFT) return c.json({ error: "Only drafts can be replaced." }, 409);
	const messageId = crypto.randomUUID();
	const now = new Date().toISOString();
	const attachmentData = await storeAttachments(c.env.BUCKET, messageId, attachments);
	try {
		await stub.createEmail(Folders.DRAFT, {
			id: messageId, subject: subject || "", sender: mailboxId.toLowerCase(),
			recipient: (to || "").toLowerCase(), cc: cc?.toLowerCase() || null, bcc: bcc?.toLowerCase() || null,
			date: now, body, in_reply_to: in_reply_to || null, email_references: null,
			thread_id: thread_id || in_reply_to || messageId,
		}, attachmentData);
	} catch (error) {
		await deleteStoredAttachments(c.env.BUCKET, messageId, attachmentData).catch(console.error);
		throw error;
	}
	if (draft_id && previousDraft) {
		try {
			const oldAttachments = await stub.deleteEmail(draft_id, Folders.DRAFT);
			if (oldAttachments) await deleteStoredAttachments(c.env.BUCKET, draft_id, oldAttachments);
		} catch (error) {
			console.error("Saved the new draft but could not clean up the previous draft", error);
		}
	}
	return c.json({ id: messageId, status: "draft", subject: subject || "", recipient: to || "", date: now, attachments: attachmentData }, 201);
});

app.get("/api/v1/mailboxes/:mailboxId/emails/:id", async (c: AppContext) => {
	const email = await c.var.mailboxStub.getEmail(c.req.param("id")!);
	if (!email) return c.json({ error: "Email not found" }, 404);
	return new Response(JSON.stringify(email), {
		headers: { "Content-Type": "application/json" },
	});
});

app.put("/api/v1/mailboxes/:mailboxId/emails/:id", async (c: AppContext) => {
	const { read, starred } = (await c.req.json()) as { read?: boolean; starred?: boolean };
	const email = await c.var.mailboxStub.updateEmail(c.req.param("id")!, { read, starred });
	return email ? c.json(email) : c.json({ error: "Email not found" }, 404);
});

app.delete("/api/v1/mailboxes/:mailboxId/emails/:id", async (c: AppContext) => {
	const id = c.req.param("id")!;
	const attachments = await c.var.mailboxStub.deleteEmail(id);
	if (attachments === null) return c.json({ error: "Not found" }, 404);
	await deleteStoredAttachments(c.env.BUCKET, id, attachments);
	return c.body(null, 204);
});

app.post("/api/v1/mailboxes/:mailboxId/emails/:id/move", async (c: AppContext) => {
	const { folderId, protectDraft } = (await c.req.json()) as { folderId: string; protectDraft?: boolean };
	const success = await c.var.mailboxStub.moveEmail(c.req.param("id")!, folderId, protectDraft === true);
	return success ? c.json({ status: "moved" }) : c.json({ error: "Message or folder not found, or draft cannot be moved by this batch" }, 400);
});

// -- Threads --------------------------------------------------------

app.get("/api/v1/mailboxes/:mailboxId/threads/:threadId", async (c: AppContext) => {
	return c.json(await (c.var.mailboxStub as any).getThreadEmails(c.req.param("threadId")!));
});

app.post("/api/v1/mailboxes/:mailboxId/threads/:threadId/read", async (c: AppContext) => {
	await c.var.mailboxStub.markThreadRead(c.req.param("threadId")!);
	return c.json({ status: "marked_read" });
});

// -- Reply / Forward ------------------------------------------------

app.post("/api/v1/mailboxes/:mailboxId/emails/:id/ai-draft", async (c) => {
	const mailbox = c.req.param("mailboxId");
	if (mailbox !== aiDraftMailbox(c.env)) return c.notFound();
	if (c.req.header("Origin") !== new URL(c.req.url).origin) return c.json({ error: "draft_origin_denied" }, 403);
	const id = z.uuid().safeParse(c.req.param("id"));
	if (!id.success) return c.json({ error: "draft_source_unavailable" }, 404);
	const original = await c.var.mailboxStub.getEmail(id.data);
	if (!original) return c.notFound();
	try {
		const draft = await saveAiReplyDraft(c.env, mailbox, original, productionDraftsPerDay);
		return c.json(draft, 201);
	} catch (error) {
		if (error instanceof DraftUnavailable) {
			if (error.reason === "limit") return c.json({ error: "draft_daily_limit" }, 429);
			if (error.reason === "duplicate") return c.json({ error: "draft_already_attempted" }, 409);
		}
		return c.json({ error: "draft_unavailable" }, 422);
	}
});

app.post("/api/v1/mailboxes/:mailboxId/emails/:id/reply", requireActiveMailbox, handleReplyEmail);
app.post("/api/v1/mailboxes/:mailboxId/emails/:id/forward", requireActiveMailbox, handleForwardEmail);
app.post("/api/v1/mailboxes/:mailboxId/emails/:id/bulk-forward", requireActiveMailbox, handleBulkForward);

// -- Contacts (existing mailbox authorization) ---------------------
const contactsPath = "/api/v1/mailboxes/:mailboxId/contacts";
const contactPatch = z.object({email:z.string().email().max(254),name:z.string().max(120).optional(),company:z.string().max(160).optional(),notes:z.string().max(4000).optional(),tags:z.array(z.string().trim().min(1).max(60).regex(/^[^\r\n]+$/)).max(30).optional(),favorite:z.boolean().optional(),hidden:z.boolean().optional(),confirmed:z.boolean().optional()});
const contactPage=(value:string|undefined)=>z.coerce.number().int().min(1).max(100000).parse(value??'1');
app.get(contactsPath,async c=>c.json(await c.var.mailboxStub.listContacts({query:c.req.query('query'),view:z.enum(['active','all','hidden','saved','recent','favorites']).parse(c.req.query('view')??'active'),tag:c.req.query('tag'),page:contactPage(c.req.query('page')),limit:100})));
app.post(`${contactsPath}/sync`,async c=>c.json(await c.var.mailboxStub.syncContacts()));
app.put(`${contactsPath}/collection`,async c=>{const {enabled}=z.object({enabled:z.boolean()}).parse(await c.req.json());return c.json(await c.var.mailboxStub.setContactCollection(enabled));});
app.put(contactsPath,async c=>{const {contact,revision}=z.object({contact:contactPatch,revision:z.number().int().min(0)}).parse(await c.req.json());const result=await c.var.mailboxStub.saveContact(contact,revision);return c.json(result,result.ok?200:409);});
app.post(`${contactsPath}/group`,async c=>{const {contacts}=z.object({contacts:z.array(z.object({email:z.string().email(),revision:z.number().int().positive()})).min(2).max(100)}).parse(await c.req.json());const result=await c.var.mailboxStub.groupContacts(contacts);return c.json(result,result.ok?200:409);});
app.post(`${contactsPath}/import`,async c=>{const {contacts}=z.object({contacts:z.array(contactPatch).max(500)}).parse(await c.req.json());return c.json(await c.var.mailboxStub.importContacts(contacts));});
app.get(`${contactsPath}/history`,async c=>c.json(await c.var.mailboxStub.contactHistory(z.string().email().parse(c.req.query('email')),{page:contactPage(c.req.query('page')),includeRemoved:c.req.query('includeRemoved')==='1'})));

// -- Folders --------------------------------------------------------

app.get("/api/v1/mailboxes/:mailboxId/folders", async (c: AppContext) => c.json(await c.var.mailboxStub.getFolders(c.req.query("support") === "1" ? c.req.param("mailboxId")! : undefined)));

app.post("/api/v1/mailboxes/:mailboxId/folders", async (c: AppContext) => {
	const { name } = (await c.req.json()) as { name: string };
	const slug = slugify(name);
	if (!slug) return c.json({ error: "Folder name must contain alphanumeric characters" }, 400);
	const f = await c.var.mailboxStub.createFolder(slug, name);
	return f ? c.json(f, 201) : c.json({ error: "Folder with this name already exists" }, 409);
});

app.put("/api/v1/mailboxes/:mailboxId/folders/:id", async (c: AppContext) => {
	const { name } = (await c.req.json()) as { name: string };
	const f = await c.var.mailboxStub.updateFolder(c.req.param("id")!, name);
	return f ? c.json(f) : c.json({ error: "Folder not found" }, 404);
});

app.delete("/api/v1/mailboxes/:mailboxId/folders/:id", async (c: AppContext) => {
	const ok = await c.var.mailboxStub.deleteFolder(c.req.param("id")!);
	return ok ? c.body(null, 204) : c.json({ error: "Folder not found or cannot be deleted" }, 400);
});

const SupportStateBody = z.enum(["pending", "waiting", "done"]);
const ReplyTemplateBody = z.object({
	name: z.string().trim().min(1).max(80),
	body: z.string().max(8000).refine((body) => body.trim().length > 0),
});
const ReplyTemplateId = z.string().uuid();

app.get("/api/v1/mailboxes/:mailboxId/support", async (c: AppContext) => {
	const state = SupportStateBody.parse(c.req.query("state") ?? "pending");
	const page = Math.max(1, Math.min(100000, intQuery(c, "page") ?? 1));
	return c.json(await c.var.mailboxStub.getSupportQueue(c.req.param("mailboxId")!, state, page));
});

app.get("/api/v1/mailboxes/:mailboxId/emails/:id/support", async (c: AppContext) => {
	const result = await c.var.mailboxStub.getSupportState(c.req.param("mailboxId")!, c.req.param("id")!);
	return result ? c.json(result) : c.json({ error: "Email is unavailable for follow-up" }, 404);
});

app.put("/api/v1/mailboxes/:mailboxId/emails/:id/support", async (c: AppContext) => {
	const { state, revision } = z.object({ state: SupportStateBody, revision: z.string().max(200).nullable() }).parse(await c.req.json());
	const result = await c.var.mailboxStub.setSupportState(c.req.param("mailboxId")!, c.req.param("id")!, state, revision);
	if (result === "missing") return c.json({ error: "Email is unavailable for follow-up" }, 404);
	if (result === "changed") return c.json({ error: "The conversation changed. Review the new activity and try again." }, 409);
	return c.json({ state, revision });
});

app.get("/api/v1/mailboxes/:mailboxId/reply-templates", async (c: AppContext) =>
	c.json(await c.var.mailboxStub.listReplyTemplates()),
);

app.put("/api/v1/mailboxes/:mailboxId/reply-templates/:id", async (c: AppContext) => {
	const template = { id: ReplyTemplateId.parse(c.req.param("id")), ...ReplyTemplateBody.parse(await c.req.json()) };
	return await c.var.mailboxStub.putReplyTemplate(template)
		? c.json(template)
		: c.json({ error: "A mailbox can have up to 20 templates" }, 409);
});

app.delete("/api/v1/mailboxes/:mailboxId/reply-templates/:id", async (c: AppContext) => {
	await c.var.mailboxStub.deleteReplyTemplate(ReplyTemplateId.parse(c.req.param("id")));
	return c.body(null, 204);
});

// -- Selected definition changes (snapshot CAS, no automatic mail processing) --
const definitionChange=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('labels'),action:z.literal('delete'),expected:mailLabel}),
 z.object({kind:z.literal('rules'),action:z.enum(['delete','enable','disable']),expected:organizationRule}),
 z.object({kind:z.literal('templates'),action:z.literal('delete'),expected:z.object({id:z.uuid(),name:z.string().max(80),body:z.string().max(8000)})}),
]);
app.post('/api/v1/mailboxes/:mailboxId/management',async c=>{
 const result=await c.var.mailboxStub.manageMailDefinition(definitionChange.parse(await c.req.json()));
 return c.json({status:result});
});

// -- Mail organization ----------------------------------------------

const labelIdSchema = z.uuid();
const organizationPath = "/api/v1/mailboxes/:mailboxId/organization";
const organizationMessagePath = "/api/v1/mailboxes/:mailboxId/emails/:id/organization";

app.get(organizationPath, async (c) => {
	const mailbox = c.req.param("mailboxId")!;
	const fallback = configuredAutomation(c.env.INBOX_AUTOMATION, mailbox);
	const { customerDomains: override, ...organization } = await c.var.mailboxStub.listMailOrganization();
	const domains = override ?? { businessDomains: fallback?.businessDomains ?? [], personalDomains: fallback?.personalDomains ?? [] };
	return c.json({ ...organization, ...domains, customizedDomains: override !== null });
});

app.put(`${organizationPath}/customer-domains`, async (c) => {
	const { domains } = z.object({ domains: customerDomains.nullable() }).parse(await c.req.json());
	await c.var.mailboxStub.setCustomerDomains(domains);
	return c.body(null, 204);
});

app.put(`${organizationPath}/labels/:labelId`, async (c) => {
	const label = mailLabel.parse({ ...await c.req.json(), id: c.req.param("labelId") });
	const result = await c.var.mailboxStub.putMailLabel(label);
	return result === "saved" ? c.json(label) : c.json({ error: result }, 409);
});

app.delete(`${organizationPath}/labels/:labelId`, async (c) => {
	const id = labelIdSchema.parse(c.req.param("labelId"));
	return await c.var.mailboxStub.deleteMailLabel(id) ? c.body(null, 204) : c.json({ error: "label_used_in_rule" }, 409);
});

app.put(`${organizationPath}/rules/:ruleId`, async (c) => {
	const rule = organizationRule.parse({ ...await c.req.json(), id: c.req.param("ruleId") });
	const result = await c.var.mailboxStub.putMailRule(rule);
	return result === "saved" ? c.json(rule) : c.json({ error: result }, 409);
});

app.delete(`${organizationPath}/rules/:ruleId`, async (c) => {
	await c.var.mailboxStub.deleteMailRule(z.uuid().parse(c.req.param("ruleId")));
	return c.body(null, 204);
});

app.post(`${organizationPath}/preview`, async (c) => {
	const rule = organizationRule.parse(await c.req.json());
	return c.json(await c.var.mailboxStub.previewMailRule(c.req.param("mailboxId")!, rule, Math.max(1, Math.min(100000, intQuery(c, "page") ?? 1))));
});

app.get(`${organizationPath}/messages`, async (c) => {
	const labelId = c.req.query("labelId");
	return c.json(await c.var.mailboxStub.listOrganizedMessages(
		labelId ? labelIdSchema.parse(labelId) : null, Math.max(1, Math.min(100000, intQuery(c, "page") ?? 1)), c.req.param("mailboxId")!,
	));
});

app.get(organizationMessagePath, async (c) => {
	const result = await c.var.mailboxStub.getEmailOrganization(c.req.param("id")!);
	return result ? c.json(result) : c.json({ error: "Email not found" }, 404);
});

app.put(`${organizationMessagePath}/labels/:labelId`, async (c) => {
	const labelId = labelIdSchema.parse(c.req.param("labelId"));
	const { active } = z.object({ active: z.boolean() }).parse(await c.req.json());
	const result = await c.var.mailboxStub.setEmailLabel(c.req.param("id")!, labelId, active);
	return result ? c.body(null, 204) : c.json({ error: "Email or label not found" }, 404);
});

app.put(`${organizationMessagePath}/reminder`, async (c) => {
	const now = Date.now();
	const { dueAt } = z.object({ dueAt: z.number().int().min(now + 1000).max(now + 366 * 86400000).nullable() }).parse(await c.req.json());
	const result = await c.var.mailboxStub.setEmailReminder(c.req.param("id")!, dueAt);
	return result ? c.body(null, 204) : c.json({ error: "Email is unavailable for reminders" }, 404);
});

// -- Search ---------------------------------------------------------

app.get("/api/v1/mailboxes/:mailboxId/search", async (c: AppContext) => {
	const searchOpts: Record<string, unknown> = {
		query: c.req.query("query") || "", folder: c.req.query("folder"), from: c.req.query("from"),
		to: c.req.query("to"), subject: c.req.query("subject"), date_start: c.req.query("date_start"),
		date_end: c.req.query("date_end"), is_read: boolQuery(c, "is_read"),
		is_starred: boolQuery(c, "is_starred"), has_attachment: boolQuery(c, "has_attachment"),
		customer_segment: c.req.query("customer_segment"),
	};
	const stub = c.var.mailboxStub as any;
	const emails = await stub.searchEmails({ ...searchOpts, page: intQuery(c, "page"), limit: intQuery(c, "limit"), supportMailboxId: c.req.param("mailboxId") });
	const totalCount = await stub.countSearchResults(searchOpts);
	return c.json({ emails, totalCount });
});

// -- Attachments ----------------------------------------------------

app.get("/api/v1/mailboxes/:mailboxId/emails/:emailId/attachments/:attachmentId", async (c: AppContext) => {
	const emailId = c.req.param("emailId")!;
	const attachmentId = c.req.param("attachmentId")!;
	const attachment = await c.var.mailboxStub.getAttachment(attachmentId);
	if (!attachment || attachment.email_id !== emailId) return c.json({ error: "Attachment not found" }, 404);
	const obj = await c.env.BUCKET.get(`attachments/${emailId}/${attachmentId}/${attachment.filename}`);
	if (!obj) return c.json({ error: "Attachment file not found" }, 404);
	const headers = new Headers();
	headers.set("Content-Type", attachment.mimetype);
	headers.set("X-Content-Type-Options", "nosniff");
	const sanitized = attachment.filename.replace(/[^\x20-\x7e]|["\\]/g, "_");
	const filename = new TextDecoder().decode(new TextEncoder().encode(attachment.filename));
	const encoded = encodeURIComponent(filename).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16)}`);
	headers.set("Content-Disposition", `attachment; filename="${sanitized}"; filename*=UTF-8''${encoded}`);
	return new Response(obj.body, { headers });
});

// -- Receive inbound email ------------------------------------------

const MAX_EMAIL_SIZE = 25 * 1024 * 1024;

async function streamToArrayBuffer(stream: ReadableStream, streamSize: number) {
	if (streamSize > MAX_EMAIL_SIZE) throw new Error(`Email too large: ${streamSize} bytes exceeds ${MAX_EMAIL_SIZE} byte limit`);
	if (streamSize <= 0) throw new Error(`Invalid stream size: ${streamSize}`);
	const result = new Uint8Array(streamSize);
	let bytesRead = 0;
	const reader = stream.getReader();
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			if (bytesRead + value.length > streamSize) {
				await reader.cancel().catch(() => undefined);
				throw new Error("Stream exceeds declared size");
			}
			result.set(value, bytesRead);
			bytesRead += value.length;
		}
	} finally {
		reader.releaseLock();
	}
	return result;
}

type InboundMessage = Pick<ForwardableEmailMessage, "to" | "raw" | "rawSize" | "setReject" | "forward">
	& Partial<Pick<ForwardableEmailMessage, "from" | "headers" | "reply">>;

async function receiveEmail(event: InboundMessage, env: Env) {
	const mailboxId = event.to.trim().toLowerCase();
	if (!isActiveMailbox(env, mailboxId) || !(await env.BUCKET.head(`mailboxes/${mailboxId}.json`))) {
		event.setReject("Mailbox unavailable");
		return;
	}
	const rawEmail = await streamToArrayBuffer(event.raw, event.rawSize);
	const parsedEmail = await new PostalMime().parse(rawEmail);

	const allRecipients = (parsedEmail.to || []).map((t) => t.address?.toLowerCase()).filter(Boolean);
	const ccRecipients = (parsedEmail.cc || []).map((e) => e.address?.toLowerCase()).filter(Boolean) as string[];
	const bccRecipients = (parsedEmail.bcc || []).map((e) => e.address?.toLowerCase()).filter(Boolean) as string[];

	const messageId = crypto.randomUUID();

	const stub = env.MAILBOX.get(env.MAILBOX.idFromName(mailboxId));

	const attachmentData: StoredAttachment[] = [];
	if (parsedEmail.attachments) {
		for (const att of parsedEmail.attachments) {
			const attId = crypto.randomUUID();
			const filename = (att.filename || "untitled").replace(/[\/\\:*?"<>|\x00-\x1f]/g, "_");
			await env.BUCKET.put(`attachments/${messageId}/${attId}/${filename}`, att.content);
			attachmentData.push({ id: attId, email_id: messageId, filename, mimetype: att.mimeType,
				size: typeof att.content === "string" ? att.content.length : att.content.byteLength,
				content_id: att.contentId || null, disposition: att.disposition || "attachment" });
		}
	}

	const extractMsgId = (s: string) => { const m = s.match(/<([^>]+)>/); return m ? m[1] : s.trim().split(/\s+/)[0]; };
	const inReplyTo = parsedEmail.inReplyTo ? extractMsgId(parsedEmail.inReplyTo) : null;
	const emailReferences = parsedEmail.references ? parsedEmail.references.split(/\s+/).filter(Boolean).map(extractMsgId) : [];
	const referencedIds = [...new Set([inReplyTo, ...emailReferences.slice().reverse()].filter((id): id is string => !!id))];
	let threadId = emailReferences[0] || inReplyTo || messageId;
	if (referencedIds.length > 0) {
		threadId = (await stub.findThreadByMessageIds(referencedIds)) ?? threadId;
	} else {
		const subjectThread = await (stub as any).findThreadBySubject(parsedEmail.subject || "", parsedEmail.from?.address || undefined);
		if (subjectThread) threadId = subjectThread;
	}

	const originalMessageId = parsedEmail.messageId ? extractMsgId(parsedEmail.messageId) : null;
	const policy = configuredAutomation(env.INBOX_AUTOMATION, mailboxId);
	const sender = (parsedEmail.from?.address || "").trim().toLowerCase();
	const receivedAt = new Date();

	await stub.createEmail(Folders.INBOX, {
		id: messageId, subject: parsedEmail.subject || "",
		sender, recipient: allRecipients.join(", "),
		cc: ccRecipients.join(", ") || null, bcc: bccRecipients.join(", ") || null,
		date: receivedAt.toISOString(), // uses receive time, not the email's Date header
		body: parsedEmail.html || parsedEmail.text || "",
		in_reply_to: inReplyTo, email_references: emailReferences.length > 0 ? JSON.stringify(emailReferences) : null,
		thread_id: threadId, message_id: originalMessageId, raw_headers: JSON.stringify(parsedEmail.headers),
		customer_segment: classifyCustomer(sender, policy),
	}, attachmentData);

	if (policy) {
		try {
			// Binding the RPC method to the entire event can serialize the consumed raw stream.
			const reply: ForwardableEmailMessage["reply"] | undefined = event.reply
				? (message) => event.reply!(message)
				: undefined;
			await runInboxAutomation(env, stub, policy, {
				id: messageId, originalId: originalMessageId, threadId, receivedAt,
				mailbox: mailboxId, sender, envelope: event.from?.trim().toLowerCase() ?? "",
				subject: parsedEmail.subject || "", headers: event.headers ?? new Headers(),
				threaded: Boolean(inReplyTo || emailReferences.length), plain: parsedEmail.text || parsedEmail.html || "",
			}, reply);
		} catch {
			console.error("Inbox automation unavailable after message was saved", { mailboxId, emailId: messageId });
		}
	}

	const destination = env.INBOUND_FORWARD_TO?.trim();
	if (destination) {
		try {
			await event.forward(destination, new Headers({ "X-Original-Recipient": mailboxId }));
		} catch (error) {
			// The inbox copy is already stored. Report forwarding failures without asking the sender to resend it.
			console.error("Inbox copy saved, but inbound forwarding failed", {
				mailboxId, emailId: messageId, errorType: error instanceof Error ? error.name : "UnknownError",
			});
		}
	}
}

export { app, receiveEmail };
