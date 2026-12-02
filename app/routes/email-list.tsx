import SelectHelp from "~/components/SelectHelp";
import BulkForwardDialog from "~/components/BulkForwardDialog";
import { correspondenceAddresses } from "../../shared/mail-identity";
// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import MailPagination from "~/components/MailPagination";
import { Badge, Button, Tooltip, useKumoToastManager } from "@cloudflare/kumo";
import {
	ArchiveIcon,
	ArrowBendUpLeftIcon,
	ArrowsClockwiseIcon,
	EnvelopeOpenIcon,
	EnvelopeSimpleIcon,
	FileIcon,
	PaperPlaneTiltIcon,
	PencilSimpleIcon,
	StarIcon,
	TrashIcon,
	TrayIcon,
} from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams, useParams } from "react-router";
import { Folders, getFolderDisplayName } from "shared/folders";
import { formatListDate } from "shared/dates";
import MailboxSplitView from "~/components/MailboxSplitView";
import { downloadSelected } from "~/lib/mailbox-batch";
import { useMailDisplay } from "~/lib/mail-display";
import { useInboxLocale } from "~/lib/inbox-locale";
import api from "~/services/api";
import { getSnippetText } from "~/lib/utils";
import {
	useDeleteEmail,
	useEmails,
	useMarkThreadRead,
	useUpdateEmail,
} from "~/queries/emails";
import { useFolders } from "~/queries/folders";
import { queryKeys } from "~/queries/keys";
import { useUIStore } from "~/hooks/useUIStore";
import type { Email } from "~/types";

const PAGE_SIZE = 25;
type BatchAction = "read" | "unread" | "move" | "attachments" | "export";

const FOLDER_EMPTY_STATES: Record<
	string,
	{
		icon: React.ReactNode;
		title: [string, string];
		description: [string, string];
		showCompose?: boolean;
	}
> = {
	[Folders.INBOX]: {
		icon: <TrayIcon size={48} weight="thin" className="text-kumo-subtle" />,
		title: ["Your inbox is empty", "收件箱为空"],
		description:
			["New emails will appear here when they arrive. Send an email to get the conversation started.", "收到的新邮件会显示在这里。你也可以先写一封邮件。"],
		showCompose: true,
	},
	[Folders.SENT]: {
		icon: (
			<PaperPlaneTiltIcon size={48} weight="thin" className="text-kumo-subtle" />
		),
		title: ["No sent emails", "暂无已发送邮件"],
		description: ["Emails you send will show up here.", "你发出的邮件会显示在这里。"],
		showCompose: true,
	},
	[Folders.DRAFT]: {
		icon: <FileIcon size={48} weight="thin" className="text-kumo-subtle" />,
		title: ["No drafts", "暂无草稿"],
		description: ["Emails you're still working on will be saved here.", "尚未写完的邮件会保存在这里。"],
		showCompose: true,
	},
	[Folders.ARCHIVE]: {
		icon: <ArchiveIcon size={48} weight="thin" className="text-kumo-subtle" />,
		title: ["Archive is empty", "归档为空"],
		description:
			["Move emails here to keep your inbox clean without deleting them.", "归档的邮件会保留在这里，以便日后查阅。"],
	},
	[Folders.TRASH]: {
		icon: <TrashIcon size={48} weight="thin" className="text-kumo-subtle" />,
		title: ["Trash is empty", "回收站为空"],
		description:
			["Deleted emails will appear here. You can restore them or permanently delete them.", "删除的邮件会显示在这里。你可以恢复或永久删除它们。"],
	},
};

function EmailListSkeleton() {
	return (
		<div className="animate-pulse space-y-1 p-2">
			{Array.from({ length: 8 }).map((_, i) => (
				<div key={i} className="flex items-center gap-3 px-3 py-3">
					<div className="w-4 h-4 rounded bg-kumo-fill" />
					<div className="w-5 h-5 rounded bg-kumo-fill" />
					<div className="flex-1 space-y-2">
						<div className="flex items-center gap-2">
							<div className="h-3 w-24 rounded bg-kumo-fill" />
							<div className="h-3 w-4 rounded bg-kumo-fill" />
							<div className="h-3 flex-1 rounded bg-kumo-fill" />
							<div className="h-3 w-12 rounded bg-kumo-fill" />
						</div>
						<div className="h-2.5 w-3/4 rounded bg-kumo-fill" />
					</div>
				</div>
			))}
		</div>
	);
}

