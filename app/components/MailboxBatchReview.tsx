// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
import { Button } from "@cloudflare/kumo";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useInboxLocale } from "~/lib/inbox-locale";
import { collectBatch, runBatchItems } from "~/lib/mail-bulk-core";
import { searchMailbox } from "~/queries/search";
import api from "~/services/api";
import { useMailBatch, type BatchMessage } from "./MailBatch";

export default function MailboxBatchReview({ mailboxes, onBusyChange }: { mailboxes: string[]; onBusyChange: (busy: boolean) => void }) {
	const { t } = useInboxLocale();
	const [source, setSource] = useState("inbox");
	const [rows, setRows] = useState<BatchMessage[]>([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState("");
	const [loaded, setLoaded] = useState(false);
	const generation = useRef(0);
	useEffect(() => () => { generation.current++; }, []);
	const batch = useMailBatch(rows, JSON.stringify([mailboxes, source]), { onBusyChange, onCompleted: () => { void load(); } });
	async function load() {
		const current = ++generation.current;
		setLoading(true); setError(""); setLoaded(false); setRows([]);
		const groups = new Map<string, BatchMessage[]>();
		try {
			const result = await runBatchItems(mailboxes, async mailboxId => {
				const emails = await collectBatch(async page => {
					if (["pending", "waiting", "done"].includes(source)) return api.getSupportQueue(mailboxId, source as "pending" | "waiting" | "done", page);
					const found = await searchMailbox(mailboxId, source === "unread" ? "in:inbox is:unread" : "in:inbox", page, 25);
					return { emails: found.results, totalCount: found.totalCount };
				});
				groups.set(mailboxId, emails.map(email => ({ ...email, mailboxId })));
			});
			if (current !== generation.current) return;
			if (result.failed.length) throw new Error(t("Some mailboxes could not be fully loaded (or exceed 200 messages). Narrow the selection and reload: ", "部分邮箱无法完整加载，或超过每批 200 封。请缩小范围后重新加载：") + result.failed.map(({ item }) => item).join(", "));
			const combined = mailboxes.flatMap(id => groups.get(id) ?? []);
			if (combined.length > 200) throw new Error(t("More than 200 messages. Select fewer mailboxes or a narrower scope.", "超过每批 200 封，请减少邮箱或缩小邮件范围。"));
			setRows(combined); setLoaded(true);
		} catch (cause) {
			if (current === generation.current) setError(cause instanceof Error ? cause.message : t("Could not load the preview.", "无法加载预览。"));
		} finally { if (current === generation.current) setLoading(false); }
	}
	return <section className="mb-4 rounded-xl border border-kumo-brand bg-kumo-base p-3" aria-label={t("Cross-mailbox batch", "跨邮箱批量处理")}>
		<div className="flex flex-wrap items-center gap-3">
			<strong className="text-sm">{t(`${mailboxes.length} mailboxes selected`, `已选 ${mailboxes.length} 个邮箱`)}</strong>
			<label className="flex flex-wrap items-center gap-2 text-sm">{t("Message scope", "邮件范围")}
				<select className="min-h-11 max-w-full rounded-md border border-kumo-line bg-kumo-base px-2" value={source} disabled={loading || batch.busy} onChange={event => { generation.current++; setSource(event.target.value); setRows([]); setLoaded(false); setError(""); }}>
					<option value="inbox">{t("Inbox messages", "收件箱邮件")}</option><option value="unread">{t("Unread inbox messages", "收件箱未读邮件")}</option>
					<option value="pending">{t("Needs reply", "待回复会话中的当前邮件")}</option><option value="waiting">{t("Waiting for customer", "等对方会话中的当前邮件")}</option><option value="done">{t("Resolved", "已处理会话中的当前邮件")}</option>
				</select>
			</label>
			<Button variant="secondary" loading={loading} disabled={loading || batch.busy} onClick={() => void load()}>{t("Load message preview", "加载邮件预览")}</Button>
		</div>
		<p className="my-2 text-sm text-kumo-subtle">{t("Choose messages below before processing. Maximum 200 per batch; sent mail and drafts are excluded from inbox scope. No mailboxes are deleted.", "加载后勾选需要处理的邮件，每批最多 200 封。收件箱范围不包含已发送或草稿；不会删除邮箱账号。")}</p>
		{error && <p role="alert" className="break-words text-sm text-kumo-danger">{error}</p>}
		{loaded && !rows.length && <p role="status" className="text-sm">{t("No messages in this scope.", "所选范围没有邮件。")}</p>}
		{batch.toolbar}
		<ul className="max-h-80 overflow-y-auto divide-y divide-kumo-line">{rows.map(row => <li key={JSON.stringify([row.mailboxId, row.id])} className="flex items-center">
			{batch.checkbox(row)}<Link className="min-w-0 flex-1 break-words py-2 text-sm hover:underline" to={`/mailbox/${encodeURIComponent(row.mailboxId)}/search?${new URLSearchParams({ q: `subject:"${row.subject.replaceAll('"', '')}"`, open: row.id })}`}><span className="block break-all text-kumo-subtle">{row.mailboxId}</span>{row.subject || t("(No subject)", "（无主题）")}</Link>
		</li>)}</ul>
	</section>;
}
