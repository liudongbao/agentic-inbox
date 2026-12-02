import { mailboxDisplayName } from "../../shared/mail-identity";
import { useMailDisplay } from "~/lib/mail-display";
// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { Badge, Button, Dialog, Input, Tooltip } from "@cloudflare/kumo";
import {
	ArchiveIcon,
	TagIcon,
	CaretLeftIcon,
	ChatCircleDotsIcon,
	FileIcon,
	FolderIcon,
	PaperPlaneTiltIcon,
	PencilSimpleIcon,
	PlusIcon,
	TrashIcon,
	TrayIcon,
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import api from "~/services/api";
import { queryKeys } from "~/queries/keys";
import { useMemo, useState } from "react";
import { NavLink, useLocation, useNavigate, useParams } from "react-router";
import { Folders, SYSTEM_FOLDER_IDS } from "shared/folders";
import { useInboxLocale } from "~/lib/inbox-locale";
import { useCreateFolder, useFolders } from "~/queries/folders";
import { useMailbox } from "~/queries/mailboxes";
import { useUIStore } from "~/hooks/useUIStore";

const FOLDER_ICONS: Record<string, React.ReactNode> = {
	[Folders.INBOX]: <TrayIcon size={18} weight="regular" />,
	[Folders.SENT]: <PaperPlaneTiltIcon size={18} weight="regular" />,
	[Folders.DRAFT]: <FileIcon size={18} weight="regular" />,
	[Folders.ARCHIVE]: <ArchiveIcon size={18} weight="regular" />,
	[Folders.TRASH]: <TrashIcon size={18} weight="regular" />,
};

const SYSTEM_FOLDER_LINKS = [
	{ id: Folders.INBOX, label: "Inbox" },
	{ id: Folders.SENT, label: "Sent" },
	{ id: Folders.DRAFT, label: "Drafts" },
	{ id: Folders.ARCHIVE, label: "Archive" },
	{ id: Folders.TRASH, label: "Trash" },
];

interface FolderLinkProps {
	to: string;
	icon: React.ReactNode;
	label: string;
	unreadCount?: number;
	pendingReplyCount?: number;
	pendingReplyLabel?: string;
	onClick?: () => void;
}

function FolderLink({
	to,
	icon,
	label,
	unreadCount,
	pendingReplyCount,
	pendingReplyLabel,
	onClick,
}: FolderLinkProps) {
	return (
		<NavLink
			to={to}
			onClick={onClick}
			className={({ isActive }) =>
				`flex items-center gap-3 py-2 px-3 rounded-md text-sm transition-colors ${
					isActive
						? "bg-kumo-fill font-semibold text-kumo-default"
						: "text-kumo-strong hover:bg-kumo-tint"
				}`
			}
		>
			<span className="shrink-0">{icon}</span>
			<span className="truncate flex-1">{label}</span>
			{unreadCount != null && unreadCount > 0 && (
				<Badge variant="secondary">{unreadCount}</Badge>
			)}
			{pendingReplyCount != null && pendingReplyCount > 0 && (
				<span title={pendingReplyLabel} className="shrink-0 rounded-full bg-kumo-warning/35 px-2 py-0.5 text-xs font-medium tabular-nums text-kumo-default">
					<span aria-hidden="true">{pendingReplyCount}</span>
					<span className="sr-only">{pendingReplyLabel}</span>
				</span>
			)}
		</NavLink>
	);
}

export default function Sidebar() {
	const { mailboxId } = useParams<{ mailboxId: string }>();
	const navigate = useNavigate();
	const { mailboxIdentity } = useMailDisplay();
	const location = useLocation();
	const openComposeModal = useUIStore((state) => state.openComposeModal);
	const { data: config } = useQuery({ queryKey: queryKeys.config, queryFn: () => api.getConfig(), staleTime: 60_000 });
	const { data: folders = [] } = useFolders(mailboxId);
	const { t, folderLabel } = useInboxLocale();
	const pendingReplyCount = folders.find((folder) => folder.id === Folders.INBOX)?.pendingCount ?? 0;
	const createFolderMutation = useCreateFolder();
	const { startCompose, closeSidebar } = useUIStore();
	const { data: currentMailbox } = useMailbox(mailboxId);
	const [isCreateFolderOpen, setIsCreateFolderOpen] = useState(false);
	const [newFolderName, setNewFolderName] = useState("");

	const customFolders = useMemo(
		() =>
			folders.filter((f) => !(SYSTEM_FOLDER_IDS as readonly string[]).includes(f.id)),
		[folders],
	);

	const getUnreadCount = (folderId: string) => {
		const found = folders.find((f) => f.id === folderId);
		return found?.unreadCount || 0;
	};

	const handleCreateFolder = (e: React.FormEvent) => {
		e.preventDefault();
		if (newFolderName.trim() && mailboxId) {
			createFolderMutation.mutate({ mailboxId, name: newFolderName.trim() });
			setNewFolderName("");
			setIsCreateFolderOpen(false);
		}
	};

	const displayName = mailboxDisplayName(currentMailbox ?? { email: mailboxId ?? t("Mailbox", "邮箱") });

	const handleNavClick = () => {
		// Close mobile sidebar on navigation
		closeSidebar();
	};

	return (
		<aside className="h-full w-64 bg-kumo-recessed flex flex-col shrink-0 border-r border-kumo-line">
			{/* Back + identity */}
			<div className="px-4 pt-4 pb-1">
				<button
					type="button"
					onClick={() => {
						navigate("/");
						closeSidebar();
					}}
					className="flex items-center gap-1.5 text-kumo-subtle text-sm hover:text-kumo-default transition-colors mb-2.5 cursor-pointer bg-transparent border-0 p-0"
				>
					<CaretLeftIcon size={14} />
					<span>{t("Mailboxes", "邮箱")}</span>
				</button>
				<div className="px-1" title={currentMailbox?.email || mailboxId}>
					<div className="text-base font-semibold text-kumo-default break-all">
						{mailboxIdentity === "address" ? currentMailbox?.email || mailboxId : displayName}
					</div>
					{mailboxIdentity === "both" && displayName !== (currentMailbox?.email || mailboxId) && <div className="break-all text-sm text-kumo-subtle mt-0.5">
						{currentMailbox?.email || mailboxId}
					</div>}
				</div>
			</div>

			{/* Compose */}
			<div className="px-3 py-3">
				<Button title={t("Start a draft from the current mailbox; review recipients before sending.", "从当前邮箱开始写信，发送前可核对收件人。")}
					variant="primary"
					icon={<PencilSimpleIcon size={16} />}
					onClick={() => {
						if (location.pathname.endsWith("/settings")) {
							handleNavClick();
							openComposeModal();
						} else startCompose();
					}}
					className="w-full"
				>{t("Compose", "写信")}</Button>
			</div>

			{/* Navigation */}
			<nav className="flex-1 overflow-y-auto px-2 space-y-0.5">
				{SYSTEM_FOLDER_LINKS.map((folder) => (
					<FolderLink
						key={folder.id}
						to={`/mailbox/${mailboxId}/emails/${folder.id}`}
						icon={FOLDER_ICONS[folder.id]}
						label={folderLabel(folder.id, folder.label)}
						unreadCount={getUnreadCount(folder.id)}
						onClick={handleNavClick}
					/>
				))}

				<FolderLink
					to={`/mailbox/${mailboxId}/support`}
					icon={<ChatCircleDotsIcon size={18} />}
					label={t("Customer follow-up", "客服跟进")}
					pendingReplyCount={pendingReplyCount}
					pendingReplyLabel={t(`${pendingReplyCount} need reply`, `${pendingReplyCount} 待回复`)}
					onClick={handleNavClick}
				/>
				<FolderLink to={`/contacts?mailbox=${encodeURIComponent(mailboxId??'')}`} icon={<ChatCircleDotsIcon size={18} />} label={t("Address book", "地址簿")} onClick={handleNavClick} />
				<FolderLink to={`/mailbox/${mailboxId}/organization`} icon={<TagIcon size={18} />}
					label={t("Organize mail", "整理邮件")} onClick={handleNavClick} />
				{config && (config.orderMailMailboxes?.includes(mailboxId ?? "") || config.orderMailMailbox === mailboxId) && (
					<FolderLink to={`/mailbox/${mailboxId}/order-mail`} icon={<PaperPlaneTiltIcon size={18} />}
						label={t("Order email", "订单邮件")} onClick={handleNavClick} />
				)}
				{/* Custom folders */}
				{customFolders.length > 0 && (
					<div className="pt-5">
						<div className="flex items-center justify-between px-3 mb-1.5">
							<span className="text-xs uppercase tracking-wider font-semibold text-kumo-subtle">
								{t("Folders", "文件夹")}
							</span>
							<Tooltip content={t("New folder", "新建文件夹")} asChild>
								<Button title={t("Create the item described in the current form.", "创建当前表单所描述的项目。")}
									variant="ghost"
									shape="square"
									size="sm"
									icon={<PlusIcon size={16} />}
									onClick={() => setIsCreateFolderOpen(true)}
									aria-label={t("Create new folder", "新建文件夹")}
								/>
							</Tooltip>
						</div>
						{customFolders.map((folder) => (
							<FolderLink
								key={folder.id}
								to={`/mailbox/${mailboxId}/emails/${folder.id}`}
								icon={<FolderIcon size={18} />}
								label={folderLabel(folder.id, folder.name)}
								unreadCount={folder.unreadCount}
								onClick={handleNavClick}
							/>
						))}
					</div>
				)}

				{/* Add folder button when no custom folders */}
				{customFolders.length === 0 && (
					<div className="pt-5">
						<div className="flex items-center justify-between px-3 mb-1.5">
							<span className="text-xs uppercase tracking-wider font-semibold text-kumo-subtle">
								{t("Folders", "文件夹")}
							</span>
							<Tooltip content={t("New folder", "新建文件夹")} asChild>
								<Button title={t("Create the item described in the current form.", "创建当前表单所描述的项目。")}
									variant="ghost"
									shape="square"
									size="sm"
									icon={<PlusIcon size={16} />}
									onClick={() => setIsCreateFolderOpen(true)}
									aria-label={t("Create new folder", "新建文件夹")}
								/>
							</Tooltip>
						</div>
					</div>
				)}
			</nav>

			{/* Create folder dialog */}
			<Dialog.Root
				open={isCreateFolderOpen}
				onOpenChange={setIsCreateFolderOpen}
			>
				<Dialog size="sm" className="p-6">
					<Dialog.Title className="text-base font-semibold mb-4">{t("Create folder", "新建文件夹")}</Dialog.Title>
					<form onSubmit={handleCreateFolder} className="space-y-4">
						<Input
							label={t("Folder name", "文件夹名称")}
							placeholder={t("e.g. Projects", "例如：项目")}
							value={newFolderName}
							onChange={(e) => setNewFolderName(e.target.value)}
							required
						/>
						<div className="flex justify-end gap-2">
							<Dialog.Close
								render={(props) => (
									<Button title={t("Close this dialog or edit without confirming a new action.", "关闭当前弹窗或编辑，不确认新的操作。")} {...props} variant="secondary">{t("Cancel", "取消")}</Button>
								)}
							/>
							<Button title={t("Create the item described in the current form.", "创建当前表单所描述的项目。")}
								type="submit"
								variant="primary"
								disabled={!newFolderName.trim()}
							>{t("Create", "创建")}</Button>
						</div>
					</form>
				</Dialog>
			</Dialog.Root>
		</aside>
	);
}
