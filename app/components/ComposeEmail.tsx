import { useContactSuggestions } from "./ContactSuggestions";
// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { Banner, Button, Dialog, Input, Text } from "@cloudflare/kumo";
import { FloppyDiskIcon, PaperPlaneTiltIcon } from "@phosphor-icons/react";
import { useParams } from "react-router";
import { useInboxLocale } from "~/lib/inbox-locale";
import { useComposeForm } from "~/hooks/useComposeForm";
import RichTextEditor from "./RichTextEditor";
import InsertReplyTemplate from "./InsertReplyTemplate";
import ComposeSender from "./ComposeSender";
import ComposeAttachments from "./ComposeAttachments";
import { useUIStore } from "~/hooks/useUIStore";

export default function ComposeEmail() {	const { t } = useInboxLocale();
	const { mailboxId, folder } = useParams<{
		mailboxId: string;
		folder: string;
	}>();
	
	const { isComposeModalOpen, closeComposeModal } = useUIStore();

	const {
		fromMailbox,
		to,
		setTo,
		cc,
		setCc,
		bcc,
		setBcc,
		showCcBcc,
		setShowCcBcc,
		subject,
		setSubject,
		body,
		setBody,
		error,
		isSavingDraft,
		isSending,
		formTitle,
		handleSaveDraft,
		handleSend,
		attachments,
		addAttachments,
		removeAttachment,
		trashAfterForward,
		setTrashAfterForward,
		canTrashAfterForward,
	} = useComposeForm(mailboxId, folder);

	const suggestions=useContactSuggestions(mailboxId,to);

	return (
		<Dialog.Root
			open={isComposeModalOpen}
			onOpenChange={(open) => !open && !isSending && !isSavingDraft && closeComposeModal()}
		>
			<Dialog size="lg" className="p-6 max-h-[85vh] overflow-y-auto">
				<Dialog.Title className="text-lg font-semibold mb-5">
					{formTitle}
				</Dialog.Title>
				<form onSubmit={(e) => handleSend(e, closeComposeModal)} className="space-y-4">
					{error && <Banner variant="error" text={error} />}
					<ComposeSender address={fromMailbox} />
					<div className="flex items-center gap-2">
						<div className="flex-1">
							<Input
								label={t("To", "收件人")}
								type="text"
								placeholder="recipient@example.com, another@example.com"
								size="sm"
								list={suggestions.id}
								value={to}
								onChange={(e) => setTo(e.target.value)}
								required
							/>
							{suggestions.options}
						</div>
						{!showCcBcc && (
							<button title={t("Show copy recipients; Bcc hides their addresses from other recipients.", "展开抄送和密送；密送地址不会展示给其他收件人。")}
								type="button"
								onClick={() => setShowCcBcc(true)}
								className="shrink-0 text-xs text-kumo-link hover:text-kumo-link-hover font-medium mt-5"
							>
								{t("CC / BCC", "抄送／密送")}
							</button>
						)}
					</div>
					{showCcBcc && (
						<Input
							label={t("CC", "抄送")}
							type="text"
							size="sm"
							value={cc}
							onChange={(e) => setCc(e.target.value)}
							placeholder={t("Separate multiple addresses with commas", "多个邮箱地址用逗号分隔")}
						/>
					)}
					{showCcBcc && (
						<Input
							label={t("BCC", "密送")}
							type="text"
							size="sm"
							value={bcc}
							onChange={(e) => setBcc(e.target.value)}
							placeholder={t("Separate multiple addresses with commas", "多个邮箱地址用逗号分隔")}
						/>
					)}
					<Input
						label={t("Subject", "主题")}
						type="text"
						placeholder={t("Email subject", "邮件主题")}
						size="sm"
						value={subject}
						onChange={(e) => setSubject(e.target.value)}
						required
					/>
					<div>
						<Text size="sm" DANGEROUS_className="font-medium mb-1.5 block">{t("Message", "正文")}</Text>
						<InsertReplyTemplate mailboxId={isComposeModalOpen ? mailboxId : undefined} onInsert={(html) => setBody(html + body)} />
						<RichTextEditor value={body} onChange={setBody} />
					</div>
					<ComposeAttachments
						attachments={attachments}
						addAttachments={addAttachments}
						removeAttachment={removeAttachment}
						disabled={isSending || isSavingDraft}
					/>
					{canTrashAfterForward && (
						<label className="flex items-center gap-2 text-sm text-kumo-default">
							<input type="checkbox" checked={trashAfterForward} onChange={(event) => setTrashAfterForward(event.target.checked)} disabled={isSending || isSavingDraft} />
							{t("Move original to Trash after forwarding", "转发提交成功后将原邮件移到回收站")}
						</label>
					)}
					<div className="flex flex-wrap justify-between items-center gap-2 pt-2">
						<Button title={t("Close this editing view without sending; check any unsaved content first.", "关闭编辑界面且不发送，请先核对未保存内容。")}
							type="button"
							variant="ghost"
							size="sm"
							onClick={closeComposeModal}
							disabled={isSending || isSavingDraft}
						>
							{t("Discard", "放弃")}
						</Button>
						<div className="flex items-center gap-2">
							<Button
								type="button"
								variant="secondary"
								size="sm"
								loading={isSavingDraft}
								disabled={isSending || isSavingDraft}
								icon={<FloppyDiskIcon size={14} />}
								onClick={handleSaveDraft}
							>
								{isSavingDraft ? t("Saving…", "保存中…") : t("Save as Draft", "保存草稿")}
							</Button>
							<Button
								type="submit"
								variant="primary"
								size="sm"
								loading={isSending}
								disabled={isSavingDraft || isSending}
								icon={<PaperPlaneTiltIcon size={14} />}
							>
								{isSending ? t("Sending…", "发送中…") : t("Send", "发送")}
							</Button>
						</div>
					</div>
				</form>
			</Dialog>
		</Dialog.Root>
	);
}
