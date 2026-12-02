import { useNarrowViewport } from "~/hooks/useNarrowViewport";
// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { useMailDisplay } from "~/lib/mail-display";

import { Button, Tooltip, Popover } from "@cloudflare/kumo";
import { useEffect, useRef, useState } from "react";
import {
	ArrowBendUpLeftIcon,
	ArrowBendUpRightIcon,
	ArrowLeftIcon,
	ChatCircleIcon,
	CodeIcon,
	EnvelopeOpenIcon,
	EnvelopeSimpleIcon,
	FolderSimpleIcon,
	PaperPlaneTiltIcon,
	PrinterIcon,
	PencilSimpleIcon,
	StarIcon,
	TrashIcon,
	XIcon,
} from "@phosphor-icons/react";
import { useInboxLocale } from "~/lib/inbox-locale";
import type { Folder, Email } from "~/types";

interface EmailPanelToolbarProps {
	email: Email;
	mailboxId?: string;
	isDraftFolder: boolean;
	isSending: boolean;
	moveToFolders: Folder[];
	lastReceivedMessage?: Email;
	onBack: () => void;
	onSendDraft: () => void;
	onEditDraft: () => void;
	onReply: () => void;
	onReplyAll: () => void;
	onForward: () => void;
	onToggleStar: () => void;
	onToggleRead: () => void;
	onMove: (folderId: string) => void;
	onViewSource: () => void;
	onPrint: () => void;
	onDelete: () => void;
}

