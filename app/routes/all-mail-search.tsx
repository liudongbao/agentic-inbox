import SignOutButton from "~/components/SignOutButton";
import MailWorkspaceHeading from "~/components/MailWorkspaceHeading";
import LanguageSwitch from "~/components/LanguageSwitch";
import { correspondenceAddresses } from "../../shared/mail-identity";
import { useMailBatch } from "~/components/MailBatch";
// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
import { Button, Input, Loader } from "@cloudflare/kumo";
import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useEffect } from "react";
import { Link, useSearchParams } from "react-router";
import { useInboxLocale } from "~/lib/inbox-locale";
import { parseSearchQuery } from "~/lib/search-parser";
import { formatListDate } from "~/lib/utils";
import { useUIStore } from "~/hooks/useUIStore";
import api from "~/services/api";
import { queryKeys } from "~/queries/keys";
import { useMailboxes } from "~/queries/mailboxes";
import { searchMailbox } from "~/queries/search";

const PREVIEW_SIZE = 5;
const PAGE_CONCURRENCY = 4;

export default function AllMailSearch() {
	const { t } = useInboxLocale();
	const [params, setParams] = useSearchParams();
	const query = params.get("q") ?? "";
	const fromMailbox = params.get("fromMailbox") ?? "";
	const { data: mailboxes = [], isPending: loadingMailboxes, isError: mailboxError } = useMailboxes();
	const closePanel = useUIStore((state) => state.closePanel);
	useEffect(() => { closePanel(); }, [closePanel]);
	const { data: config, isFetching: loadingConfig, isError: configError } = useQuery({
		queryKey: queryKeys.config,
		queryFn: () => api.getConfig(),
		staleTime: Infinity,
		refetchOnMount: "always",
	});
	const allowed = new Set(config?.emailAddresses.map((address) => address.toLowerCase()));
	const ids = config && !loadingConfig && !configError ? mailboxes.map((mailbox) => mailbox.id).filter((id) => !allowed.size || allowed.has(id.toLowerCase())).sort() : [];
	const activeMailbox = ids.includes(fromMailbox) ? fromMailbox : "";
	const { data: matches = [], isFetching, refetch } = useQuery({
		queryKey: ["all-mail-search", ids, query],
		enabled: Boolean(query && ids.length),
		staleTime: 0,
		queryFn: async ({ signal }) => {
			const groups: { mailboxId: string; result: Awaited<ReturnType<typeof searchMailbox>> | null }[] = [];
			for (let start = 0; start < ids.length; start += PAGE_CONCURRENCY) {
				signal.throwIfAborted();
				groups.push(...await Promise.all(ids.slice(start, start + PAGE_CONCURRENCY).map(async (mailboxId) => {
					const result = await searchMailbox(mailboxId, query, 1, PREVIEW_SIZE, signal).catch(() => null);
					return { mailboxId, result };
				})));
			}
			signal.throwIfAborted();
			return groups;
		},
	});
	const batch = useMailBatch(matches.flatMap(group => (group.result?.results ?? []).map(email => ({ ...email, mailboxId: group.mailboxId }))), JSON.stringify([ids, query]));
	const failures = matches.filter((group) => group.result === null);
	const found = matches.filter((group) => group.result?.totalCount);
	const filters = parseSearchQuery(query);

	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const fields = new FormData(event.currentTarget);
		const sender = String(fields.get("sender") ?? "").trim();
		const after = fields.get("after");
		const before = fields.get("before");
		const next = [
			String(fields.get("keywords") ?? "").trim(),
			sender && `from:"${sender}"`,
			after && `after:${after}`,
			before && `before:${before}`,
			fields.has("attachment") && "has:attachment",
		].filter(Boolean).join(" ");
		if (next && next === query && ids.length) void refetch();
		else setParams({ ...(activeMailbox && { fromMailbox: activeMailbox }), ...(next && { q: next }) });
	}

	return (
		<main className="mx-auto max-w-5xl space-y-5 px-4 py-6 md:px-6 md:py-8">
			<MailWorkspaceHeading title={t("Search all mailboxes", "搜索所有邮箱")} actions={<><LanguageSwitch /><SignOutButton /></>}>
				<Link className="inline-flex min-h-11 items-center text-sm text-kumo-link underline" to={activeMailbox ? `/mailbox/${encodeURIComponent(activeMailbox)}/emails/inbox` : "/"}>
					{activeMailbox ? t("Back to current mailbox", "返回当前邮箱") : t("Back to mailboxes", "返回邮箱首页")}
				</Link>
			</MailWorkspaceHeading>
			<form key={query} onSubmit={submit} className="space-y-4 rounded-lg border border-kumo-line bg-kumo-base p-4">
				<Input name="keywords" label={t("Keywords", "关键词")} defaultValue={query.replace(/\b(?:from|after|before|has):(?:"[^"]*"|\S+)/gi, "").trim()} maxLength={200} />
				<div className="grid gap-3 md:grid-cols-3">
					<Input name="sender" label={t("Sender", "发件人")} defaultValue={filters.from} maxLength={200} pattern={'[^"]*'} />
					<Input name="after" type="date" label={t("From date (UTC)", "起始日期（UTC）")} defaultValue={filters.date_start?.slice(0, 10)} />
					<Input name="before" type="date" label={t("Before date (UTC, exclusive)", "截止日期（UTC，不含当天）")} defaultValue={filters.date_end ? new Date(new Date(filters.date_end).getTime() + 1).toISOString().slice(0, 10) : undefined} />
				</div>
				<div className="flex flex-wrap items-center gap-3">
					<label className="flex min-h-11 items-center gap-2 text-sm">
						<input name="attachment" type="checkbox" defaultChecked={filters.has_attachment} />
						{t("Has attachments", "有附件")}
					</label>
					<Button title={t("Search mail using the entered query and filters.", "按输入的条件和筛选项搜索邮件。")} className="min-h-11" type="submit" variant="primary">{t("Search", "搜索")}</Button>
					{activeMailbox && query && <Link title={t("Search only the current mailbox, retaining its sender context.", "仅搜索当前邮箱，保留所属站点上下文。")} className="text-sm text-kumo-link underline" to={`/mailbox/${encodeURIComponent(activeMailbox)}/search?${new URLSearchParams({ q: query })}`}>
						{t("Search current mailbox", "仅搜索当前邮箱")}
					</Link>}
				</div>
			</form>
			<div aria-live="polite">
				{(loadingMailboxes || loadingConfig || isFetching) && <div className="flex gap-2 text-sm"><Loader size="sm" />{t("Searching mailboxes…", "正在搜索邮箱…")}</div>}
				{(mailboxError || configError) && <p role="alert">{t("Could not load mailboxes.", "无法加载邮箱。")}</p>}
				{failures.length > 0 && <p role="alert" className="text-sm text-kumo-danger">{t("Some mailboxes could not be searched: ", "部分邮箱无法搜索：")}{failures.map((group) => group.mailboxId).join(", ")}</p>}
				{query && !isFetching && !loadingMailboxes && !loadingConfig && !mailboxError && !configError && !failures.length && !found.length && <p className="text-sm text-kumo-subtle">{t("No matching messages.", "没有找到匹配的邮件。")}</p>}
			</div>
			{batch.toolbar}
			{found.map(({ mailboxId, result }) => {
				if (!result) return null;
				const path = `/mailbox/${encodeURIComponent(mailboxId)}/search`;
				return (
					<section className="rounded-lg border border-kumo-line bg-kumo-base" key={mailboxId}>
						<div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
							<h2 className="break-all font-medium">{mailboxId}</h2>
							<Link className="text-sm text-kumo-link underline" to={`${path}?${new URLSearchParams({ q: query })}`}>
								{t(`View ${result.totalCount} results`, `查看 ${result.totalCount} 条结果`)}
							</Link>
						</div>
						<ul>
							{result.results.map((email) => <li key={email.id} className="flex items-center border-t border-kumo-line">
								{batch.checkbox({ ...email, mailboxId })}
								<Link className="grid min-w-0 flex-1 gap-1 px-4 py-2 hover:bg-kumo-tint md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]" to={`${path}?${new URLSearchParams({ q: query, open: email.id })}`}>
									<span className="truncate">{email.subject || t("(No subject)", "（无主题）")}</span>
									<span className="min-w-0 break-all text-sm text-kumo-subtle">{correspondenceAddresses(email, mailboxId) || t("No recipients", "尚未填写收件人")}</span>
									<time className="text-sm text-kumo-subtle" dateTime={email.date}>{formatListDate(email.date)}</time>
								</Link>
							</li>)}
						</ul>
					</section>
				);
			})}
		</main>
	);
}
