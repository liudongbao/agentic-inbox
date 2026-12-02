import { z } from "zod";
import { Folders } from "../shared/folders";
import { generateSupportDraft } from "./inbox-automation";
import { buildReferencesChain, getMailboxStub, textToHtml } from "./lib/email-helpers";
import { isActiveMailbox } from "./lib/mailbox";
import { createScopedMcp } from "./scoped-mcp";
import type { Env } from "./types";

type DraftSource = Parameters<typeof buildReferencesChain>[0] & {
	folder_id: string | null;
	sender: string | null;
	body: string | null;
	subject: string | null;
};

export function aiDraftMailbox(env: Env) {
	const mailbox = env.AI_DRAFT_MAILBOX;
	return env.AI && mailbox && isActiveMailbox(env, mailbox) ? mailbox : undefined;
}

export class DraftUnavailable extends Error {
	constructor(readonly reason: "source" | "duplicate" | "limit") {
		super(reason);
	}
}

export async function saveAiReplyDraft(env: Env, mailbox: string, original: DraftSource, dailyCap?: number) {
	const ai = env.AI;
	if (!ai || !original.body) throw new DraftUnavailable("source");
	const originalBody = original.body;
	return saveReplyDraft(env, mailbox, original, () => generateSupportDraft(ai, original.subject ?? "", originalBody), dailyCap);
}

export function saveClientReplyDraft(env: Env, mailbox: string, original: DraftSource, plainText: string) {
	return saveReplyDraft(env, mailbox, original, async () => textToHtml(plainText));
}

async function saveReplyDraft(env: Env, mailbox: string, original: DraftSource, createBody: () => Promise<string>, dailyCap?: number) {
	const recipient = z.email().safeParse(original.sender);
	const { originalMsgId, references, threadId } = buildReferencesChain(original);
	if (!isActiveMailbox(env, mailbox) || !recipient.success || recipient.data.toLowerCase() === mailbox.toLowerCase() ||
		original.folder_id !== Folders.INBOX || !originalMsgId) {
		throw new DraftUnavailable("source");
	}
	const store = getMailboxStub(env, mailbox);
	const key = "mcp-draft:" + original.id;
	const claim = dailyCap === undefined
		? await store.claimInboxAutomation(key) ? "ok" : "duplicate"
		: await store.claimScopedAiDraft(key, dailyCap);
	if (claim !== "ok") throw new DraftUnavailable(claim);
	let saved = false;
	try {
		const body = await createBody();
		const subject = (original.subject ?? "").replace(/[\r\n\u0000-\u001f]+/g, " ").slice(0, 200);
		const draftId = crypto.randomUUID();
		await store.createEmail(Folders.DRAFT, {
			id: draftId, subject: /^re:/i.test(subject) ? subject : "Re: " + subject,
			sender: mailbox, recipient: recipient.data, date: new Date().toISOString(), body,
			thread_id: threadId, in_reply_to: original.id, email_references: JSON.stringify(references),
		}, []);
		saved = true;
		return { draftId, threadId };
	} finally {
		await store.finishInboxAutomation(key, saved);
	}
}

export const productionDraftsPerDay = 5;

export function createDraftPilot(env: Env, mailbox: string, token?: string, authorization?: (request: Request) => boolean) {
	if (!isActiveMailbox(env, mailbox)) throw new Error("Draft mailbox is not configured");
	const store = getMailboxStub(env, mailbox);
	return createScopedMcp({
		mailbox,
		token,
		list: () => store.getEmails({ folder: Folders.INBOX, limit: 10 }),
		read: (id) => store.getEmail(id),
		draft: (original) => saveAiReplyDraft(env, mailbox, original, authorization ? productionDraftsPerDay : undefined),
	}, authorization);
}
