// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
import { useInboxLocale } from "~/lib/inbox-locale";

export default function ComposeSender({ address, recipient }: { address?: string; recipient?: string }) {
	const { t } = useInboxLocale();
	return (
		<dl className="grid gap-1 rounded-md border border-kumo-line bg-kumo-recessed px-3 py-2 text-sm">
			<div className="flex flex-wrap items-baseline gap-x-2">
				<dt className="text-kumo-subtle">{t("Sending from", "发件身份")}</dt>
				<dd className="min-w-0 break-all font-medium text-kumo-default">{address ?? t("Loading mailbox…", "正在加载邮箱…")}</dd>
			</div>
			{recipient && <div className="flex flex-wrap items-baseline gap-x-2">
				<dt className="text-kumo-subtle">{t("To", "收件人")}</dt>
				<dd className="min-w-0 break-all">{recipient}</dd>
			</div>}
		</dl>
	);
}
