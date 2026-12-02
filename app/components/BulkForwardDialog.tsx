import { Button, Dialog } from "@cloudflare/kumo";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { MAX_BULK_FORWARD_MESSAGES } from "../../shared/bulk-forward";
import { Folders } from "../../shared/folders";
import { useInboxLocale } from "~/lib/inbox-locale";
import { batchKey } from "~/lib/mail-bulk-core";
import api, { ApiError } from "~/services/api";

type ForwardRow = { mailboxId: string; id: string; subject: string; folder_id?: string | null };
type Result = Awaited<ReturnType<typeof api.bulkForwardEmail>> & { row: ForwardRow };

export default function BulkForwardDialog({ rows, onClose }: { rows: ForwardRow[]; onClose: () => void }) {
	const { t } = useInboxLocale();
	const client = useQueryClient();
	const [recipient, setRecipient] = useState("");
	const [trash, setTrash] = useState(false);
	const [busy, setBusy] = useState(false);
	const [results, setResults] = useState<Result[]>();
	const inFlight = useRef(false);
	const messages = [...new Map(rows.filter(row => row.folder_id !== Folders.DRAFT).map(row => [batchKey(row), row])).values()];
	const skipped = rows.filter(row => row.folder_id === Folders.DRAFT).length;
	const to = recipient.trim();
	const valid = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(to) && to.length <= 254;

	async function submit(event: React.FormEvent) {
		event.preventDefault();
		if (inFlight.current || results || !valid || !messages.length || messages.length > MAX_BULK_FORWARD_MESSAGES) return;
		inFlight.current = true;
		setBusy(true);
		const outcomes: Result[] = [];
		for (const row of messages) {
			try {
				const result = await api.bulkForwardEmail(row.mailboxId, row.id, to, trash);
				outcomes.push({ ...result, row });
			} catch (error) {
				const stopped = error instanceof ApiError && error.status >= 400 && error.status < 500;
				outcomes.push({ row, status: stopped ? "rejected" : "unknown" });
			}
		}
		setResults(outcomes);
		setBusy(false);
		inFlight.current = false;
		void Promise.all(["emails", "folders", "mailboxes", "search", "all-mail-search", "support-state", "support-queue", "mail-organization"].map(prefix =>
			client.invalidateQueries({ queryKey: [prefix] })));
	}

	function resultLabel(result: Result) {
		if (result.status === "rejected") return t("Rejected or blocked before sending", "已拒发或提交前被拦截");
		if (result.status === "unknown") return t("Result unknown. Check Email Sending Activity.", "投递结果未知，请到邮件发送活动记录核对。");
		if (result.cleanupFailed) return t("Submitted. The Sent copy or Trash move needs checking.", "已提交，需核对已发送副本或回收站移动。");
		if (result.duplicate) return t("Already submitted", "此前已提交");
		return t("Submitted for delivery", "已提交投递");
	}

	return <Dialog.Root open onOpenChange={open => { if (!open && !inFlight.current) onClose(); }}>
		<Dialog size="lg" style={{ minWidth: 0, width: "min(42rem, calc(100vw - 2rem))" }} className="max-h-[85dvh] overflow-y-auto p-5">
			<Dialog.Title className="mb-2 text-lg font-semibold">{t("Forward selected mail", "批量转发邮件")}</Dialog.Title>
			<Dialog.Description className="mb-3 text-sm">{t("Review the messages and recipient. Each message is forwarded separately with its attachments.", "请核对邮件和收件人。每封邮件单独转发，并保留附件。")}</Dialog.Description>
			<form className="grid gap-3" onSubmit={submit}>
				<label className="grid gap-1 text-sm">{t("Forward to", "转发至")}
					<input className="min-h-11 w-full rounded-md border border-kumo-line bg-kumo-base px-2" type="email" value={recipient}
						maxLength={254} required autoComplete="off" disabled={busy || !!results} onChange={event => setRecipient(event.target.value)} />
				</label>
				<label className="flex min-h-11 items-center gap-2 text-sm">
					<input type="checkbox" checked={trash} disabled={busy || !!results} onChange={event => setTrash(event.target.checked)} />
					{t("Move originals to Trash after submission", "提交成功后将原件移到回收站")}
				</label>
				{skipped > 0 && <p className="text-sm">{t(`${skipped} unsent drafts will be skipped.`, `将跳过 ${skipped} 封未发送的草稿。`)}</p>}
				{messages.length > MAX_BULK_FORWARD_MESSAGES && <p role="alert" className="text-sm">{t(
					`Select up to ${MAX_BULK_FORWARD_MESSAGES} messages per forward.`, `每批最多转发 ${MAX_BULK_FORWARD_MESSAGES} 封，请减少选择。`)}</p>}
				<ul className="max-h-60 overflow-y-auto divide-y divide-kumo-line">
					{messages.map(row => <li key={batchKey(row)} className="break-words py-2 text-sm">
						<strong className="break-all">{row.mailboxId}</strong><br />{row.subject || t("(No subject)", "（无主题）")}
						{results && <p className="mt-1 font-medium">{resultLabel(results.find(result => batchKey(result.row) === batchKey(row))!)}</p>}
					</li>)}
				</ul>
				{results && <p role="status" className="text-sm">{t("Review the result for each message. No automatic retries.", "请查看逐封结果。系统不会自动重试。")}</p>}
				<div className="flex flex-wrap justify-end gap-2">
					<Button type="button" className="min-h-11" variant="secondary" disabled={busy} onClick={onClose}>{results ? t("Done", "完成") : t("Cancel", "取消")}</Button>
					{!results && <Button type="submit" className="min-h-11" variant="primary" loading={busy} disabled={!valid || !messages.length || messages.length > MAX_BULK_FORWARD_MESSAGES}>
						{t(`Forward ${messages.length} messages`, `转发 ${messages.length} 封邮件`)}
					</Button>}
				</div>
			</form>
		</Dialog>
	</Dialog.Root>;
}
