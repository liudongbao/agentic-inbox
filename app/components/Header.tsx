import SignOutButton from "~/components/SignOutButton";
import SelectHelp from "~/components/SelectHelp";
import LanguageSwitch from "~/components/LanguageSwitch";
import MailboxIdentityControl from "~/components/MailboxIdentityControl";
// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { Button, Dialog, Input, Tooltip, Select } from "@cloudflare/kumo";
import { GearSixIcon, GlobeIcon, ListIcon, SlidersHorizontalIcon, MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { type KeyboardEvent, useEffect, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { useInboxLocale } from "~/lib/inbox-locale";
import { useMailDisplay } from "~/lib/mail-display";
import { useUIStore } from "~/hooks/useUIStore";

export default function Header() {
	const { t } = useInboxLocale();
	const { density, readingPane, setDensity, setReadingPane } = useMailDisplay();
	const [showDisplay, setShowDisplay] = useState(false);
	const [searchQuery, setSearchQuery] = useState("");
	const [isSearchExpanded, setIsSearchExpanded] = useState(false);
	const { mailboxId } = useParams<{ mailboxId: string }>();
	const navigate = useNavigate();
	const location = useLocation();
	const [searchParams] = useSearchParams();
	const { toggleSidebar, isComposing, isComposeModalOpen } = useUIStore();

	// Sync search input with URL query param so it stays populated
	const urlQuery = searchParams.get("q") || "";
	useEffect(() => {
		if (location.pathname.includes("/search") && urlQuery) {
			setSearchQuery(urlQuery);
		}
	}, [urlQuery, location.pathname]);

	const performSearch = () => {
		if (mailboxId && searchQuery.trim()) {
			const q = searchQuery.trim();
			navigate(`/mailbox/${mailboxId}/search?q=${encodeURIComponent(q)}`);
			setIsSearchExpanded(false);
		}
	};

	const clearSearch = () => {
		setSearchQuery("");
		if (location.pathname.includes("/search") && mailboxId) {
			navigate(`/mailbox/${mailboxId}/emails/inbox`);
		}
	};

	const handleKeyDown = (e: KeyboardEvent) => {
		if (e.key === "Enter") {
			performSearch();
		}
		if (e.key === "Escape") {
			if (searchQuery) {
				clearSearch();
			} else {
				setIsSearchExpanded(false);
			}
		}
	};

	const isSettingsActive = location.pathname.includes("/settings");

	return (
		<header className="flex flex-wrap items-center gap-2 px-3 py-2.5 md:flex-nowrap bg-kumo-base border-b border-kumo-line sticky top-0 z-10 md:px-5 md:gap-4">
			{/* Hamburger menu - mobile only */}
			<Button title={t("Show or hide mailbox navigation without leaving this page.", "显示或隐藏邮箱导航，不离开当前页面。")}
				variant="ghost"
				shape="square"
				size="sm"
				icon={<ListIcon size={20} />}
				onClick={toggleSidebar}
				aria-label={t("Toggle sidebar", "切换侧栏")}
				className="md:hidden shrink-0"
			/>

			{/* Search - full on desktop, collapsible on mobile */}
			<div
				className={`flex-1 max-w-lg transition-all flex items-center gap-1 ${
					isSearchExpanded ? "order-last flex w-full max-w-none flex-none md:order-none md:w-auto md:max-w-lg md:flex-1" : "hidden md:flex"
				}`}
			>
				<div className="min-w-0 flex-1 relative flex items-center">
					<Input
						className="w-full"
						aria-label={t("Search emails", "搜索邮件")}
						placeholder={t("Search emails... (try from:name, is:unread, has:attachment)", "搜索邮件，例如 from:name、is:unread、has:attachment")}
						value={searchQuery}
						onChange={(e) => setSearchQuery(e.target.value)}
						onKeyDown={handleKeyDown}
					/>
					{searchQuery && (
						<button title={t("Clear the query and return from filtered search.", "清除搜索条件，退出当前筛选。")}
							type="button"
							onClick={clearSearch}
							className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-kumo-subtle hover:text-kumo-default hover:bg-kumo-tint transition-colors"
							aria-label={t("Clear search", "清除搜索")}
						>
							<XIcon size={14} />
						</button>
					)}
				</div>
				<Tooltip content={t("Search", "搜索")} side="bottom" asChild>
					<Button title={t("Search mail using the entered query and filters.", "按输入的条件和筛选项搜索邮件。")}
						variant="ghost"
						shape="square"
						icon={<MagnifyingGlassIcon size={20} />}
						onClick={performSearch}
						aria-label={t("Search", "搜索")}
					/>
				</Tooltip>
			</div>

			{/* Search toggle button - mobile only, hidden when search is expanded */}
			{!isSearchExpanded && (
				<Button title={t("Expand the search field so you can enter a query.", "展开搜索输入框，填写条件后再搜索。")}
					variant="ghost"
					shape="square"
					size="sm"
					icon={<MagnifyingGlassIcon size={20} />}
					onClick={() => setIsSearchExpanded(true)}
					aria-label={t("Search", "搜索")}
					className="md:hidden shrink-0"
				/>
			)}

			<div className="flex items-center gap-1 ml-auto shrink-0">
				<Dialog.Root open={showDisplay} onOpenChange={setShowDisplay}>
					<Dialog.Trigger render={(props) => <Button title={t("Choose mailbox identity, message spacing and reading pane position.", "选择邮箱身份显示、邮件间距和阅读窗位置。")}
						{...props}
						variant="ghost"
						shape="square"
						size="sm"
						icon={<SlidersHorizontalIcon size={19} />}
						aria-label={t("Display settings", "显示设置")}
					/>} />
					<Dialog size="sm" className="p-5">
						<Dialog.Title className="mb-4 font-semibold">{t("Display settings", "显示设置")}</Dialog.Title>
						<div className="space-y-4">
							<MailboxIdentityControl />
							<SelectHelp text={t('Compact reduces spacing in message lists; comfortable adds space. It does not change your emails or the home card layout.','紧凑减少邮件列表间距，舒适增加留白；不修改邮件或首页卡片布局。')}> <Select className="w-full" label={t('List density','列表密度')} aria-label={t('List density','列表密度')} value={density} onValueChange={value=>{if(value)setDensity(value);}} renderValue={value=>value==='compact'?t('Compact','紧凑'):t('Comfortable','舒适')}>
                                <Select.Option value="comfortable">{t('Comfortable','舒适')}</Select.Option><Select.Option value="compact">{t('Compact','紧凑')}</Select.Option>
                            </Select> </SelectHelp>
							<SelectHelp text={t('On wide screens, read beside or below the list, or open messages separately. Narrow screens use full-page reading to preserve space.','宽屏可在列表右侧、下方阅读，或关闭阅读窗单独打开邮件；窄屏采用整页阅读以保留空间。')}> <Select className="w-full" label={t('Reading pane','阅读窗')} aria-label={t('Reading pane','阅读窗')} value={readingPane} onValueChange={value=>{if(value)setReadingPane(value);}} renderValue={value=>value==='bottom'?t('Below','下方'):value==='off'?t('Off','关闭'):t('Right','右侧')}>
                                <Select.Option value="right">{t('Right','右侧')}</Select.Option><Select.Option value="bottom">{t('Below','下方')}</Select.Option><Select.Option value="off">{t('Off','关闭')}</Select.Option>
                            </Select> </SelectHelp>
						</div>
						<div className="mt-5 flex justify-end"><Button title={t("Close this dialog or edit without confirming a new action.", "关闭当前弹窗或编辑，不确认新的操作。")} variant="secondary" onClick={() => setShowDisplay(false)}>{t("Done", "完成")}</Button></div>
					</Dialog>
				</Dialog.Root>
				<LanguageSwitch /><SignOutButton disabled={isComposing || isComposeModalOpen} />
				<Button title={t("Open cross-mailbox search while preserving the current mailbox context.", "打开跨邮箱搜索，保留当前邮箱上下文。")} variant="ghost" shape="square" size="sm"
					icon={<GlobeIcon size={17} />}
					aria-label={t("Search all mailboxes", "搜索所有邮箱")}
					disabled={isComposing || isComposeModalOpen}
					onClick={() => navigate(`/search?${new URLSearchParams({ fromMailbox: mailboxId ?? "", q: searchQuery.trim() })}`)}
				/>
				<Tooltip content={t("Settings", "设置")} side="bottom" asChild>
					<Button title={t("Open settings for the current mailbox.", "打开当前邮箱的设置。")}
						variant={isSettingsActive ? "secondary" : "ghost"}
						shape="square"
						icon={<GearSixIcon size={20} />}
						onClick={() =>
							navigate(
								isSettingsActive
									? `/mailbox/${mailboxId}/emails/inbox`
									: `/mailbox/${mailboxId}/settings`,
							)
						}
						aria-label={t("Settings", "设置")}
					/>
				</Tooltip>
			</div>
		</header>
	);
}