function FolderEmptyState({
	folder,
	onCompose,
}: {
	folder?: string;
	onCompose: () => void;
}) {
	const { t } = useInboxLocale();
	const config: (typeof FOLDER_EMPTY_STATES)[string] = folder && Object.hasOwn(FOLDER_EMPTY_STATES, folder) ? FOLDER_EMPTY_STATES[folder] : {
		icon: (
			<EnvelopeSimpleIcon size={48} weight="thin" className="text-kumo-subtle" />
		),
		title: ["No emails", "暂无邮件"],
		description: ["This folder is empty.", "此文件夹没有邮件。"],
	};

	return (
		<div className="flex flex-col items-center justify-center py-24 px-6 text-center">
			<div className="mb-4">{config.icon}</div>
			<h3 className="text-base font-semibold text-kumo-default mb-1.5">
				{t(...config.title)}
			</h3>
			<p className="text-sm text-kumo-subtle max-w-xs mb-5">
				{t(...config.description)}
			</p>
			{"showCompose" in config && config.showCompose && (
				<Button title={t("Start a draft from the current mailbox; review recipients before sending.", "从当前邮箱开始写信，发送前可核对收件人。")}
					variant="primary"
					size="sm"
					icon={<PencilSimpleIcon size={16} />}
					onClick={onCompose}
				>{t("Compose", "写信")}</Button>
			)}
		</div>
	);
}

function conversationKey(email: Email) {
	return email.thread_id ? `thread:${email.thread_id}` : `email:${email.id}`;
}

