import { correspondenceAddresses } from "../../shared/mail-identity";
import { useMailBatch } from "~/components/MailBatch";
// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import MailPagination from "~/components/MailPagination";
import { Badge, Button, Loader, Tooltip } from "@cloudflare/kumo";
import { ArrowLeftIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { useMailDisplay } from "~/lib/mail-display";
import { useInboxLocale } from "~/lib/inbox-locale";
import MailboxSplitView from "~/components/MailboxSplitView";
import { formatListDate, getSnippetText } from "~/lib/utils";
import { useEmail, useUpdateEmail } from "~/queries/emails";
import { useSearchEmails, SEARCH_PAGE_SIZE } from "~/queries/search";
import { useUIStore } from "~/hooks/useUIStore";
import type { Email } from "~/types";

function highlightTerms(text: string, query: string): React.ReactNode {
	if (!query || !text) return text;
	const freeText = query.replace(/\b(?:from|to|subject|in|is|has|before|after):"[^"]*"/gi, "").replace(/\b(?:from|to|subject|in|is|has|before|after):\S+/gi, "").trim();
	if (!freeText) return text;
	try {
		const escaped = freeText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		const regex = new RegExp(`(${escaped})`, "gi");
		const parts = text.split(regex);
		if (parts.length === 1) return text;
		// Use case-insensitive string comparison instead of regex.test() with g flag,
		// which has stateful lastIndex causing alternating true/false results.
		const lowerEscaped = escaped.toLowerCase();
		return parts.map((part, i) => part.toLowerCase() === lowerEscaped ? <mark key={i} className="bg-kumo-warning-muted text-kumo-default rounded-sm px-0.5">{part}</mark> : part);
	} catch { return text; }
}

export default function SearchResultsRoute() {
	const { mailboxId } = useParams<{ mailboxId: string }>();
	const [searchParams] = useSearchParams();
	const navigate = useNavigate();
	const { selectedEmailId, isComposing, isComposeModalOpen, selectEmail, closePanel } = useUIStore();
	const updateEmail = useUpdateEmail();
	const urlQuery = searchParams.get("q") || "";
	const openEmailId = searchParams.get("open");
	const { t, folderLabel } = useInboxLocale();
	const { data: requestedEmail, isError: openFailed } = useEmail(mailboxId, openEmailId ?? undefined);
	const [page, setPage] = useState(1);
	const searchKey = useMemo(
		() => `${mailboxId ?? ""}::${urlQuery}`,
		[mailboxId, urlQuery],
	);
	const prevSearchKeyRef = useRef(searchKey);
	const searchChanged = prevSearchKeyRef.current !== searchKey;
	const currentPage = searchChanged ? 1 : page;

	useEffect(() => {
		if (!searchChanged) {
			return;
		}

		prevSearchKeyRef.current = searchKey;
		setPage(1);
		closePanel();
	}, [closePanel, searchChanged, searchKey]);

	const { data: searchData, isLoading } = useSearchEmails(
		mailboxId,
		urlQuery,
		currentPage,
	);
	const openKey = openEmailId ? `${searchKey}:${openEmailId}` : null;
	const consumedOpen = useRef<string | null>(null);
	useEffect(() => {
		if (!openKey || consumedOpen.current === openKey) return;
		if (isComposing || isComposeModalOpen || selectedEmailId) {
			consumedOpen.current = openKey;
			return;
		}
		if (requestedEmail && requestedEmail.id === openEmailId) {
			consumedOpen.current = openKey;
			selectEmail(requestedEmail.id);
		}
	}, [openKey, openEmailId, requestedEmail, isComposing, isComposeModalOpen, selectedEmailId, selectEmail]);
	const results = searchData?.results ?? [];
	const totalCount = searchData?.totalCount ?? 0;
	const batch = useMailBatch(results.map(email => ({ ...email, mailboxId: mailboxId! })), `${searchKey}/${currentPage}`);
	const { density, readingPane } = useMailDisplay();
	const isPanelOpen = readingPane === "right" && (selectedEmailId !== null || isComposing);

	const handleRowClick = (email: Email) => { selectEmail(email.id); if (!email.read && mailboxId) updateEmail.mutate({ mailboxId, id: email.id, data: { read: true } }); };

	return (
		<MailboxSplitView
			selectedEmailId={selectedEmailId}
			isComposing={isComposing}
		>
			<>
				<div className="flex items-center gap-2 px-4 py-3.5 border-b border-kumo-line shrink-0 md:px-5">
					<Tooltip content={t("Back to inbox", "返回收件箱")} side="bottom" asChild><Button title={t("Return to the named view without sending or deleting mail.", "返回所示页面，不发送或删除邮件。")} variant="ghost" shape="square" size="sm" icon={<ArrowLeftIcon size={18} />} onClick={() => navigate(`/mailbox/${mailboxId}/emails/inbox`)} aria-label={t("Back to inbox", "返回收件箱")} /></Tooltip>
					<div className="min-w-0 flex-1"><h1 className="text-lg font-semibold text-kumo-default truncate">{t("Search Results", "搜索结果")}</h1>{!isLoading && <span className="text-sm text-kumo-subtle">{t(`${totalCount} result${totalCount === 1 ? "" : "s"}${urlQuery ? ` for “${urlQuery}”` : ""}`, `${urlQuery ? `“${urlQuery}” · ` : ""}${totalCount} 条结果`)}</span>}</div>
				</div>
				{(openFailed || (requestedEmail && requestedEmail.id !== openEmailId)) && <p role="alert" className="px-4 py-2 text-sm text-kumo-danger">{t("The selected message could not be opened.", "无法打开选中的邮件。")}</p>}
				{batch.toolbar}
				<div className="flex-1 overflow-y-auto">
					{isLoading ? <div className="flex justify-center py-16"><Loader size="lg" /></div> : results.length === 0 ? (
						<div className="flex flex-col items-center justify-center py-24 px-6 text-center">
							<div className="mb-4"><MagnifyingGlassIcon size={48} weight="thin" className="text-kumo-subtle" /></div>
							<h3 className="text-base font-semibold text-kumo-default mb-1.5">{t("No results found", "没有搜索结果")}</h3>
							<p className="text-sm text-kumo-subtle max-w-xs">{urlQuery ? t(`Nothing matched “${urlQuery}”. Try different keywords or check your spelling.`, `没有找到与“${urlQuery}”匹配的邮件。请换个关键词或检查拼写。`) : t("Enter a search term to find emails by subject, sender, or content.", "输入关键词搜索邮件主题、发件人或正文。")}</p>
							{urlQuery && <p className="text-xs text-kumo-subtle mt-3 max-w-sm">{t("Try operators such as", "也可以使用搜索条件")} <code className="bg-kumo-tint px-1 rounded">from:name</code>, <code className="bg-kumo-tint px-1 rounded">is:unread</code>, <code className="bg-kumo-tint px-1 rounded">has:attachment</code>, <code className="bg-kumo-tint px-1 rounded">before:2025-01-01</code></p>}
						</div>
					) : (
						<div>{results.map((email) => {
							const isSelected = selectedEmailId === email.id;
							const snippet = getSnippetText(email.snippet, 120);
							const folderName = (email as Email & { folder_name?: string }).folder_name;
							return (
								<div key={email.id} className="flex items-center border-b border-kumo-line">{batch.checkbox({ ...email, mailboxId: mailboxId! })}<div role="button" tabIndex={0} onClick={() => handleRowClick(email)} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); handleRowClick(email); } }} className={`group flex items-center gap-3 w-full text-left cursor-pointer transition-colors border-b border-kumo-line px-4 md:px-5 ${density === "compact" ? "py-1" : "py-2.5 md:py-3"} ${isPanelOpen ? "md:px-4" : ""} ${isSelected ? "bg-kumo-tint" : "hover:bg-kumo-tint"}`}>
									<div className="w-2.5 shrink-0 flex justify-center">{!email.read && <div className="h-2 w-2 rounded-full bg-kumo-brand" />}</div>
									<div className="min-w-0 flex-1">
										<div className="flex items-center gap-2"><span className={`min-w-0 break-all whitespace-normal text-sm ${!email.read ? "font-semibold text-kumo-default" : "text-kumo-strong"}`}>{highlightTerms(correspondenceAddresses(email, mailboxId) || t("No recipients", "尚未填写收件人"), urlQuery)}</span>{folderName && <Badge variant="outline">{folderLabel(email.folder_id ?? "", folderName)}</Badge>}<span className="text-sm text-kumo-subtle shrink-0 ml-auto">{formatListDate(email.date)}</span></div>
										<div className={`truncate text-sm mt-0.5 ${!email.read ? "font-medium text-kumo-default" : "text-kumo-subtle"}`}>{highlightTerms(email.subject, urlQuery)}</div>
										{snippet && <div className="truncate text-xs text-kumo-subtle mt-0.5">{highlightTerms(snippet, urlQuery)}</div>}
									</div>
								</div></div>
							);
						})}</div>
					)}
				</div>
				{totalCount > SEARCH_PAGE_SIZE && <div className="flex justify-center py-3 border-t border-kumo-line shrink-0"><MailPagination page={currentPage} setPage={setPage} perPage={SEARCH_PAGE_SIZE} totalCount={totalCount} /></div>}
			</>
		</MailboxSplitView>
	);
}
