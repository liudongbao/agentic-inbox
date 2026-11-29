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
			<label className="grid min-w-0 flex-1 gap-1 text-sm">
				{t("Reply template", "常用回复")}
				<select className="min-h-9 min-w-0 rounded-md border border-kumo-line bg-kumo-base px-2" value={id} onChange={(event) => setId(event.target.value)}>
					<option value="">{t("Choose a template", "选择模板")}</option>
					{templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
				</select>
			</label>
			<Button type="button" size="sm" variant="secondary" disabled={!selected} onClick={() => {
				if (!selected) return;
				const html = "<p>" + escapeHtml(selected.body).replace(/\r?\n/g, "<br>") + "</p>";
				onInsert(html);
				setId("");
			}}>{t("Insert at top", "插入到正文开头")}</Button>
		</div>
	);
}
