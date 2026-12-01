// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { mailSendError, useInboxLocale } from "~/lib/inbox-locale";
import { useKumoToastManager } from "@cloudflare/kumo";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
	buildQuotedReplyBlock,
	escapeHtml,
	formatComposeDate,
	getSignatureBlock,
	htmlToPlainText,
	splitEmailList,
	stripHtml,
	toEmailListValue,
} from "~/lib/utils";
import { useDeleteEmail, useForwardEmail, useMoveEmail, useReplyToEmail, useSaveDraft, useSendEmail } from "~/queries/emails";
import { useMailbox } from "~/queries/mailboxes";
import { useUIStore } from "~/hooks/useUIStore";
import { composeAttachmentLimit, prepareComposeAttachments, storedComposeAttachments, type ComposeAttachment } from "~/lib/compose-attachments";

function appendUniqueAddress(
	addresses: string[],
	seen: Set<string>,
	address: string,
	exclude?: string,
) {
	const trimmed = address.trim();
	if (!trimmed) return;

	const normalized = trimmed.toLowerCase();
	if (normalized === exclude || seen.has(normalized)) return;

	seen.add(normalized);
	addresses.push(trimmed);
}

interface ComposeFormFields {
	to: string;
	cc: string;
	bcc: string;
	showCcBcc: boolean;
	subject: string;
	body: string;
}

const EMPTY_FIELDS: ComposeFormFields = {
	to: "",
	cc: "",
	bcc: "",
	showCcBcc: false,
	subject: "",
	body: "",
};

function getPrefixedSubject(subject: string, prefix: "Re" | "Fwd") {
	const expectedPrefix = `${prefix}: `;
	return subject.startsWith(expectedPrefix)
		? subject
		: `${expectedPrefix}${subject}`;
}

function buildForwardBody(
	original: NonNullable<ReturnType<typeof useUIStore.getState>["composeOptions"]["originalEmail"]>,
	sigBlock: string,
) {
	const safeSender = escapeHtml(original.sender);
	const safeSubject = escapeHtml(original.subject);
	const safeBody = escapeHtml(stripHtml(original.body || "")).replace(/\n/g, "<br>");

	return `<p><br></p>${sigBlock ? `${sigBlock}<br>` : ""}<div style="border: 1px solid #ddd; padding: 1em; background-color: #f9f9f9; margin: 1em 0;"><strong>Forwarded message:</strong><br><strong>From:</strong> ${safeSender}<br><strong>Date:</strong> ${formatComposeDate(original.date)}<br><strong>Subject:</strong> ${safeSubject}<br><br>${safeBody}</div>`;
}

function buildReplyAllFields(
	original: NonNullable<ReturnType<typeof useUIStore.getState>["composeOptions"]["originalEmail"]>,
	selfAddress?: string,
) {
	const toRecipients: string[] = [];
	const toSeen = new Set<string>();
	appendUniqueAddress(toRecipients, toSeen, original.sender, selfAddress);

	for (const recipient of splitEmailList(original.recipient)) {
		appendUniqueAddress(toRecipients, toSeen, recipient, selfAddress);
	}

	const ccRecipients: string[] = [];
	const ccSeen = new Set<string>();
	for (const recipient of splitEmailList(original.cc)) {
		const normalized = recipient.toLowerCase();
		if (
			normalized === selfAddress ||
			toSeen.has(normalized) ||
			ccSeen.has(normalized)
		) {
			continue;
		}
		ccSeen.add(normalized);
		ccRecipients.push(recipient);
	}

	return {
		to: toRecipients.join(", "),
		cc: ccRecipients.join(", "),
		showCcBcc: ccRecipients.length > 0,
	};
}

