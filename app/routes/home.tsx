import SignOutButton from "~/components/SignOutButton";
import SelectHelp from "~/components/SelectHelp";
import LanguageSwitch from "~/components/LanguageSwitch";
import { mailboxDisplayName } from "../../shared/mail-identity";
import MailboxIdentityControl from "~/components/MailboxIdentityControl";
import { useMailDisplay } from "~/lib/mail-display";
import MailboxBatchReview from "~/components/MailboxBatchReview";
// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import {
	Badge,
	Button,
	Dialog,
	Input,
	Loader,
	Select,
	Text,
	useKumoToastManager,
} from "@cloudflare/kumo";
import { EnvelopeIcon, MagnifyingGlassIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link as RouterLink } from "react-router";
import api from "~/services/api";
import { useInboxAppearance, useInboxLocale } from "~/lib/inbox-locale";
import {
	useCreateMailbox,
	useDeleteMailbox,
	useMailboxes,
} from "~/queries/mailboxes";
import { queryKeys } from "~/queries/keys";
import { supportFoldersQuery } from "~/queries/folders";
import { Folders } from "../../shared/folders";

function AddressText({address}:{address:string}){const at=address.lastIndexOf('@');return at>0?<>{address.slice(0,at+1)}<wbr/>{address.slice(at+1)}</>:<>{address}</>;}

export function meta() {
	return [{ title: "Agentic Inbox" }];
}