export default function EmailPanelToolbar({
	email,
	mailboxId,
	isDraftFolder,
	isSending,
	moveToFolders,
	onBack,
	onSendDraft,
	onEditDraft,
	onReply,
	onReplyAll,
	onForward,
	onToggleStar,
	onToggleRead,
	onMove,
	onViewSource,
	onPrint,
	onDelete,
}: EmailPanelToolbarProps) {
	const { t, folderLabel } = useInboxLocale();
	const { readingPane } = useMailDisplay();
 const narrow=useNarrowViewport();
 return <>
    {narrow && <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-kumo-line px-3 py-2 md:hidden">
      {isDraftFolder ? <><Button variant="primary" loading={isSending} onClick={onSendDraft}>{t("Send","发送")}</Button><Button onClick={onEditDraft}>{t("Edit draft","编辑草稿")}</Button></> : <Button variant="primary" onClick={onReply} title={t("Draft a reply in the original conversation.","在原会话中起草回复。")}>{t("Reply","回复")}</Button>}
      <Popover>
        <Popover.Trigger render={<Button variant="secondary" title={t("Show reply, filing, print and deletion actions.","展开回复、整理、打印及删除操作。")} />}>{t("More actions","更多操作")}</Popover.Trigger>
        <Popover.Content align="end" className="z-50 max-h-[70dvh] w-64 max-w-[calc(100vw-2rem)] overflow-y-auto p-3">
          <Popover.Title className="mb-2 font-semibold">{t("Message actions","邮件操作")}</Popover.Title>
          <div className="grid gap-2">
          {!isDraftFolder && <><Popover.Close render={<Button onClick={onReplyAll}/>}>{t("Reply All","回复全部")}</Popover.Close><Popover.Close render={<Button onClick={onForward}/>}>{t("Forward","转发")}</Popover.Close></>}
          <Popover.Close render={<Button onClick={onToggleStar}/>}>{email.starred?t("Unstar","取消星标"):t("Star","加星标")}</Popover.Close>
          <Popover.Close render={<Button onClick={onToggleRead}/>}>{email.read?t("Mark unread","标为未读"):t("Mark read","标为已读")}</Popover.Close>
          <label className="grid gap-1 text-sm">{t("Move to folder","移到文件夹")}<select className="min-h-11 w-full rounded border border-kumo-line bg-kumo-base px-2" defaultValue="" title={t("Choosing a folder immediately moves this message.","选择文件夹后立即移动这封邮件。") } onChange={e=>{if(e.target.value)onMove(e.target.value);}}><option value="" disabled>{t("Choose folder","选择文件夹")}</option>{moveToFolders.map(f=><option key={f.id} value={f.id}>{folderLabel(f.id,f.name)}</option>)}</select></label>
          <Popover.Close render={<Button onClick={onPrint}/>}>{t("Print preview","打印预览")}</Popover.Close>
          <Popover.Close render={<Button onClick={onViewSource}/>}>{t("View source","查看原始邮件")}</Popover.Close>
          <Popover.Close render={<Button onClick={onDelete} title={t("Permanently deletes after confirmation; cannot be restored.","确认后永久删除，无法恢复。")}/>}>{t("Permanently delete…","永久删除…")}</Popover.Close>
          </div>
        </Popover.Content>
      </Popover>
    </div>}

		<div className="hidden items-center gap-1 px-3 py-2 border-b border-kumo-line shrink-0 md:flex md:px-4">
			<Button title={t("Return to the named view without sending or deleting mail.", "返回所示页面，不发送或删除邮件。")}
				variant="ghost"
				shape="square"
				size="sm"
				icon={<ArrowLeftIcon size={18} />}
				onClick={onBack}
				aria-label={t("Back to list", "返回列表")}
				className={readingPane === "off" ? "hidden" : "md:hidden shrink-0"}
			/>

			{isDraftFolder ? (
				<>
					<Button
						variant="primary"
						size="sm"
						icon={<PaperPlaneTiltIcon size={16} />}
						onClick={onSendDraft}
						loading={isSending}
					>
						{isSending ? t("Sending...", "正在发送…") : t("Send", "发送")}
					</Button>
					<Button title={t("Load this item into its editor so you can change and save it.", "将此项载入编辑框，修改后再保存。")}
						variant="secondary"
						size="sm"
						icon={<PencilSimpleIcon size={16} />}
						onClick={onEditDraft}
					>{t("Edit", "编辑")}</Button>
				</>
			) : (
				<>
					<Tooltip content={t("Reply", "回复")} side="bottom" asChild>
						<Button title={t("Draft a reply in this conversation to the sender.", "在原会话中起草给发件人的回复。")}
							variant="ghost"
							shape="square"
							size="sm"
							icon={<ArrowBendUpLeftIcon size={18} />}
							onClick={onReply}
							aria-label={t("Reply", "回复")}
						/>
					</Tooltip>
					<Tooltip content={t("Reply All", "回复全部")} side="bottom" asChild>
						<Button title={t("Draft a reply to all applicable participants; check recipients before sending.", "向会话中适用的参与者起草回复，发送前核对收件人。")}
							variant="ghost"
							shape="square"
							size="sm"
							icon={<ChatCircleIcon size={18} />}
							onClick={onReplyAll}
							aria-label={t("Reply All", "回复全部")}
						/>
					</Tooltip>
					<Tooltip content={t("Forward", "转发")} side="bottom" asChild>
						<Button title={t("Prepare a new forwarded message with original attachments; review recipients before sending.", "准备转发邮件并保留原附件，发送前核对收件人。")}
							variant="ghost"
							shape="square"
							size="sm"
							icon={<ArrowBendUpRightIcon size={18} />}
							onClick={onForward}
							aria-label={t("Forward", "转发")}
						/>
					</Tooltip>
				</>
			)}

			<div className="h-5 w-px bg-kumo-fill mx-0.5" />

			<Tooltip content={email.starred ? t("Unstar", "取消星标") : t("Star", "加星标")} side="bottom" asChild>
				<Button
					variant="ghost"
					shape="square"
					size="sm"
					icon={
						<StarIcon
							size={18}
							weight={email.starred ? "fill" : "regular"}
							className={email.starred ? "text-kumo-warning" : ""}
						/>
					}
					onClick={onToggleStar}
					aria-label={email.starred ? t("Unstar", "取消星标") : t("Star", "加星标")}
				/>
			</Tooltip>

			<Tooltip content={email.read ? t("Mark as unread", "标为未读") : t("Mark as read", "标为已读")} side="bottom" asChild>
				<Button
					variant="ghost"
					shape="square"
					size="sm"
					icon={email.read ? <EnvelopeSimpleIcon size={18} /> : <EnvelopeOpenIcon size={18} />}
					onClick={onToggleRead}
					aria-label={email.read ? t("Mark as unread", "标为未读") : t("Mark as read", "标为已读")}
				/>
			</Tooltip>

			<MoveToFolderMenu folders={moveToFolders} onMove={onMove} />

			<div className="ml-auto flex items-center gap-0.5">
				<Tooltip content={t("Print preview", "打印预览")} side="bottom" asChild>
					<Button title={t("Preview a printable version before printing or saving as PDF.", "先查看打印版，再打印或通过浏览器保存为 PDF。")} variant="ghost" shape="square" size="sm" icon={<PrinterIcon size={18} />} onClick={onPrint} aria-label={t("Print preview", "打印预览")} />
				</Tooltip>
				<Tooltip content={t("View source", "查看原始邮件")} side="bottom" asChild>
					<Button title={t("Inspect the message source and headers.", "查看邮件源码和邮件头。")}
						variant="ghost"
						shape="square"
						size="sm"
						icon={<CodeIcon size={18} />}
						onClick={onViewSource}
						aria-label={t("View source", "查看原始邮件")}
					/>
				</Tooltip>
				<Tooltip content={t("Delete", "删除")} side="bottom" asChild>
					<Button title={t("Permanently delete this message after confirmation; it cannot be restored.", "确认后永久删除这封邮件，无法恢复。")}
						variant="ghost"
						shape="square"
						size="sm"
						icon={<TrashIcon size={18} />}
						onClick={onDelete}
						aria-label={t("Delete", "删除")}
					/>
				</Tooltip>
				<Tooltip content={t("Close", "关闭")} side="bottom" asChild>
					<Button title={t("Close this dialog or edit without confirming a new action.", "关闭当前弹窗或编辑，不确认新的操作。")}
						variant="ghost"
						shape="square"
						size="sm"
						icon={<XIcon size={18} />}
						onClick={onBack}
						aria-label={t("Close", "关闭")}
						className="hidden md:inline-flex"
					/>
				</Tooltip>
			</div>
		</div>
	</>;
}