function buildInitialComposeFields(
	composeOptions: ReturnType<typeof useUIStore.getState>["composeOptions"],
	mailboxEmail: string | undefined,
	sigBlock: string,
): ComposeFormFields {
	const { draftEmail: draft, originalEmail: original, mode } = composeOptions;

	if (draft) {
		return {
			to: draft.recipient || "",
			cc: draft.cc || "",
			bcc: draft.bcc || "",
			showCcBcc: Boolean(draft.cc || draft.bcc),
			subject: draft.subject || "",
			body: draft.body || "",
		};
	}

	if (!original) {
		return {
			...EMPTY_FIELDS,
			to: composeOptions.to ?? "",
			body: sigBlock ? `<p><br></p>${sigBlock}` : "",
		};
	}

	if (mode === "reply") {
		return {
			...EMPTY_FIELDS,
			to: original.sender,
			subject: getPrefixedSubject(original.subject, "Re"),
			body: `<p><br></p>${sigBlock ? `${sigBlock}<br>` : ""}${buildQuotedReplyBlock(original.date, original.sender, original.body || "")}`,
		};
	}

	if (mode === "reply-all") {
		const recipients = buildReplyAllFields(original, mailboxEmail?.toLowerCase());
		return {
			...EMPTY_FIELDS,
			...recipients,
			subject: getPrefixedSubject(original.subject, "Re"),
			body: `<p><br></p>${sigBlock ? `${sigBlock}<br>` : ""}${buildQuotedReplyBlock(original.date, original.sender, original.body || "")}`,
		};
	}

	if (mode === "forward") {
		return {
			...EMPTY_FIELDS,
			subject: getPrefixedSubject(original.subject, "Fwd"),
			body: buildForwardBody(original, sigBlock),
		};
	}

	return {
		...EMPTY_FIELDS,
		body: sigBlock ? `<p><br></p>${sigBlock}` : "",
	};
}

