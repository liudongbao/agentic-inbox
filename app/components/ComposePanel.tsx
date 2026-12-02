import { useContactSuggestions } from "./ContactSuggestions";
// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { Banner, Button, Input } from "@cloudflare/kumo";
import { FloppyDiskIcon, PaperPlaneTiltIcon, XIcon } from "@phosphor-icons/react";
import { useParams } from "react-router";
import { useInboxLocale } from "~/lib/inbox-locale";
import { useComposeForm } from "~/hooks/useComposeForm";
import RichTextEditor from "./RichTextEditor";
import InsertReplyTemplate from "./InsertReplyTemplate";
import ComposeSender from "./ComposeSender";
import ComposeAttachments from "./ComposeAttachments";

export default function ComposePanel() {	const { t } = useInboxLocale();
	const { mailboxId, folder } = useParams<{
		mailboxId: string;
		folder: string;
	}>();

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
		closeCompose,
		closePanel,
		attachments,
		addAttachments,
		removeAttachment,
		trashAfterForward,
		setTrashAfterForward,
		canTrashAfterForward,
	} = useComposeForm(mailboxId, folder);

	const suggestions=useContactSuggestions(mailboxId,to);

	return (
		<div className="flex flex-col h-full bg-kumo-base">
			<div className="flex items-center justify-between px-4 py-3 border-b border-kumo-line shrink-0 md:px-6">
				<h2 className="text-base font-semibold text-kumo-default">
					{formTitle}
				</h2>
				<div className="flex items-center gap-1">
					<Button title={t("Close the compose panel; this does not send the message.", "关闭写信面板，不会发送邮件。")}
						variant="ghost"
						shape="square"
						size="sm"
						icon={<XIcon size={18} />}
						onClick={closeCompose}
						disabled={isSending || isSavingDraft}
						aria-label={t("Close compose", "关闭写信")}
					/>
				</div>
			</div>

			<form
				onSubmit={(e) => handleSend(e, closePanel)}
				className="flex flex-col flex-1 min-h-0 overflow-y-auto"
			>
				<div className="p-4 md:p-6 space-y-4">
					{error && <Banner variant="error" text={error} />}
					<ComposeSender address={fromMailbox} />

					<div className="space-y-3">
						<div className="flex items-center gap-2">
							<label className="text-sm font-medium text-kumo-subtle w-14 shrink-0">{t("To", "收件人")}</label>
							<div className="flex-1 flex items-center gap-2 min-w-0">
								<Input
									type="text"
									aria-label={t("To", "收件人")}
									placeholder="recipient@example.com"
									size="sm"
									list={suggestions.id}
								value={to}
									onChange={(e) => setTo(e.target.value)}
									required
								/>
							{suggestions.options}
								{!showCcBcc && (
									<button title={t("Show copy recipients; Bcc hides their addresses from other recipients.", "展开抄送和密送；密送地址不会展示给其他收件人。")}
										type="button"
										onClick={() => setShowCcBcc(true)}
										className="shrink-0 text-xs text-kumo-link hover:text-kumo-link-hover font-medium"
									>
										{t("CC / BCC", "抄送／密送")}
									</button>
								)}
							</div>
						</div>

						{showCcBcc && (
							<div className="flex items-center gap-2">
								<label className="text-sm font-medium text-kumo-subtle w-14 shrink-0">
									{t("CC", "抄送")}
								</label>
								<div className="flex-1">
									<Input
										type="text"
										size="sm"
										value={cc}
										onChange={(e) => setCc(e.target.value)}
										placeholder={t("Separate multiple addresses with commas", "多个邮箱地址用逗号分隔")}
									/>
								</div>
							</div>
						)}

						{showCcBcc && (
							<div className="flex items-center gap-2">
								<label className="text-sm font-medium text-kumo-subtle w-14 shrink-0">
									{t("BCC", "密送")}
								</label>
								<div className="flex-1">
									<Input
										type="text"
										size="sm"
										value={bcc}
										onChange={(e) => setBcc(e.target.value)}
										placeholder={t("Separate multiple addresses with commas", "多个邮箱地址用逗号分隔")}
									/>
								</div>
							</div>
						)}

						<div className="flex items-center gap-2">
							<label className="text-sm font-medium text-kumo-subtle w-14 shrink-0">{t("Subject", "主题")}</label>
							<div className="flex-1">
								<Input
									type="text"
									aria-label={t("Subject", "主题")}
									placeholder={t("Email subject", "邮件主题")}
									size="sm"
									value={subject}
									onChange={(e) => setSubject(e.target.value)}
									required
								/>
							</div>
						</div>
					</div>

					<div className="border border-kumo-line rounded-md overflow-hidden bg-kumo-base">
						<InsertReplyTemplate mailboxId={mailboxId} onInsert={(html) => setBody(html + body)} />
						<RichTextEditor
							value={body}
							onChange={setBody}
						/>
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
				</div>

				{/* Footer actions */}
				<div className="mt-auto px-4 py-3 border-t border-kumo-line bg-kumo-fill/30 shrink-0 md:px-6">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<Button title={t("Close this editing view without sending; check any unsaved content first.", "关闭编辑界面且不发送，请先核对未保存内容。")} type="button" variant="ghost" size="sm" onClick={closeCompose} disabled={isSending || isSavingDraft}>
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
				</div>
			</form>
		</div>
	);
}
