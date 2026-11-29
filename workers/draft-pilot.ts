import { z } from "zod";
import { Folders } from "../shared/folders";
import { generateSupportDraft } from "./inbox-automation";
import { buildReferencesChain, getMailboxStub } from "./lib/email-helpers";
import { isActiveMailbox } from "./lib/mailbox";
import { createScopedMcp } from "./scoped-mcp";
import type { Env } from "./types";

export function createDraftPilot(env: Env, mailbox: string, token: string) {
	if (!isActiveMailbox(env, mailbox)) throw new Error("Pilot mailbox is not configured");
	const store = getMailboxStub(env, mailbox);
	return createScopedMcp({
		mailbox,
		token,
		list: () => store.getEmails({ folder: Folders.INBOX, limit: 10 }),
		read: (id) => store.getEmail(id),
		draft: async (original) => {
			const recipient = z.email().parse(original.sender);
			const { originalMsgId, references, threadId } = buildReferencesChain(original);
			if (!env.AI || !original.body || !originalMsgId) throw new Error("Draft source unavailable");
			const key = "mcp-draft:" + original.id;
			if (!await store.claimInboxAutomation(key)) throw new Error("Draft already attempted");
			let saved = false;
			try {
				const body = await generateSupportDraft(env.AI, original.subject ?? "", original.body);
				const subject = (original.subject ?? "").replace(/[\r\n\u0000-\u001f]+/g, " ").slice(0, 200);
				const draftId = crypto.randomUUID();
				await store.createEmail(Folders.DRAFT, {
					id: draftId, subject: /^re:/i.test(subject) ? subject : "Re: " + subject,
					sender: mailbox, recipient, date: new Date().toISOString(), body,
					thread_id: threadId, in_reply_to: original.id, email_references: JSON.stringify(references),
				}, []);
				saved = true;
				return { draftId, threadId };
			} finally {
				await store.finishInboxAutomation(key, saved);
			}
		},
	});
}