export function useComposeForm(mailboxId?: string, _folder?: string) {
	const { locale, t } = useInboxLocale();
	const toastManager = useKumoToastManager();
	const { composeOptions, closePanel, closeCompose } = useUIStore();
	const { data: currentMailbox } = useMailbox(mailboxId);
	const sendEmailMutation = useSendEmail();
	const saveDraftMutation = useSaveDraft();
	const replyMutation = useReplyToEmail();
	const forwardMutation = useForwardEmail();
	const deleteEmailMutation = useDeleteEmail();
	const moveEmailMutation = useMoveEmail();

	const [to, setTo] = useState("");
	const [trashAfterForward, setTrashAfterForward] = useState(false);
	const [cc, setCc] = useState("");
	const [bcc, setBcc] = useState("");
	const [showCcBcc, setShowCcBcc] = useState(false);
	const [subject, setSubject] = useState("");
	const [body, setBody] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [isSavingDraft, setIsSavingDraft] = useState(false);
	const [isSending, setIsSending] = useState(false);
	const [attachments, setAttachments] = useState<ComposeAttachment[]>([]);
	const operationPending = useRef(false);
	const savedDraftId = useRef<string | undefined>(undefined);
	const lastInitializedOptionsRef = useRef<typeof composeOptions | null>(null);
	const isDraftEdit = !!composeOptions.draftEmail;

	const formTitle = (() => {
		if (isDraftEdit) return t("Edit Draft", "编辑草稿");
		switch (composeOptions.mode) { case "reply": return t("Reply", "回复"); case "reply-all": return t("Reply All", "回复全部"); case "forward": return t("Forward", "转发"); default: return t("New Message", "写信"); }
	})();

	const sigBlock = useMemo(() => getSignatureBlock(currentMailbox?.settings), [currentMailbox]);

	useEffect(() => {
		if (lastInitializedOptionsRef.current === composeOptions) return;
		lastInitializedOptionsRef.current = composeOptions;
		setTrashAfterForward(false);

		const initialFields = buildInitialComposeFields(
			composeOptions,
			currentMailbox?.email,
			sigBlock,
		);
		setError(null);
		setTo(initialFields.to);
		setCc(initialFields.cc);
		setBcc(initialFields.bcc);
		setShowCcBcc(initialFields.showCcBcc);
		setSubject(initialFields.subject);
		setBody(initialFields.body);
		savedDraftId.current = composeOptions.draftEmail?.id;
		const sourceEmail = composeOptions.draftEmail ?? (composeOptions.mode === "forward" ? composeOptions.originalEmail : undefined);
		setAttachments(sourceEmail ? storedComposeAttachments(sourceEmail.id, sourceEmail.attachments) : []);
	}, [composeOptions, currentMailbox?.email, sigBlock]);

	const addAttachments = (files: File[]) => {
		if (operationPending.current) return;
		const next = [...attachments, ...files.map((file) => ({
			key: crypto.randomUUID(),
			filename: file.name,
			size: file.size,
			file,
		}))];
		const limit = composeAttachmentLimit(next);
		setError(limit);
		if (!limit) setAttachments(next);
	};

	const removeAttachment = (key: string) => {
		if (operationPending.current) return;
		setAttachments((current) => current.filter((item) => item.key !== key));
		setError(null);
	};

	const handleSaveDraft = async () => {
		if (!mailboxId || operationPending.current) return;
		operationPending.current = true;
		setIsSavingDraft(true);
		setError(null);
		try {
			const reply = composeOptions.mode === "reply" || composeOptions.mode === "reply-all";
			const draft = await saveDraftMutation.mutateAsync({ mailboxId, draft: {
				to,
				cc: cc || undefined,
				bcc: bcc || undefined,
				subject,
				body,
				in_reply_to: reply ? composeOptions.originalEmail?.id || composeOptions.draftEmail?.in_reply_to || undefined : undefined,
				thread_id: reply ? composeOptions.originalEmail?.thread_id || composeOptions.draftEmail?.thread_id || undefined : undefined,
				draft_id: savedDraftId.current,
				attachments: await prepareComposeAttachments(mailboxId, attachments),
			} });
			if (useUIStore.getState().composeOptions === composeOptions) {
				savedDraftId.current = draft.id;
				setAttachments(storedComposeAttachments(draft.id, draft.attachments));
			}
			toastManager.add({ title: t("Draft saved!", "草稿已保存") });
		}
		catch (err: unknown) {
			const message = (err instanceof Error ? err.message : null) || t("Failed to save draft.", "无法保存草稿。");
			setError(message);
			toastManager.add({ title: message, variant: "error" });
		}
		finally { operationPending.current = false; setIsSavingDraft(false); }
	};

	const handleSend = async (e: FormEvent, onClose: () => void) => {
		e.preventDefault(); if (operationPending.current) return; setError(null);
		if (!currentMailbox || !mailboxId) { setError(t("No mailbox selected.", "请先选择邮箱。")); return; }
		const toRecipients = splitEmailList(to);
		if (toRecipients.length === 0) { setError(t("Add at least one recipient.", "请至少填写一个收件人。")); return; }
		const ccRecipients = splitEmailList(cc); const bccRecipients = splitEmailList(bcc);
		const fromName = currentMailbox.settings?.fromName || currentMailbox.name;
		const from = fromName && fromName !== currentMailbox.email ? { email: currentMailbox.email, name: fromName } : currentMailbox.email;
		const emailData = {
			to: toEmailListValue(toRecipients),
			cc: toEmailListValue(ccRecipients),
			bcc: toEmailListValue(bccRecipients),
			from,
			subject,
			html: body,
			text: htmlToPlainText(body),
		};
		const draftId = savedDraftId.current; const mode = composeOptions.mode; const originalId = composeOptions.originalEmail?.id || composeOptions.draftEmail?.in_reply_to;
		operationPending.current = true;
		setIsSending(true); toastManager.add({ title: t("Sending email...", "正在发送邮件…") });
		try {
			const email = { ...emailData, attachments: await prepareComposeAttachments(mailboxId, attachments) };
			if ((mode === "reply" || mode === "reply-all") && originalId) await replyMutation.mutateAsync({ mailboxId, emailId: originalId, email });
			else if (mode === "forward" && originalId) {
				await forwardMutation.mutateAsync({ mailboxId, emailId: originalId, email });
				if (trashAfterForward) {
					try {
						await moveEmailMutation.mutateAsync({ mailboxId, id: originalId, folderId: "trash" });
					} catch {
						toastManager.add({ title: t("Forward submitted. The original could not be moved to Trash.", "转发已提交，但原邮件未能移到回收站。"), variant: "error" });
					}
				}
			}
			else await sendEmailMutation.mutateAsync({ mailboxId, email });
			if (draftId) deleteEmailMutation.mutate({ mailboxId, id: draftId });
			toastManager.add({ title: t("Submitted for delivery", "已提交投递"), description: t("Check Email Service Activity for the delivery result.", "请在邮件服务活动日志中查看投递结果。") });
			if (useUIStore.getState().composeOptions === composeOptions) onClose();
		} catch (err: unknown) { const message = mailSendError(err, "Failed to send email.", "邮件发送失败。", locale); setError(message); toastManager.add({ title: message, variant: "error" }); }
		finally { operationPending.current = false; setIsSending(false); }
	};

	return { fromMailbox: currentMailbox?.email, to, setTo, cc, setCc, bcc, setBcc, showCcBcc, setShowCcBcc, subject, setSubject, body, setBody, error, setError, isSavingDraft, isSending, formTitle, handleSaveDraft, handleSend, closeCompose, closePanel, attachments, addAttachments, removeAttachment, trashAfterForward, setTrashAfterForward, canTrashAfterForward: composeOptions.mode === "forward" && !!composeOptions.originalEmail };
}
