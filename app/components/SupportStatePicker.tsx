import SelectHelp from "~/components/SelectHelp";
// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
import { useInboxLocale } from "~/lib/inbox-locale";
import { useSupportState } from "~/queries/support-workflow";
import { ApiError } from "~/services/api";
import type { SupportState } from "../../shared/support-workflow";

export default function SupportStatePicker({ mailboxId, emailId, loadedIds }: { mailboxId: string; emailId: string; loadedIds: readonly string[] }) {
	const { t } = useInboxLocale();
	const { query, mutation } = useSupportState(mailboxId, emailId);
	const newerMessage = Boolean(query.data?.revision && !loadedIds.includes(query.data.revision));
	const changedWhileOpen = mutation.error instanceof ApiError && mutation.error.status === 409;
	return (
		<div className="border-b border-kumo-line px-4 py-2">
			<SelectHelp text={t('Follow-up status applies to the conversation, independently of read status. New incoming mail reopens follow-up; marking resolved does not send a reply.','跟进状态作用于会话，与已读状态独立；新来信重新打开跟进，标为已处理不会发送回复。')}> <label className="flex flex-wrap items-center gap-2 text-sm">
				{t("Follow-up status", "跟进状态")}
				<select className="min-h-9 rounded-md border border-kumo-line bg-kumo-base px-2"
					value={query.data?.state ?? ""}
					disabled={query.isPending || query.isError || mutation.isPending || newerMessage || changedWhileOpen}
					onChange={(event) => { if (query.data) mutation.mutate({ state: event.target.value as SupportState, revision: query.data.revision }); }}
				>
					<option value="" disabled>{t("Choose a status", "选择状态")}</option>
					<option value="pending">{t("Needs reply", "待回复")}</option>
					<option value="waiting">{t("Waiting for customer", "等对方")}</option>
					<option value="done">{t("Resolved", "已处理")}</option>
				</select>
			</label> </SelectHelp>
			{(query.isError || mutation.isError || newerMessage) && <p role="alert" className="mt-1 text-sm text-kumo-danger">
				{(changedWhileOpen || newerMessage) ? t("New activity arrived. Reopen the conversation before changing its status.", "有新的邮件动态，请重新打开会话后再改状态。") : mutation.isError ? t("Status could not be saved.", "无法保存跟进状态。") : t("Status could not be loaded.", "无法加载跟进状态。")}
			</p>}
		</div>
	);
}
