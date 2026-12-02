import SelectHelp from "~/components/SelectHelp";
import { correspondenceAddresses } from "../../shared/mail-identity";
// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
import { Button } from "@cloudflare/kumo";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { useInboxLocale } from "~/lib/inbox-locale";
import { collectBatch, runBatchItems } from "~/lib/mail-bulk-core";
import { searchMailbox } from "~/queries/search";
import api from "~/services/api";
import { useMailBatch, type BatchMessage } from "./MailBatch";

export default function MailboxBatchReview({ mailboxes, onBusyChange }: { mailboxes: string[]; onBusyChange: (busy: boolean) => void }) {
	const { t, locale, folderLabel } = useInboxLocale();
	const mailboxKey = JSON.stringify(mailboxes);
	const addresses = useMemo(() => JSON.parse(mailboxKey) as string[], [mailboxKey]);
	const [source, setSource] = useState("inbox");
	const [rows, setRows] = useState<BatchMessage[]>([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState("");
	const [loaded, setLoaded] = useState(false);
	const [loadedScope, setLoadedScope] = useState("");
	const generation = useRef(0);
	const controller = useRef<AbortController | null>(null);
	const scope = JSON.stringify([addresses, source]);
	const visibleRows = loadedScope === scope ? rows : [];
	const load = useCallback(async () => {
		controller.current?.abort();
		const request = new AbortController(); controller.current = request;
		const text = (en: string, zh: string) => locale === "zh-CN" ? zh : en;
		const current = ++generation.current;
		setLoading(true); setError(""); setLoaded(false); setRows([]);
		const groups = new Map<string, BatchMessage[]>();
		try {
			const result = await runBatchItems(addresses, async mailboxId => {
				request.signal.throwIfAborted();
				const emails = await collectBatch(async page => {
					if (["pending", "waiting", "done"].includes(source)) return api.getSupportQueue(mailboxId, source as "pending" | "waiting" | "done", page, request.signal);
					const found = await searchMailbox(mailboxId, source === "all" ? "" : source === "unread" ? "in:inbox is:unread" : "in:inbox", page, 25, request.signal);
					return { emails: found.results, totalCount: found.totalCount };
				}, 200, request.signal);
				groups.set(mailboxId, emails.map(email => ({ ...email, mailboxId })));
			});
			if (current !== generation.current || request.signal.aborted) return;
			if (result.failed.length) throw new Error(text("Some mailboxes could not be fully loaded (or exceed 200 messages). Narrow the selection and reload: ", "部分邮箱无法完整加载，或超过每批 200 封。请缩小范围后重新加载：") + result.failed.map(({ item }) => item).join(", "));
			const combined = addresses.flatMap(id => groups.get(id) ?? []);
			if (combined.length > 200) throw new Error(text("More than 200 messages. Select fewer mailboxes or a narrower scope.", "超过每批 200 封，请减少邮箱或缩小邮件范围。"));
			setRows(combined); setLoadedScope(JSON.stringify([addresses, source])); setLoaded(true);
		} catch (cause) {
			if (current === generation.current && !request.signal.aborted) setError(cause instanceof Error ? cause.message : text("Could not load the preview.", "无法加载预览。"));
		} finally { if (current === generation.current) setLoading(false); }
	}, [addresses, source, locale]);
	useEffect(() => {
		setRows([]); setLoaded(false); setError(""); setLoading(true);
		const timer = setTimeout(() => { void load(); }, 250);
		return () => { clearTimeout(timer); generation.current++; controller.current?.abort(); };
	}, [load]);
	const batch = useMailBatch(visibleRows, scope, { onBusyChange, onCompleted: () => { void load(); } });
	return <section className="mb-4 rounded-xl border border-kumo-brand bg-kumo-base p-3" aria-label={t("Cross-mailbox batch", "跨邮箱批量处理")}>
		<div className="flex flex-wrap items-center gap-3">
			<strong className="text-sm">{t(`${mailboxes.length} mailboxes selected`, `已选 ${mailboxes.length} 个邮箱`)}</strong>
			<SelectHelp text={t('All mail includes Sent, Drafts, Archive, Trash, Spam and custom folders. Inbox scope excludes them. Each complete batch is limited to 200 messages.','全部邮件包含已发送、草稿、归档、回收站、垃圾邮件及自建文件夹；收件箱范围不含这些文件夹。每批最多 200 封，加载不完整时不能执行。')}> <label className="flex flex-wrap items-center gap-2 text-sm">{t("Message scope", "邮件范围")}
				<select className="min-h-11 max-w-full rounded-md border border-kumo-line bg-kumo-base px-2" value={source} disabled={batch.busy} onChange={event => { generation.current++; controller.current?.abort(); setSource(event.target.value); setRows([]); setLoaded(false); setError(""); }}>
					<option value="all">{t("All mail", "全部邮件")}</option>
					<option value="inbox">{t("Inbox messages", "收件箱邮件")}</option><option value="unread">{t("Unread inbox messages", "收件箱未读邮件")}</option>
					<option value="pending">{t("Needs reply", "待回复会话中的当前邮件")}</option><option value="waiting">{t("Waiting for customer", "等对方会话中的当前邮件")}</option><option value="done">{t("Resolved", "已处理会话中的当前邮件")}</option>
				</select>
			</label> </SelectHelp>
			<Button title={t("Read the latest data without changing messages.", "重新读取最新数据，不修改邮件。")} variant="secondary" loading={loading} disabled={loading || batch.busy} onClick={() => void load()}>{t("Refresh", "刷新")}</Button>
		</div>
		<p className="my-2 text-sm text-kumo-subtle">{t("Messages load automatically. Select messages and an action below. Maximum 200 per batch; sent mail and drafts are excluded from inbox scope.", "邮件自动加载，勾选后选择操作即可。每批最多 200 封，收件箱范围不含已发送和草稿。")}</p>
		{loading && <p role="status" className="text-sm">{t("Loading messages…", "正在加载邮件…")}</p>}
		{source === "all" && <p className="mb-2 text-sm text-kumo-subtle">{t("Includes Sent, Drafts, Archive, Trash, Spam and custom folders. Some follow-up/reminder actions do not apply to every folder.", "包含已发送、草稿、归档、回收站、垃圾邮件和自建文件夹；跟进及提醒等操作仅对适用邮件生效。")}</p>}
		{error && <p role="alert" className="break-words text-sm text-kumo-danger">{error}</p>}
		{loaded && loadedScope === scope && !visibleRows.length && <p role="status" className="text-sm">{t("No messages in this scope.", "所选范围没有邮件。")}</p>}
		{batch.toolbar}
		<ul className="max-h-80 overflow-y-auto divide-y divide-kumo-line">{visibleRows.map(row => <li key={JSON.stringify([row.mailboxId, row.id])} className="flex items-center">
			{batch.checkbox(row)}<Link className="min-w-0 flex-1 break-words py-2 text-sm hover:underline" to={`/mailbox/${encodeURIComponent(row.mailboxId)}/search?${new URLSearchParams({ q: `subject:"${row.subject.replaceAll('"', '')}"`, open: row.id })}`}><span className="block break-all text-kumo-subtle">{row.mailboxId}{source === "all" && row.folder_id && <span className="ml-2 inline-block rounded border border-kumo-line px-1.5 py-0.5 text-xs text-kumo-default">{folderLabel(row.folder_id, row.folder_name ?? row.folder_id)}</span>}</span><span className="block break-all">{t("Correspondent: ", "联系人：")}{correspondenceAddresses({ ...row, sender: row.sender ?? "", recipient: row.recipient ?? "" }, row.mailboxId) || t("No recipients", "尚未填写收件人")}</span>{row.subject || t("(No subject)", "（无主题）")}</Link>
		</li>)}</ul>
	</section>;
}