function MoveToFolderMenu({ folders, onMove }: { folders: Folder[]; onMove: (id: string) => void }) {
	const { t, folderLabel } = useInboxLocale();
	const [open, setOpen] = useState(false);
	const ref = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!open) return;
		const handler = (e: MouseEvent) => {
			if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
		};
		document.addEventListener("mousedown", handler);
		return () => document.removeEventListener("mousedown", handler);
	}, [open]);

	return (
		<div ref={ref} className="relative">
			<Tooltip content={t("Move to folder", "移到文件夹")} side="bottom" asChild>
				<Button title={t("Choose a destination folder in this mailbox.", "选择当前邮箱内的目标文件夹。")}
					variant="ghost"
					shape="square"
					size="sm"
					icon={<FolderSimpleIcon size={18} />}
					onClick={() => setOpen((o) => !o)}
					aria-label={t("Move to folder", "移到文件夹")}
				/>
			</Tooltip>
			{open && (
				<div className="absolute top-full left-0 z-50 mt-1 min-w-[160px] rounded-lg border border-kumo-line bg-kumo-elevated shadow-lg py-1">
					<div className="px-3 py-1.5 text-xs font-medium text-kumo-subtle">{t("Move to", "移到")}</div>
					<div className="h-px bg-kumo-line my-1" />
					{folders.map((f) => (
						<button
							key={f.id}
							type="button"
							className="w-full text-left px-3 py-1.5 text-sm text-kumo-default hover:bg-kumo-overlay transition-colors"
							onClick={() => { onMove(f.id); setOpen(false); }}
						>
							{folderLabel(f.id, f.name)}
						</button>
					))}
				</div>
			)}
		</div>
	);
}
