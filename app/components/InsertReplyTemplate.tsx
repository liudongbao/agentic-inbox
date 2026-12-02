import SelectHelp from "~/components/SelectHelp";
// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
import { Button } from "@cloudflare/kumo";
import { useState } from "react";
import { useInboxLocale } from "~/lib/inbox-locale";
import { escapeHtml } from "~/lib/utils";
import { useReplyTemplates } from "~/queries/support-workflow";

export default function InsertReplyTemplate({ mailboxId, onInsert }: {
	mailboxId?: string;
	onInsert: (html: string) => void;
}) {
	const { t } = useInboxLocale();
	const { data: templates = [] } = useReplyTemplates(mailboxId);
	const [id, setId] = useState("");
	const selected = templates.find((template) => template.id === id);
	if (!templates.length) return null;
	return (
		<div className="flex flex-wrap items-end gap-2">
			<SelectHelp className="flex-1" text={t('Choose a saved template, then insert it at the top of the message. Inserting does not send the message. Review its wording and recipients before sending.','选择已保存模板后插入正文开头；插入不会发送邮件，发送前请核对措辞和收件人。')}> <label className="grid min-w-0 flex-1 gap-1 text-sm">
				{t("Reply template", "常用回复")}
				<select className="min-h-9 min-w-0 rounded-md border border-kumo-line bg-kumo-base px-2" value={id} onChange={(event) => setId(event.target.value)}>
					<option value="">{t("Choose a template", "选择模板")}</option>
					{templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
				</select>
			</label> </SelectHelp>
			<Button title={t("Insert the chosen reply template at the start of the draft; does not send.", "将所选回复模板插入草稿开头，不会发送。")} type="button" size="sm" variant="secondary" disabled={!selected} onClick={() => {
				if (!selected) return;
				const html = "<p>" + escapeHtml(selected.body).replace(/\r?\n/g, "<br>") + "</p>";
				onInsert(html);
				setId("");
			}}>{t("Insert at top", "插入到正文开头")}</Button>
		</div>
	);
}
