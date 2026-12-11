import SelectHelp from "~/components/SelectHelp";
// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
import { Button, Dialog, useKumoToastManager } from "@cloudflare/kumo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useInboxLocale } from "~/lib/inbox-locale";
import { applyFollowupSnapshot, batchKey, runBatchItems } from "~/lib/mail-bulk-core";
import { downloadAcrossMailboxes } from "~/lib/mailbox-batch";
import api from "~/services/api";
import type { SupportState } from "../../shared/support-workflow";
import BulkForwardDialog from "./BulkForwardDialog";

export type BatchMessage = { mailboxId: string; id: string; subject: string; sender?: string; recipient?: string; direction?: string|null; support_revision?: string | null; folder_id?: string | null; folder_name?: string };
type Action = "read" | "unread" | "star" | "unstar" | "archive" | "trash" | "inbox" |
	"pending" | "waiting" | "done" | "move" | "label" | "unlabel" | "snooze" | "wake" | "export" | "attachments";
type Snapshot = Awaited<ReturnType<typeof api.getSupportState>> | undefined;
const field = "min-h-10 max-w-full rounded-md border border-kumo-line bg-kumo-base px-2 text-sm";

/** Exact messages only. Folder/conversation batches keep their separate folder-aware runner. */
export function useMailBatch(entries: BatchMessage[], scope: string, options?: { currentSupportState?: SupportState; onBusyChange?: (busy: boolean) => void; onCompleted?: (rows: BatchMessage[], action: string) => void }) {
	const { t, folderLabel } = useInboxLocale();
	const client = useQueryClient();
	const toast = useKumoToastManager();
	const mounted = useRef(true);
	useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
	const [selected, setSelected] = useState(new Set<string>());
	const [busy, setBusy] = useState(false);
	const lock = useRef(false);
	const [feedback, setFeedback] = useState("");
	const [advancedOpen, setAdvancedOpen] = useState(false);
	const [forward, setForward] = useState<{ scope: string; rows: BatchMessage[] }>();
	const advancedId = useId();
	const [action, setAction] = useState<Action | "">("");
	const [target, setTarget] = useState("");
	const [due, setDue] = useState("");
	const [preview, setPreview] = useState<{ scope: { scope: string }; rows: BatchMessage[]; latest: BatchMessage[]; action: Action; target: string; due: number | null; revisions: Map<string, Snapshot> } | null>(null);
	const scopeInstance = useMemo(() => ({ scope }), [scope]);
	const scopeRef = useRef(scopeInstance); scopeRef.current = scopeInstance;
	const snapshots = useRef(new Map<string, Promise<Snapshot>>());
	useEffect(() => { setSelected(new Set()); setPreview(null); setForward(undefined); setAdvancedOpen(false); setFeedback(""); snapshots.current = new Map(); }, [scope]);
	const rows = entries.filter(row => selected.has(batchKey(row)));
	const mailboxIds = [...new Set(rows.map(row => row.mailboxId))];
	const single = mailboxIds.length === 1 ? mailboxIds[0] : "";
	useEffect(() => { setAction(previous => ["move", "label", "unlabel"].includes(previous) ? "" : previous); setTarget(""); }, [single]);
	const folders = useQuery({ queryKey: ["folders", single], queryFn: () => api.listFolders(single), enabled: !!single });
	const organization = useQuery({ queryKey: ["mail-organization", single, "settings"], queryFn: () => api.getOrganization(single), enabled: !!single });
	const actions: [Action, string][] = [
		["read", t("Mark read", "标为已读")], ["unread", t("Mark unread", "标为未读")],
		["done", t("Mark resolved", "标为已处理")], ["pending", t("Needs reply", "标为待回复")], ["waiting", t("Waiting for customer", "标为等对方")],
		["archive", t("Archive", "归档")], ["trash", t("Move to Trash", "移到回收站")], ["inbox", t("Move to Inbox", "移到收件箱")],
		["star", t("Star", "添加星标")], ["unstar", t("Remove star", "取消星标")],
		["snooze", t("Snooze", "稍后提醒")], ["wake", t("Cancel reminder", "取消提醒")],
		["export", t("Export .eml", "导出 .eml")], ["attachments", t("Download attachments", "下载附件")],
		...(single ? [["move", t("Move to folder", "移到文件夹")], ["label", t("Add label", "添加标签")], ["unlabel", t("Remove label", "移除标签")]] as [Action, string][] : []),
	];
	const availableActions = actions.filter(([value]) => value !== options?.currentSupportState);
	const commonKeys = options?.currentSupportState
		? ["read", "unread", "done", "pending", "waiting", "archive"]
		: ["read", "unread", "done", "archive"];
	const commonActions = availableActions.filter(([value]) => commonKeys.includes(value));
	const additionalActions = availableActions.filter(([value]) => !commonKeys.includes(value));
	const supportAction = (value: Action) => value === "pending" || value === "waiting" || value === "done";
	function capture(row: BatchMessage) {
		// The revision travels with the displayed row. A later GET must not authorize unseen mail.
		snapshots.current.set(batchKey(row), Promise.resolve(row.support_revision === undefined ? undefined : { state: null, revision: row.support_revision }));
	}
	function toggle(row: BatchMessage, checked: boolean) {
		if (lock.current || preview) return;
		if (checked) capture(row);
		setSelected(previous => { const next = new Set(previous); if (checked) next.add(batchKey(row)); else next.delete(batchKey(row)); return next; });
		setFeedback("");
	}
	const checkbox = (row: BatchMessage) => <label className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center" onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
		<input type="checkbox" className="h-4 w-4 accent-blue-600 focus-visible:outline-2 focus-visible:outline-offset-4" checked={selected.has(batchKey(row))} disabled={busy || !!preview}
			aria-label={t(`Select ${row.subject || "message"} in ${row.mailboxId}`, `选择 ${row.mailboxId} 中的 ${row.subject || "无主题邮件"}`)}
			onChange={event => toggle(row, event.target.checked)} />
	</label>;
	async function prepare(value: Action | "" = action) {
		if (lock.current || !rows.length || !value || !availableActions.some(([key]) => key === value)) return;
		lock.current = true; setBusy(true); options?.onBusyChange?.(true); setFeedback("");
		const originalScope = scopeInstance;
		try {
			const revisions = new Map<string, Snapshot>();
			if (supportAction(value)) await Promise.all(rows.map(async row => { revisions.set(batchKey(row), await snapshots.current.get(batchKey(row))); }));
			const latest = new Map<string, BatchMessage>();
			if (supportAction(value)) {
				const displayed = new Set(rows.map(batchKey));
				const missing = new Map<string, { id: string; mailboxId: string }>();
				for (const row of rows) {
					const id = revisions.get(batchKey(row))?.revision;
					if (id && !displayed.has(batchKey({ ...row, id }))) missing.set(batchKey({ ...row, id }), { id, mailboxId: row.mailboxId });
				}
				const checked = await runBatchItems([...missing.values()], async item => {
					const email = await api.getEmail(item.mailboxId, item.id);
					latest.set(batchKey(item), { ...email, mailboxId: item.mailboxId });
				});
				if (checked.failed.length) throw new Error(t("Could not show the latest incoming message. Reload and review the conversation.", "无法展示该会话的最新来信，请刷新后重新查看。"));
			}
			if (scopeRef.current !== originalScope) return;
			setPreview({ scope: originalScope, rows: [...rows], latest: [...latest.values()], action: value, target: ["move", "label", "unlabel"].includes(value) ? target : "", due: value === "snooze" ? new Date(due).getTime() : null, revisions });
		} catch (cause) {
			if (scopeRef.current === originalScope) setFeedback(cause instanceof Error ? cause.message : t("Could not prepare this batch.", "无法准备本批操作。"));
		} finally { lock.current = false; setBusy(false); options?.onBusyChange?.(false); }
	}
	async function apply() {
		if (lock.current || !preview) return;
		if (preview.scope !== scopeRef.current) {
			setPreview(null); setFeedback(t("Selection scope changed. Review the batch again.", "选择范围已变化，请重新确认本批邮件。")); return;
		}
		lock.current = true; setBusy(true); options?.onBusyChange?.(true);
		const plan = preview, originalScope = scopeInstance;
		try {
			if (plan.action === "export" || plan.action === "attachments") {
				const downloaded = await downloadAcrossMailboxes(plan.rows, plan.action === "export", t("Selection exceeds 32 MB. Select fewer messages.", "所选内容超过 32 MB，请减少选择。"));
				if (scopeRef.current === originalScope) setFeedback(downloaded ? t("Download started.", "已开始下载。") : t("These messages have no attachments.", "所选邮件没有附件。"));
			} else {
				const result = await runBatchItems(plan.rows, async row => {
					const { mailboxId, id } = row;
					if (supportAction(plan.action)) {
						const snapshot = plan.revisions.get(batchKey(row));
						return applyFollowupSnapshot(snapshot, revision => api.setSupportState(mailboxId, id, plan.action as "pending" | "waiting" | "done", revision));
					}
					if (plan.action === "read" || plan.action === "unread") return api.updateEmail(mailboxId, id, { read: plan.action === "read" });
					if (plan.action === "star" || plan.action === "unstar") return api.updateEmail(mailboxId, id, { starred: plan.action === "star" });
					if (plan.action === "snooze" || plan.action === "wake") return api.setEmailReminder(mailboxId, id, plan.due);
					if (plan.action === "label" || plan.action === "unlabel") return api.setEmailLabel(mailboxId, id, plan.target, plan.action === "label");
					return api.moveEmail(mailboxId, id, plan.action === "move" ? plan.target : plan.action, true);
				});
				if (!mounted.current || scopeRef.current !== originalScope) toast.add({
					title: t(`Batch: ${result.succeeded.length}/${plan.rows.length} completed in ${[...new Set(plan.rows.map(row => row.mailboxId))].join(", ")}.`, `批量操作：${[...new Set(plan.rows.map(row => row.mailboxId))].join("、")} 完成 ${result.succeeded.length}/${plan.rows.length} 项。`),
					...(result.failed.length ? { variant: "error" as const } : {}),
				});
				if (scopeRef.current === originalScope) {
					const completed = new Set(result.succeeded.map(batchKey));
					setSelected(previous => new Set([...previous].filter(key => !completed.has(key))));
					setFeedback(t(`${result.succeeded.length}/${plan.rows.length} completed.`, `已完成 ${result.succeeded.length}/${plan.rows.length} 项。`) + (result.failed.length
						? t(" Failed items remain selected where visible; no automatic retry. New arrivals may require reviewing the conversation again. ", "失败项在仍可见时保留勾选，不会自动重试；如有新来信，请重新查看会话。") + result.failed.map(({ item }) => `${item.mailboxId}: ${item.subject || item.id}`).join("; ") : ""));
				}
				if (scopeRef.current === originalScope) options?.onCompleted?.(result.succeeded, plan.action);
				await Promise.all(["emails", "folders", "search", "all-mail-search", "support-state", "support-queue", "mail-organization"].map(prefix => client.invalidateQueries({ queryKey: [prefix] })));
			}
		} catch (error) {
			if (scopeRef.current === originalScope) setFeedback(t("Batch failed. No automatic retry. ", "批量操作失败，不会自动重试。") + (error instanceof Error ? error.message : ""));
		} finally {
			if (scopeRef.current === originalScope) setPreview(null);
			lock.current = false; setBusy(false); options?.onBusyChange?.(false);
		}
	}
	const needsTarget = action === "move" || action === "label" || action === "unlabel";
	const validTarget = action === "move" ? folders.data?.some(folder => folder.id === target && !["draft", "sent"].includes(folder.id)) : organization.data?.labels.some(label => label.id === target);
	const toolbar = <>
		{entries.length > 0 && <div className="shrink-0 border-b border-kumo-line bg-kumo-base p-3">
			<div className="flex flex-wrap items-center gap-x-3 gap-y-2">
			<label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" disabled={busy || !!preview} checked={rows.length === entries.length}
				ref={node => { if (node) node.indeterminate = rows.length > 0 && rows.length < entries.length; }}
				onChange={event => { if (lock.current) return; if (event.target.checked) { for (const row of entries) if (!selected.has(batchKey(row))) capture(row); setSelected(new Set(entries.map(batchKey))); } else setSelected(new Set()); setFeedback(""); }} />
				{t("Select displayed messages", "全选当前展示邮件")}</label>
			{rows.length > 0 && <>
				<span className="text-sm">{t(`${rows.length} selected in ${mailboxIds.length} mailboxes`, `已选 ${mailboxIds.length} 个邮箱中的 ${rows.length} 封邮件`)}</span>
				<div role="group" aria-label={t("Common actions", "常用操作")} className="flex flex-wrap gap-2">
					{commonActions.map(([value, label]) => <Button key={value} size="sm" variant="secondary" disabled={busy || !!preview} onClick={() => void prepare(value)}>{label}</Button>)}
				</div>
				<Button size="sm" variant={advancedOpen ? "secondary" : "ghost"} disabled={busy || !!preview} aria-expanded={advancedOpen} aria-controls={advancedOpen ? advancedId : undefined} onClick={() => setAdvancedOpen(open => !open)}>{t("More actions", "更多操作")}{advancedOpen ? " ▴" : " ▾"}</Button>
				<Button title={t("Remove checkmarks without changing any messages or records.", "取消勾选，不修改邮件或资料。")} size="sm" variant="ghost" disabled={busy || !!preview} onClick={() => { setSelected(new Set()); setFeedback(""); }}>{t("Clear selection", "取消选择")}</Button>
			</>}
			</div>
			{rows.length > 0 && advancedOpen && <div id={advancedId} role="group" aria-label={t("Additional batch actions", "更多批量操作")} className="mt-3 rounded-lg border border-kumo-line bg-kumo-recessed p-3">
				<div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
				<SelectHelp className="flex-1" text={t('Choose an action, then review exact messages before confirming. Read and resolved are separate states; failed items are not automatically retried.','选择操作后先预览确切邮件再确认；已读与已处理不同，失败项不自动重试。')}> <label className="grid min-w-0 flex-1 gap-1.5 text-sm sm:max-w-64">{t("Action", "操作")}
				<select className={field} disabled={busy || !!preview} aria-label={t("Batch action", "批量操作")} value={additionalActions.some(([value]) => value === action) ? action : ""} onChange={event => { setAction(event.target.value as Action); setTarget(""); }}>
					<option value="" disabled>{t("Choose an action", "选择操作")}</option>
					{additionalActions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
				</select></label> </SelectHelp>
				{needsTarget && single && <SelectHelp className="flex-1" text={t('Folder and label destinations belong to the current mailbox. Drafts are skipped when moving and remain editable in Drafts.','文件夹和标签属于当前邮箱；移动时跳过草稿，草稿仍可在草稿箱编辑。')}> <label className="grid min-w-0 flex-1 gap-1.5 text-sm sm:max-w-64">{t("Destination", "目标")}<select className={field} value={target} disabled={busy || !!preview} aria-label={t("Batch destination", "批量目标")} onChange={event => setTarget(event.target.value)}>
					<option value="">{t("Choose destination", "选择目标")}</option>
					{action === "move" ? folders.data?.filter(folder => !["sent", "draft"].includes(folder.id)).map(folder => <option key={folder.id} value={folder.id}>{folderLabel(folder.id, folder.name)}</option>) : organization.data?.labels.map(label => <option key={label.id} value={label.id}>{label.name}</option>)}
				</select></label> </SelectHelp>}
				{action === "snooze" && <label className="grid min-w-0 flex-1 gap-1.5 text-sm sm:max-w-72">{t("Reminder time (device timezone)", "提醒时间（设备时区）")}<input className={field} type="datetime-local" value={due} disabled={busy || !!preview} onInput={event => setDue(event.currentTarget.value)} onChange={event => setDue(event.target.value)} /></label>}
				<Button size="sm" variant="primary" disabled={busy || !!preview || !additionalActions.some(([value]) => value === action) || (needsTarget && (!single || !validTarget)) || (action === "snooze" && !(new Date(due).getTime() > Date.now()))} onClick={() => void prepare()}>{t("Review: ", "预览：")}{actions.find(([value]) => value === action)?.[1]}</Button>
				<Button size="sm" variant="secondary" title={t("Review selected original messages and attachments before forwarding.", "转发前确认所选原件和附件范围。")}
					disabled={busy || !!preview || rows.every(row => row.folder_id === "draft")} onClick={() => setForward({ scope, rows })}>
					{t("Forward selected mail", "批量转发邮件")}</Button>
				</div>
			</div>}
		</div>}
		{feedback && <p role="status" className="break-words border-b border-kumo-line p-3 text-sm">{feedback}</p>}
		{forward?.scope === scope && <BulkForwardDialog rows={forward.rows} onClose={() => setForward(undefined)} />}
		<Dialog.Root open={!!preview} onOpenChange={open => { if (!open && !lock.current) setPreview(null); }}>
			<Dialog size="lg" style={{ minWidth: 0, width: "min(42rem, calc(100vw - 2rem))" }} className="max-h-[85dvh] overflow-y-auto p-5">
				<Dialog.Title className="mb-2 text-lg font-semibold">{t("Review batch", "预览批量操作")}</Dialog.Title>
				<Dialog.Description className="mb-3 text-sm">{actions.find(([value]) => value === preview?.action)?.[1]} · {preview?.rows.length ?? 0} {t("messages. Only the listed messages change; follow-up status applies to their conversations. Read and resolved are different states.", "封邮件。仅处理下列邮件；跟进状态作用于对应会话。已读不等于已处理。")}</Dialog.Description>
				{preview && ["move", "archive", "trash", "inbox"].includes(preview.action) && <p className="mb-3 text-sm">{t("Drafts are skipped and remain editable in Drafts. Skipped items remain selected and are not counted as completed.", "草稿会跳过并留在草稿箱继续编辑；跳过项保留勾选，不计入已完成。")}</p>}
				{preview?.target && <p className="mb-2 break-all text-sm">{t("Destination", "目标")}: {preview.action === "move" ? folders.data?.find(folder => folder.id === preview.target)?.name : organization.data?.labels.find(label => label.id === preview.target)?.name}</p>}
				{preview?.due && <p className="mb-2 text-sm">{new Date(preview.due).toLocaleString()}</p>}
				<ul className="mb-4 max-h-64 overflow-y-auto divide-y divide-kumo-line">{preview?.rows.map(row => <li className="break-words py-2 text-sm" key={batchKey(row)}><strong className="break-all">{row.mailboxId}</strong><br />{row.subject || t("(No subject)", "（无主题）")}{row.folder_id && <span className="ml-2 text-kumo-subtle">· {folderLabel(row.folder_id, row.folder_name ?? row.folder_id)}</span>}</li>)}</ul>
				{!!preview?.latest.length && <section className="mb-4 rounded-md border border-kumo-line p-3 text-sm"><h3 className="font-semibold">{t("These latest incoming messages are also covered by the conversation status", "以下最新来信也受本次会话状态变更影响")}</h3><p>{t("Review these messages before confirming. Newer arrivals still block the change.", "请查看这些来信后再确认；之后的新来信仍会阻止本次修改。")}</p><ul className="max-h-56 overflow-y-auto">{preview.latest.map(row => <li key={batchKey(row)} className="break-words py-2"><strong className="break-all">{row.mailboxId}</strong><br />{row.sender}<br />{row.subject || t("(No subject)", "（无主题）")}{row.folder_id && <span className="ml-2 text-kumo-subtle">· {folderLabel(row.folder_id, row.folder_name ?? row.folder_id)}</span>}</li>)}</ul></section>}
				<div className="flex flex-wrap justify-end gap-2"><Button title={t("Close this dialog or edit without confirming a new action.", "关闭当前弹窗或编辑，不确认新的操作。")} variant="secondary" disabled={busy} onClick={() => setPreview(null)}>{t("Cancel", "取消")}</Button><Button variant="primary" loading={busy} onClick={() => void apply()}>{t("Confirm: ", "确认：")}{actions.find(([value]) => value === preview?.action)?.[1]}</Button></div>
			</Dialog>
		</Dialog.Root>
	</>;
	return { checkbox, toolbar, busy };
}