export default function EmailListRoute() {
	const [composeParams,setComposeParams]=useSearchParams();

	const { mailboxId, folder } = useParams<{
		mailboxId: string;
		folder: string;
	}>();
	const {
		selectedEmailId,
		isComposing,
		selectEmail,
		closePanel,
		startCompose,
	} = useUIStore();
	const [page, setPage] = useState(1);
	const [selection, setSelection] = useState<Set<string>>(new Set());
	const [batchBusy, setBatchBusy] = useState(false);
	const [moveTo, setMoveTo] = useState("");
	const batchPending = useRef(false);
	const toast = useKumoToastManager();
	const { t, folderLabel } = useInboxLocale();
	const { density, readingPane } = useMailDisplay();

	const queryClient = useQueryClient();
	const updateEmail = useUpdateEmail();
	const markThreadRead = useMarkThreadRead();
	const deleteEmail = useDeleteEmail();

	const params = useMemo(
		() => ({
			folder: folder || "",
			page: String(page),
			limit: String(PAGE_SIZE),
		}),
		[folder, page],
	);

	const {
		data: emailData,
		isFetching: isRefreshing,
	} = useEmails(mailboxId, params, { refetchInterval: 30_000 });

	const emails = emailData?.emails ?? [];
	const totalCount = emailData?.totalCount ?? 0;

	const { data: folders = [] } = useFolders(mailboxId);
	const selectedRows = emails.filter((email) => selection.has(conversationKey(email)));
	const batchScope = `${mailboxId}/${folder}/${page}`;
	const scopeRef = useRef(batchScope);
	const [forward, setForward] = useState<{ scope: string; rows: (Email & { mailboxId: string })[] }>();
	useEffect(() => {
		scopeRef.current = batchScope;
		setSelection(new Set());
		setMoveTo("");
		setForward(undefined);
	}, [batchScope]);

	const toggleSelection = (emailId: string, checked: boolean) => {
		setSelection((previous) => {
			const next = new Set(previous);
			if (checked) next.add(emailId);
			else next.delete(emailId);
			return next;
		});
	};

	async function openForwardPreview() {
		if (!mailboxId || !selectedRows.length || batchPending.current) return;
		batchPending.current = true;
		setBatchBusy(true);
		try {
			const groups = await Promise.all(selectedRows.map(async row => {
				const messages = row.thread_id ? await api.getThread(mailboxId, row.thread_id) : [row];
				const expected = folder ?? row.folder_id ?? Folders.INBOX;
				const visible = messages.filter(message => (message.folder_id ?? Folders.INBOX) === expected);
				if (!visible.length) throw Error("Conversation changed");
				return visible.map(message => ({ ...message, mailboxId }));
			}));
			if (scopeRef.current === batchScope) setForward({ scope: batchScope, rows: groups.flat() });
		} catch {
			toast.add({ title: t("Could not load the selected conversations. Refresh and try again.", "无法加载所选会话，请刷新后重试。"), variant: "error" });
		} finally {
			batchPending.current = false;
			setBatchBusy(false);
		}
	}

	const runBatch = async (action: BatchAction, destination?: string) => {
		if (!mailboxId || !selectedRows.length || batchPending.current) return;
		batchPending.current = true;
		setBatchBusy(true);
		const completed = new Set<string>();
		const moved = new Set<string>();
		let failed = 0;
		const rows = selectedRows.slice();
		async function getCurrentMessages(row: Email) {
			const messages = row.thread_id
				? await api.getThread(mailboxId!, row.thread_id)
				: [await api.getEmail(mailboxId!, row.id)];
			const expectedFolder = folder ?? row.folder_id ?? Folders.INBOX;
			const inFolder = messages.filter((message) => (message.folder_id ?? Folders.INBOX) === expectedFolder);
			if (!inFolder.length) throw new Error(t("Conversation changed", "会话已变化"));
			return inFolder;
		}
		try {
			if (action === "attachments" || action === "export") {
				const groups = await Promise.all(rows.map(getCurrentMessages));
				const unique = [...new Map(groups.flat().map((item) => [item.id, item])).values()];
				const downloaded = await downloadSelected(
					mailboxId, unique, action === "export",
					t("This download exceeds 32 MB. Select fewer conversations.", "下载超过 32 MB，请减少选择的会话。"),
				);
				toast.add({ title: downloaded ? t("Download ready", "下载已准备好") : t("No attachments selected", "所选邮件没有附件") });
				return;
			}
			for (const row of rows) {
				try {
					const messages = await getCurrentMessages(row);
					const results = await Promise.allSettled(messages.map((message) => action === "move"
						? api.moveEmail(mailboxId, message.id, destination!)
						: api.updateEmail(mailboxId, message.id, { read: action === "read" })));
					if (action === "move") results.forEach((result, index) => {
						if (result.status === "fulfilled") moved.add(messages[index].id);
					});
					if (results.some((result) => result.status === "rejected")) failed++;
					else completed.add(conversationKey(row));
				} catch {
					failed++;
				}
			}
			if (scopeRef.current === batchScope) {
				setSelection((current) => new Set([...current].filter((id) => !completed.has(id))));
				const activeEmail = useUIStore.getState().selectedEmailId;
				if (activeEmail && moved.has(activeEmail)) closePanel();
			}
			toast.add({
				title: t(`Updated ${completed.size} of ${rows.length} conversations`, `已处理 ${completed.size}/${rows.length} 个会话`),
				description: failed ? t("Some messages could not be updated. Failed conversations remain selected where visible.", "部分邮件处理失败，可见的失败会话仍保留选中。") : undefined,
				variant: failed ? "error" : undefined,
			});
		} catch (error: unknown) {
			toast.add({ title: t("Download failed", "下载失败"), description: error instanceof Error ? error.message : undefined, variant: "error" });
		} finally {
			if (action !== "export" && action !== "attachments") {
				void queryClient.invalidateQueries({ queryKey: ["emails", mailboxId] });
				void queryClient.invalidateQueries({ queryKey: queryKeys.folders.list(mailboxId) });
			}
			batchPending.current = false;
			setBatchBusy(false);
		}
	};

	const folderId = folder ?? Folders.INBOX;
	const folderName = folderLabel(folderId, folders.find((item) => item.id === folderId)?.name ?? getFolderDisplayName(folderId));

	const isPanelOpen = readingPane === "right" && (selectedEmailId !== null || isComposing);

	// Track folder identity to detect folder changes vs page changes
	const prevFolderRef = useRef<string | undefined>(undefined);

	useEffect(() => {
		const folderChanged = prevFolderRef.current !== `${mailboxId}/${folder}`;
		prevFolderRef.current = `${mailboxId}/${folder}`;

		if (folderChanged) {
			closePanel();
			setPage(1);
		}
	}, [mailboxId, folder, closePanel]);
 useEffect(()=>{
  const to=composeParams.get('composeTo');if(!to)return;
  if(/^[^\s<>,;@]+@[^\s<>,;@]+\.[^\s<>,;@]+$/.test(to))startCompose({mode:'new',to});
  const next=new URLSearchParams(composeParams);next.delete('composeTo');setComposeParams(next,{replace:true});
 },[composeParams,setComposeParams,startCompose]);


	const toggleStar = (e: React.MouseEvent, email: Email) => {
		e.preventDefault();
		e.stopPropagation();
		if (mailboxId)
			updateEmail.mutate({
				mailboxId,
				id: email.id,
				data: { starred: !email.starred },
			});
	};

	const handleDelete = (e: React.MouseEvent, emailId: string) => {
		e.preventDefault();
		e.stopPropagation();
		if (mailboxId) {
			const confirmed = window.confirm(t("Are you sure you want to delete this email?", "确定要删除这封邮件吗？"));
			if (!confirmed) return;
			deleteEmail.mutate({ mailboxId, id: emailId });
			if (selectedEmailId === emailId) closePanel();
		}
	};

	const handleRefresh = () => {
		if (mailboxId) {
			queryClient.invalidateQueries({ queryKey: ["emails", mailboxId] });
			queryClient.invalidateQueries({
				queryKey: queryKeys.folders.list(mailboxId),
			});
		}
	};

	// Thread-aware helpers
	const hasUnread = (email: Email): boolean => {
		if (email.thread_unread_count !== undefined) {
			return email.thread_unread_count > 0;
		}
		return !email.read;
	};

	const handleRowClick = (email: Email) => {
		selectEmail(email.id);
		if (mailboxId && hasUnread(email)) {
			if (email.thread_id && email.thread_count && email.thread_count > 1) {
				markThreadRead.mutate({
					mailboxId,
					threadId: email.thread_id,
				});
			} else {
				updateEmail.mutate({
					mailboxId,
					id: email.id,
					data: { read: true },
				});
			}
		}
	};


	return (
		<MailboxSplitView
			selectedEmailId={selectedEmailId}
			isComposing={isComposing}
		>
				{/* Folder header */}
				<div className="flex items-center justify-between px-4 py-3.5 border-b border-kumo-line shrink-0 md:px-5">
					<h1 className="text-lg font-semibold text-kumo-default">
						{folderName}
					</h1>
					<div className="flex items-center gap-1">
						{totalCount > 0 && (
							<span className="text-sm text-kumo-subtle mr-2 hidden sm:inline">
								{t(`${totalCount} conversation${totalCount !== 1 ? "s" : ""}`, `${totalCount} 个会话`)}
							</span>
						)}
						<Tooltip
							content={isRefreshing ? t("Refreshing...", "正在刷新…") : t("Refresh", "刷新")}
							side="bottom"
							asChild
						>
							<Button title={t("Read the latest data without changing messages.", "重新读取最新数据，不修改邮件。")}
								variant="ghost"
								shape="square"
								size="sm"
								icon={
									<ArrowsClockwiseIcon
										size={18}
										className={isRefreshing ? "animate-spin" : ""}
									/>
								}
								onClick={handleRefresh}
								disabled={isRefreshing}
								aria-label={t("Refresh", "刷新")}
							/>
						</Tooltip>
					</div>
				</div>

				{emails.length > 0 && (
					<div className="flex flex-wrap items-center gap-2 border-b border-kumo-line px-4 py-2">
						<label className="flex min-h-8 items-center gap-2 text-sm">
							<input
								type="checkbox"
								checked={selectedRows.length === emails.length}
								ref={(input) => { if (input) input.indeterminate = selectedRows.length > 0 && selectedRows.length < emails.length; }}
								onChange={(event) => setSelection(new Set(event.target.checked ? emails.map(conversationKey) : []))}
								disabled={batchBusy}
							/>
							{t("Select page", "全选本页")}
						</label>
						{selectedRows.length > 0 && (
							<>
								<span role="status" className="text-sm text-kumo-subtle">
									{t(`${selectedRows.length} selected`, `已选 ${selectedRows.length} 项`)}
								</span>
								<Button title={t("Mark selected mail read; this does not resolve follow-up.", "将所选邮件标为已读，不改变跟进是否完成。")} variant="secondary" size="sm" disabled={batchBusy} onClick={() => void runBatch("read")}>{t("Mark read", "标为已读")}</Button>
								<Button title={t("Mark selected mail unread so it remains visible as unread work.", "将所选邮件标为未读，便于后续查看。")} variant="secondary" size="sm" disabled={batchBusy} onClick={() => void runBatch("unread")}>{t("Mark unread", "标为未读")}</Button>
								{folder !== Folders.ARCHIVE && <Button title={t("Move this mail to Archive; keep it available for search.", "将邮件移到归档，之后仍可搜索。")} variant="secondary" size="sm" disabled={batchBusy} onClick={() => void runBatch("move", Folders.ARCHIVE)}>{t("Archive", "归档")}</Button>}
                                <details className="w-full rounded-md border border-kumo-line bg-kumo-recessed px-3 py-1">
                                    <summary className="cursor-pointer py-2 text-sm font-medium"
                                        title={t("Show folder moves, Trash and downloads for the current selection.", "展开当前所选会话的移动、回收站和下载操作。")}>
                                        {t("More batch actions", "更多批量操作")}
                                    </summary>
                                    <div className="flex flex-wrap items-center gap-2 pb-2">
								{folder !== Folders.TRASH && <Button title={t("Move mail to Trash, where it can be restored.", "将邮件移到回收站，之后可恢复。")} variant="secondary" size="sm" disabled={batchBusy} onClick={() => void runBatch("move", Folders.TRASH)}>{t("Move to Trash", "移到回收站")}</Button>}

								<Button title={t("Download the attachments associated with the selected mail.", "下载所选邮件关联的附件。")} variant="secondary" size="sm" disabled={batchBusy} onClick={() => void runBatch("attachments")}>{t("Download attachments", "下载附件")}</Button>
								<Button title={t("Download a standard reconstructed email file with its attachments.", "下载包含附件的标准重建邮件文件。")} variant="secondary" size="sm" disabled={batchBusy} onClick={() => void runBatch("export")}>{t("Export .eml", "导出 .eml")}</Button>
								{folder !== Folders.DRAFT && <Button title={t("Review the original messages and recipient before forwarding.", "转发前确认每封原件和收件人。")} variant="secondary" size="sm" disabled={batchBusy}
									onClick={() => void openForwardPreview()}>{t("Forward selected mail", "批量转发邮件")}</Button>}
								<div role="group" aria-label={t("Move selected conversations", "移动所选会话")} className="flex w-full flex-wrap items-center gap-2 rounded-lg border border-kumo-line bg-kumo-recessed p-3">
									<span className="text-sm">{t("Destination folder", "目标文件夹")}</span>
								<SelectHelp className="min-w-0 flex-1 sm:max-w-80" text={t("Choose a folder in this mailbox, then Move immediately moves the selected messages. Sent and Drafts cannot be destinations.","选择此邮箱的目标文件夹后，点击移动将立即执行；已发送和草稿不能作为目标。")}> <select className="min-h-10 min-w-0 flex-1 rounded-md border border-kumo-line bg-kumo-base px-2 text-sm sm:max-w-72" aria-label={t("Destination folder", "目标文件夹")} value={moveTo} onChange={event => setMoveTo(event.target.value)} disabled={batchBusy}>
									<option value="">{t("Choose folder", "选择文件夹")}</option>
									{folders.filter((item) => item.id !== folder && item.id !== Folders.DRAFT && item.id !== Folders.SENT).map((item) => (
										<option key={item.id} value={item.id}>{folderLabel(item.id, item.name)}</option>
									))}
								</select> </SelectHelp>
								<Button title={t("Move selected mail directly to the chosen folder.", "将选中邮件直接移到指定文件夹。")} variant="secondary" size="sm" disabled={batchBusy || !moveTo} onClick={() => void runBatch("move", moveTo)}>{t("Move", "移动")}</Button>
								</div>
                                    </div>
                                </details>
							</>
						)}
					</div>
				)}
				{forward?.scope === batchScope && <BulkForwardDialog rows={forward.rows} onClose={() => setForward(undefined)} />}
				{/* Email rows */}
				<div className="flex-1 overflow-y-auto">
				{isRefreshing && emails.length === 0 ? (
					<EmailListSkeleton />
				) : emails.length > 0 ? (
						<div>
							{emails.map((email) => {
								const isSelected = selectedEmailId === email.id;
								const snippet = getSnippetText(email.snippet);
								return (
									<div
										key={email.id}
										role="button"
										tabIndex={0}
										onClick={() => handleRowClick(email)}
										onKeyDown={(e) => {
											if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
												e.preventDefault();
												handleRowClick(email);
											}
										}}
										className={`group flex items-center gap-3 w-full text-left cursor-pointer transition-colors border-b border-kumo-line px-4 md:px-6 ${density === "compact" ? "py-1" : "py-2.5 md:py-3"} ${
											isPanelOpen ? "md:px-4" : ""
										} ${isSelected ? "bg-kumo-tint" : "hover:bg-kumo-tint"}`}
									>
										<input type="checkbox"
											aria-label={t(`Select ${email.subject}`, `选择 ${email.subject}`)}
											checked={selection.has(conversationKey(email))}
											disabled={batchBusy}
											onClick={(event) => event.stopPropagation()}
											onChange={(event) => toggleSelection(conversationKey(email), event.target.checked)}
										/>
										{/* Unread dot */}
										<div className="w-2.5 shrink-0 flex justify-center">
											{hasUnread(email) && (
												<div className="h-2 w-2 rounded-full bg-kumo-brand" />
											)}
										</div>

										{/* Star */}
										<button
											type="button"
											className="shrink-0 p-0.5 bg-transparent border-0 cursor-pointer"
											aria-label={email.starred ? t("Remove star", "取消星标") : t("Star", "加星标")}
											title={email.starred ? t("Remove star", "取消星标") : t("Star", "加星标")}
											onClick={(e) => {
												e.stopPropagation();
												toggleStar(e, email);
											}}
										>
											<StarIcon
												size={16}
												weight={email.starred ? "fill" : "regular"}
												className={
													email.starred
														? "text-kumo-warning"
														: "text-kumo-subtle hover:text-kumo-warning"
												}
											/>
										</button>

										{/* Content */}
										<div className="min-w-0 flex-1">
											<div className="flex items-center gap-2">
												<span
													className={`min-w-0 break-all whitespace-normal text-sm ${hasUnread(email) ? "font-semibold text-kumo-default" : "text-kumo-strong"}`}
												>
													{correspondenceAddresses(email, mailboxId, folder) || t("No recipients", "尚未填写收件人")}
												</span>
												{email.customer_segment && (
													<span className="shrink-0">
														<Badge variant="secondary">{email.customer_segment === "business" ? "B2B" : t("Personal", "个人客户")}</Badge>
													</span>
												)}
												{(email.thread_count ?? 1) > 1 && (
													<span className="shrink-0 text-xs text-kumo-subtle bg-kumo-fill rounded-full px-1.5 py-0.5 font-medium">
														{email.thread_count}
													</span>
												)}
												{email.has_draft && (
													<span className="shrink-0 text-xs text-kumo-destructive font-medium">{t("Draft", "草稿")}</span>
												)}
												{email.reminder_due_at != null && <Badge variant="secondary">{t("Reminder due", "提醒已到期")}</Badge>}
												{email.needs_reply && !email.has_draft && (
													<Tooltip content={t("Needs reply", "待回复")} asChild>
														<span className="shrink-0 text-kumo-warning">
															<ArrowBendUpLeftIcon size={14} weight="bold" />
														</span>
													</Tooltip>
												)}
												<span className="text-sm text-kumo-subtle shrink-0 ml-auto">
													{formatListDate(email.date)}
												</span>
											</div>
											<div className="truncate text-sm mt-0.5">
												<span
													className={hasUnread(email) ? "font-medium text-kumo-default" : "text-kumo-subtle"}
												>
													{email.subject}
												</span>
											{snippet && (
												<span className="text-kumo-subtle font-normal">
													{" "}&mdash; {snippet}
												</span>
											)}
										</div>
									</div>

										{/* Hover actions */}
										<div className="hidden group-hover:flex items-center shrink-0">
											<Tooltip content={email.read ? t("Mark unread", "标为未读") : t("Mark read", "标为已读")} asChild>
												<Button
													variant="ghost"
													shape="square"
													size="sm"
													icon={email.read ? <EnvelopeSimpleIcon size={14} /> : <EnvelopeOpenIcon size={14} />}
													onClick={(e) => {
														e.stopPropagation();
														if (mailboxId)
															updateEmail.mutate({
																mailboxId,
																id: email.id,
																data: { read: !email.read },
															});
													}}
													aria-label={email.read ? t("Mark unread", "标为未读") : t("Mark read", "标为已读")}
												/>
											</Tooltip>
											<Tooltip content={t("Delete", "删除")} asChild>
												<Button title={t("Permanently delete this message after confirmation; it cannot be restored.", "确认后永久删除这封邮件，无法恢复。")}
													variant="ghost"
													shape="square"
													size="sm"
													icon={<TrashIcon size={14} />}
													onClick={(e) => handleDelete(e, email.id)}
													aria-label={t("Delete", "删除")}
												/>
											</Tooltip>
										</div>
									</div>
								);
							})}
						</div>
					) : (
						<FolderEmptyState
							folder={folder}
							onCompose={() => startCompose()}
						/>
					)}
				</div>

				{/* Pagination */}
				{totalCount > PAGE_SIZE && (
					<div className="flex justify-center py-3 border-t border-kumo-line shrink-0">
						<MailPagination
							page={page}
							setPage={setPage}
							perPage={PAGE_SIZE}
							totalCount={totalCount}
						/>
					</div>
				)}
		</MailboxSplitView>
	);
}