export default function HomeRoute() {
	const toastManager = useKumoToastManager();
	const { mailboxIdentity } = useMailDisplay();
	const { t } = useInboxLocale();
	const { appearance, saveAppearance } = useInboxAppearance();
	const { data: mailboxes = [], refetch: refetchMailboxes, isFetched: mailboxesFetched, isError: mailboxesFailed } = useMailboxes();
	const createMailbox = useCreateMailbox();
	const deleteMailbox = useDeleteMailbox();

	const { data: configData } = useQuery({
		queryKey: queryKeys.config,
		queryFn: () => api.getConfig(),
		staleTime: Infinity, // config rarely changes
	});

	const domains = configData?.domains ?? [];
	const emailAddresses = configData?.emailAddresses ?? [];

	const batchPanelRef = useRef<HTMLDivElement>(null);
	const [batchExecuting, setBatchExecuting] = useState(false);
	const [selectedMailboxes, setSelectedMailboxes] = useState(new Set<string>());
	const [layout, setLayout] = useState<"cards" | "list">("cards");
	useEffect(() => {
		try {
			if (window.localStorage.getItem("agentic-inbox-home-layout") === "list") setLayout("list");
		} catch {}
	}, []);
	const changeLayout = (next: "cards" | "list") => {
		setLayout(next);
		try { window.localStorage.setItem("agentic-inbox-home-layout", next); } catch {}
	};

	const [isCreateOpen, setIsCreateOpen] = useState(false);
 const [displayOpen,setDisplayOpen]=useState(false);
	const [newPrefix, setNewPrefix] = useState("");
	const [selectedDomain, setSelectedDomain] = useState("");
	const [newName, setNewName] = useState("");
	const [isCreating, setIsCreating] = useState(false);
	const [createError, setCreateError] = useState<string | null>(null);
	const [isDeleteOpen, setIsDeleteOpen] = useState(false);
	const [mailboxToDelete, setMailboxToDelete] = useState<{
		id: string;
		email: string;
	} | null>(null);
	const [isDeleting, setIsDeleting] = useState(false);

	// Set default domain when config loads
	useEffect(() => {
		if (domains.length > 0 && !selectedDomain) {
			setSelectedDomain(domains[0]);
		}
	}, [domains, selectedDomain]);

	// Auto-create mailboxes from config (run once when both data sources are ready)
	const autoCreateDone = useRef(false);
	useEffect(() => {
		if (autoCreateDone.current) return;
		if (emailAddresses.length === 0 || !mailboxesFetched) return;
		const existingEmails = new Set(
			mailboxes.map((m) => m.email.toLowerCase()),
		);
		const toCreate = emailAddresses.filter(
			(addr) => !existingEmails.has(addr.toLowerCase()),
		);
		if (toCreate.length === 0) {
			autoCreateDone.current = true;
			return;
		}
		autoCreateDone.current = true;
		let cancelled = false;
		Promise.all(
			toCreate.map((addr) => {
				const localPart = addr.split("@")[0] || addr;
				return api.createMailbox(addr, localPart).catch(() => {});
			}),
		).then(() => { if (!cancelled) refetchMailboxes(); });
		return () => { cancelled = true; };
	}, [emailAddresses, mailboxes, refetchMailboxes]);

	const handleCreate = async (e: FormEvent) => {
		e.preventDefault();
		setCreateError(null);
		if (!newPrefix || !selectedDomain) {
			setCreateError(t("Please fill in all fields", "请填写必填项"));
			return;
		}
		const email = `${newPrefix}@${selectedDomain}`;
		const name = newName || newPrefix;
		setIsCreating(true);
		try {
			await createMailbox.mutateAsync({ email, name });
			toastManager.add({ title: t("Mailbox created successfully!", "邮箱已创建") });
			setIsCreateOpen(false);
			setNewPrefix("");
			setNewName("");
		} catch (err: unknown) {
			const message = (err instanceof Error ? err.message : null) || t("Failed to create mailbox", "无法创建邮箱");
			setCreateError(message);
		} finally {
			setIsCreating(false);
		}
	};

	const handleDelete = async () => {
		if (!mailboxToDelete) return;
		setIsDeleting(true);
		try {
			await deleteMailbox.mutateAsync(mailboxToDelete.id);
			toastManager.add({ title: t("Mailbox deleted", "邮箱已删除") });
			setIsDeleteOpen(false);
			setMailboxToDelete(null);
		} catch {
			toastManager.add({ title: t("Failed to delete mailbox", "无法删除邮箱"), variant: "error" });
		} finally {
			setIsDeleting(false);
		}
	};

	const isConfigured = emailAddresses.length > 0;
	const accounts = isConfigured
		? emailAddresses.map((addr) => {
                const stored=mailboxes.find(mailbox=>mailbox.email.toLowerCase()===addr.toLowerCase());
                return {id:addr,email:addr,name:mailboxDisplayName(stored??{email:addr}),nameUnavailable:stored?.nameUnavailable??false};
            })
        : mailboxes.map(mailbox => ({ ...mailbox, name: mailboxDisplayName(mailbox) }));

	const existingIds = new Set(mailboxes.map((mailbox) => mailbox.id));
	const inboxQueries = useQueries({
		queries: accounts.map((account) => supportFoldersQuery(account.id, existingIds.has(account.id))),
	});
	const rankedAccounts = accounts.map((account, index) => ({
		...account,
		index,
		unread: inboxQueries[index]?.data?.find((item) => item.id === Folders.INBOX)?.unreadCount,
		countFailed: inboxQueries[index]?.isError,
		pending: inboxQueries[index]?.data?.find((item) => item.id === Folders.INBOX)?.pendingCount,
	})).sort((a, b) => (b.unread ?? 0) - (a.unread ?? 0)
		|| Number((b.pending ?? 0) > 0) - Number((a.pending ?? 0) > 0)
		|| a.index - b.index);
	const isLoading = !configData;
	const selectable = accounts.filter(account => existingIds.has(account.id));
	const selectedIds = selectable.filter(account => selectedMailboxes.has(account.id)).map(account => account.id).sort();

	return (
		<div className="isolate min-h-screen bg-kumo-recessed">
			<div className="mx-auto max-w-[1600px] px-3 py-4 md:px-5 md:py-5">
				<div className="mb-4 border-b border-kumo-line pb-4">
					<div className="flex flex-wrap items-center justify-between gap-3">
						<h1 className="text-2xl font-bold text-kumo-default">{t("Mailboxes", "邮箱")}</h1>
						<div className="flex flex-wrap items-center gap-2">
							<div role="group" aria-label={t("Mailbox layout", "邮箱显示方式")} className="flex items-center gap-1 rounded-md border border-kumo-line p-0.5">
								<Button title={t("Show compact mailbox cards, with unread first, then mailboxes that need a reply.", "以紧凑卡片展示邮箱，未读优先，其次是待回复。")} variant={layout === "cards" ? "secondary" : "ghost"} size="sm" aria-pressed={layout === "cards"} onClick={() => changeLayout("cards")}>{t("Cards", "卡片")}</Button>
								<Button title={t("Show mailboxes as a vertical list; keep the current selection.", "将邮箱改为纵向列表，保留当前勾选。")} variant={layout === "list" ? "secondary" : "ghost"} size="sm" aria-pressed={layout === "list"} onClick={() => changeLayout("list")}>{t("List", "列表")}</Button>
							</div>

                            <Button size="sm" variant="secondary" title={t("Choose how mailbox names, addresses and appearance are displayed.","设置邮箱名称、地址的展示方式及界面外观。")} onClick={()=>setDisplayOpen(true)}>{t("Display settings","显示设置")}</Button>
                            <RouterLink title={t("Manage correspondents, tags and notes, and find their mail history.", "管理往来联系人、标签和备注，查找历史邮件。")} to="/contacts" className="rounded-md px-2 py-2 text-sm hover:bg-kumo-tint">{t("Address book", "地址簿")}</RouterLink>
							<RouterLink className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 text-sm text-kumo-link hover:bg-kumo-tint" to="/search">
								<MagnifyingGlassIcon size={16} />{t("Search mailboxes", "搜索邮箱")}
							</RouterLink>
							<LanguageSwitch /><SignOutButton />
						</div>
						{!isConfigured && (
							<Button title={t("Create a mailbox on an already configured domain; does not buy a domain or change DNS.", "在已配置域名创建邮箱，不购买域名或修改 DNS。")}
								variant="primary"
								icon={<PlusIcon size={16} />}
								onClick={() => setIsCreateOpen(true)}
							>{t("New Mailbox", "新建邮箱")}</Button>
						)}
					</div>

				</div>

                <Dialog.Root open={displayOpen} onOpenChange={setDisplayOpen}>
                  <Dialog size="sm" className="p-5">
                    <Dialog.Title className="mb-4 text-lg font-semibold">{t("Display settings","显示设置")}</Dialog.Title>
                    <div className="space-y-4">							<MailboxIdentityControl />
							<SelectHelp text={t('Follow system uses the device color scheme. Light and dark override it in this browser only.','跟随系统采用设备的外观；浅色和深色在当前浏览器单独保存。')}> <Select className="w-full" label={t("Appearance","外观")} aria-label={t("Appearance", "外观")} value={appearance} onValueChange={saveAppearance} renderValue={value=>value==='dark'?t('Dark','深色'):value==='light'?t('Light','浅色'):t('System theme','跟随系统')}>
                                <Select.Option value="system">{t("System theme", "跟随系统")}</Select.Option><Select.Option value="light">{t("Light", "浅色")}</Select.Option><Select.Option value="dark">{t("Dark", "深色")}</Select.Option>
                            </Select> </SelectHelp>
</div>
                    <p className="mt-4 text-sm text-kumo-subtle">{t("Saved in this browser. These choices do not change email addresses or sender identity.","偏好保存在当前浏览器，不改变邮箱地址或实际发件身份。")}</p>
                    <div className="mt-5 flex justify-end"><Button onClick={()=>setDisplayOpen(false)}>{t("Done","完成")}</Button></div>
                  </Dialog>
                </Dialog.Root>

				{(mailboxesFailed || accounts.some(account=>account.nameUnavailable)) && <p role="alert" className="mb-3 text-sm">{t("Some mailbox names could not be read. Addresses remain available; refresh to retry names.","部分邮箱名称读取失败，仍可使用完整地址；刷新可重试读取名称。")}</p>}
                {mailboxIdentity !== 'address' && accounts.length>0 && accounts.every(account=>account.name===account.email) && !accounts.some(account=>account.nameUnavailable) && <p className="mb-2 text-sm text-kumo-subtle">{t("No separate names are set. Add a display name in each mailbox's Settings; until then its address is shown.","尚未设置独立名称。可在各邮箱设置中填写显示名称，未设置时显示完整地址。")}</p>}
                {!isLoading && selectable.length > 0 && <div className="mb-3 flex flex-wrap items-center gap-3">
					<label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" disabled={batchExecuting} checked={selectedIds.length === selectable.length} ref={node => { if (node) node.indeterminate = selectedIds.length > 0 && selectedIds.length < selectable.length; }} onChange={event => setSelectedMailboxes(event.target.checked ? new Set(selectable.map(account => account.id)) : new Set())} />{t("Select all mailboxes", "全选邮箱")}</label>
					{selectedIds.length > 0 && <Button size="sm" variant="primary" disabled={batchExecuting} onClick={() => { batchPanelRef.current?.focus({ preventScroll: true }); batchPanelRef.current?.scrollIntoView({ block: "start" }); }}>{t(`View mail in ${selectedIds.length} mailboxes`, `查看 ${selectedIds.length} 个邮箱的邮件`)}</Button>}
					{selectedIds.length > 0 && <Button title={t("Remove checkmarks without changing any messages or records.", "取消勾选，不修改邮件或资料。")} size="sm" variant="ghost" disabled={batchExecuting} onClick={() => setSelectedMailboxes(new Set())}>{t("Clear selection", "取消选择")}</Button>}
				</div>}
				{isLoading ? (
					<div className="flex justify-center py-20">
						<Loader size="lg" />
					</div>
				) : accounts.length > 0 ? (
					<ul className={layout === "cards"
						? "mailbox-cards-grid grid list-none gap-2 p-0"
						: "grid max-w-4xl list-none grid-cols-1 gap-1 p-0"}>
						{rankedAccounts.map((account) => {
							const hasUnread = (account.unread ?? 0) > 0;
							return (
								<li key={account.id} data-mailbox-card={layout === "cards" ? "true" : undefined} className="relative min-w-0">
									<label className="absolute left-0 top-0 z-10 flex h-full min-h-11 w-10 items-center justify-center"><input type="checkbox" className="h-4 w-4 accent-blue-600 focus-visible:outline-2 focus-visible:outline-offset-4" aria-label={t(`Select mailbox ${account.email}`, `选择邮箱 ${account.email}`)} disabled={batchExecuting || !existingIds.has(account.id)} checked={selectedMailboxes.has(account.id)} onChange={event => setSelectedMailboxes(previous => { const next = new Set(previous); if (event.target.checked) next.add(account.id); else next.delete(account.id); return next; })} /></label>
									<RouterLink
										to={`/mailbox/${encodeURIComponent(account.id)}`}
										title={account.email}
                                        aria-label={`${mailboxIdentity === 'address' ? account.email : account.name}${mailboxIdentity !== 'address' && account.name !== account.email ? `, ${account.email}` : ''}, ${typeof account.unread === 'number' ? t(`${account.unread} unread`,`${account.unread} 封未读`) : t('Unread unavailable','未读数不可用')}${(account.pending??0)>0 ? t(`, ${account.pending} need reply`,`, ${account.pending} 待回复`) : ''}`}
										className={`flex h-full min-h-11 flex-col justify-center rounded-lg border pl-10 pr-3 no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kumo-brand hover:bg-kumo-tint ${
											hasUnread ? "border-kumo-brand border-l-4 bg-kumo-tint" : "border-kumo-line bg-kumo-base"
										} py-2`}
									>
                                        <div className={`min-w-0 ${isConfigured ? "" : "pr-8"}`}>
                                            <div className="min-w-0 break-words text-sm font-semibold leading-5 text-kumo-default [overflow-wrap:anywhere]">{mailboxIdentity === "address" || account.name===account.email ? <AddressText address={account.email}/> : account.name}</div>
                                            {mailboxIdentity === "both" && account.name !== account.email && <div className="mt-0.5 break-words text-sm leading-5 text-kumo-subtle [overflow-wrap:anywhere]"><AddressText address={account.email}/></div>}
                                        </div>
                                        {(hasUnread || (account.pending ?? 0) > 0 || typeof account.unread !== 'number' || account.nameUnavailable) ? <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-4 text-kumo-subtle">
                                            {account.nameUnavailable && <span>{t("Name unavailable", "名称读取失败")}</span>}
                                            {hasUnread && <Badge variant="primary">{t(`${account.unread} unread`, `${account.unread} 封未读`)}</Badge>}
                                            {typeof account.unread !== 'number' && <span>{account.countFailed ? t("Unread unavailable", "未读数不可用") : t("Checking unread", "正在读取未读数")}</span>}
                                            {(account.pending ?? 0) > 0 && <span className="rounded-full bg-kumo-warning/35 px-2 py-0.5 font-medium tabular-nums text-kumo-default">{t(`${account.pending} need reply`, `${account.pending} 待回复`)}</span>}
                                        </div> : <span className="sr-only">{t('0 unread','0 封未读')}</span>}

									</RouterLink>
									{!isConfigured && (
										<div className="absolute right-2 top-2">
											<Button
												variant="ghost"
												size="sm"
												shape="square"
												icon={<TrashIcon size={16} />}
												aria-label={t(`Delete mailbox ${account.email}`, `删除邮箱 ${account.email}`)}
												onClick={() => {
													setMailboxToDelete({ id: account.id, email: account.email });
													setIsDeleteOpen(true);
												}}
											/>
										</div>
									)}
								</li>
							);
						})}
					</ul>
				) : (
					<div className="rounded-xl border border-kumo-line bg-kumo-base py-16 px-6">
						<div className="flex flex-col items-center text-center">
							<div className="mb-4">
								<EnvelopeIcon
									size={48}
									weight="thin"
									className="text-kumo-subtle"
								/>
							</div>
							<h3 className="text-base font-semibold text-kumo-default mb-1.5">{t("No mailboxes yet", "暂无邮箱")}</h3>
							<p className="text-sm text-kumo-subtle max-w-sm mb-5">
								{isConfigured
									? t("Your email routing is configured but no mailboxes have been created yet. They will appear here automatically.", "邮件路由已配置。创建好的邮箱会自动显示在这里。")
									: t("Create a mailbox to start sending and receiving emails with your domain.", "创建邮箱后即可使用你的域名收发邮件。")}
							</p>
							{!isConfigured && (
								<Button title={t("Create a mailbox on an already configured domain; does not buy a domain or change DNS.", "在已配置域名创建邮箱，不购买域名或修改 DNS。")}
									variant="primary"
									icon={<PlusIcon size={16} />}
									onClick={() => setIsCreateOpen(true)}
								>{t("Create Mailbox", "创建邮箱")}</Button>
							)}
						</div>
					</div>
				)}
				<div ref={batchPanelRef} tabIndex={-1} className="mt-4 scroll-mt-4 focus-visible:outline-2 focus-visible:outline-kumo-brand">{selectedIds.length > 0 && <MailboxBatchReview mailboxes={selectedIds} onBusyChange={setBatchExecuting} />}</div>
			</div>

			{/* Create Dialog */}
			<Dialog.Root open={isCreateOpen} onOpenChange={setIsCreateOpen}>
				<Dialog size="sm" className="p-6">
					<Dialog.Title className="text-base font-semibold mb-5">{t("Create New Mailbox", "新建邮箱")}</Dialog.Title>
					<form onSubmit={handleCreate} className="space-y-4">
						{createError && (
							<Text variant="error" size="sm">
								{createError}
							</Text>
						)}
						<div>
							<span className="text-sm font-medium text-kumo-default mb-1.5 block">{t("Email Address", "邮箱地址")}</span>
							<div className="flex items-center gap-2">
								<div className="flex-1">
									<Input
										aria-label={t("Address prefix", "邮箱地址前缀")}
										placeholder="info"
										size="sm"
										value={newPrefix}
										onChange={(e) => setNewPrefix(e.target.value)}
										required
									/>
								</div>
								<span className="text-sm text-kumo-subtle">@</span>
								{domains.length > 1 ? (
									<div className="flex-1">
							<SelectHelp text={t('Choose an already configured domain. Creating a mailbox does not purchase a domain or configure its DNS.','选择已有配置的域名；创建邮箱不会购买域名或配置 DNS。')}> <Select
								aria-label={t("Domain", "域名")}
								value={selectedDomain}
								onValueChange={(value) => {
									if (value) setSelectedDomain(value);
								}}
							>
											{domains.map((d) => (
												<Select.Option key={d} value={d}>
													{d}
												</Select.Option>
											))}
										</Select> </SelectHelp>
									</div>
								) : (
									<span className="text-sm text-kumo-subtle">
										{selectedDomain || "no domain"}
									</span>
								)}
							</div>
						</div>
						<Input
							label={t("Display Name (optional)", "显示名称（选填）")}
							placeholder={t("Info", "咨询")}
							size="sm"
							value={newName}
							onChange={(e) => setNewName(e.target.value)}
						/>
						<div className="flex justify-end gap-2 pt-2">
							<Dialog.Close
								render={(props) => (
									<Button title={t("Close this dialog or edit without confirming a new action.", "关闭当前弹窗或编辑，不确认新的操作。")} {...props} variant="secondary" size="sm">{t("Cancel", "取消")}</Button>
								)}
							/>
							<Button title={t("Create the item described in the current form.", "创建当前表单所描述的项目。")}
								type="submit"
								variant="primary"
								size="sm"
								loading={isCreating}
								disabled={!selectedDomain}
							>{t("Create", "创建")}</Button>
						</div>
					</form>
				</Dialog>
			</Dialog.Root>

			{/* Delete Dialog */}
			<Dialog.Root
				open={isDeleteOpen}
				onOpenChange={(open) => {
					setIsDeleteOpen(open);
					if (!open) setMailboxToDelete(null);
				}}
			>
				<Dialog size="sm" className="p-6">
					<Dialog.Title className="text-base font-semibold mb-2">{t("Delete Mailbox", "删除邮箱")}</Dialog.Title>
					<Dialog.Description className="text-kumo-subtle text-sm mb-5">{t("Are you sure you want to delete", "确定要删除")}{" "}
						<strong className="text-kumo-default">
							{mailboxToDelete?.email}
						</strong>
						? This action cannot be undone.
					</Dialog.Description>
					<div className="flex justify-end gap-2">
						<Dialog.Close
							render={(props) => (
								<Button title={t("Close this dialog or edit without confirming a new action.", "关闭当前弹窗或编辑，不确认新的操作。")} {...props} variant="secondary" size="sm">{t("Cancel", "取消")}</Button>
							)}
						/>
						<Button title={t("Review what will be removed before confirming.", "确认前查看将要删除的内容。")}
							variant="destructive"
							size="sm"
							loading={isDeleting}
							onClick={handleDelete}
						>{t("Delete", "删除")}</Button>
					</div>
				</Dialog>
			</Dialog.Root>
		</div>
	);
}
