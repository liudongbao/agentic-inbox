import { correspondenceAddresses } from "../../shared/mail-identity";
import { useMailBatch } from "~/components/MailBatch";
// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
import MailPagination from "~/components/MailPagination";
import MailWorkspaceHeading from "~/components/MailWorkspaceHeading";
import { Button, Loader } from "@cloudflare/kumo";
import { useEffect, useState } from "react";
import { useParams } from "react-router";
import MailboxSplitView from "~/components/MailboxSplitView";
import { useUIStore } from "~/hooks/useUIStore";
import { useInboxLocale } from "~/lib/inbox-locale";
import { formatListDate } from "~/lib/utils";
import { useSupportQueue } from "~/queries/support-workflow";
import type { SupportState } from "../../shared/support-workflow";

export default function SupportQueueRoute() {
	const { mailboxId } = useParams<{ mailboxId: string }>();
	const { t } = useInboxLocale();
	const [state, setState] = useState<SupportState>("pending");
	const [page, setPage] = useState(1);
	const { selectedEmailId, selectEmail, isComposing, closePanel } = useUIStore();
	const { data, isPending, isError } = useSupportQueue(mailboxId, state, page);
	useEffect(() => { closePanel(); }, [mailboxId, closePanel]);
	const batch = useMailBatch((data?.emails ?? []).map(email => ({ ...email, mailboxId: mailboxId! })), `${mailboxId}/${state}/${page}`, { currentSupportState: state });
	const entries: [SupportState, string][] = [
		["pending", t("Needs reply", "待回复")],
		["waiting", t("Waiting for customer", "等对方")],
		["done", t("Resolved", "已处理")],
	];

	return (
		<MailboxSplitView selectedEmailId={selectedEmailId} isComposing={isComposing}>
			<MailWorkspaceHeading title={t("Customer follow-up", "客服跟进")}>
				<div role="group" aria-label={t("Follow-up status", "跟进状态")} className="flex flex-wrap gap-1">
					{entries.map(([value, label]) => <Button key={value} size="sm" className="min-h-11" variant={state === value ? "secondary" : "ghost"}
						title={t(`Show conversations marked ${label.toLowerCase()}.`, `查看状态为「${label}」的会话。`)}
						aria-pressed={state === value} onClick={() => { setState(value); setPage(1); closePanel(); }}>
						{label}
					</Button>)}
				</div>
			</MailWorkspaceHeading>
			{batch.toolbar}
			<div className="flex-1 overflow-y-auto">
				{isPending ? <div className="p-4"><Loader size="sm" /></div>
					: isError ? <p role="alert" className="p-4">{t("Could not load this queue.", "无法加载跟进列表。")}</p>
					: !data.emails.length ? <p className="p-4 text-kumo-subtle">{t("No conversations in this queue.", "当前没有此状态的会话。")}</p>
					: data.emails.map((email) => <div key={email.id} className="flex items-center border-b border-kumo-line">{batch.checkbox({ ...email, mailboxId: mailboxId! })}<button type="button" onClick={() => selectEmail(email.id)}
						className="grid w-full min-w-0 gap-1 px-4 py-2 text-left hover:bg-kumo-tint">
						<span className="flex min-w-0 justify-between gap-2 text-sm">
							<span className="min-w-0 break-all">{correspondenceAddresses(email, mailboxId) || t("No recipients", "尚未填写收件人")}</span>
							<time className="shrink-0 text-kumo-subtle" dateTime={email.date}>{formatListDate(email.date)}</time>
						</span>
						<strong className="line-clamp-2 break-words text-sm">{email.subject || t("(No subject)", "（无主题）")}</strong>
					</button></div>)}
			</div>
			{(data?.totalCount ?? 0) > 25 && <div className="border-t border-kumo-line p-2"><MailPagination page={page} setPage={setPage} perPage={25} totalCount={data!.totalCount} /></div>}
		</MailboxSplitView>
	);
}
