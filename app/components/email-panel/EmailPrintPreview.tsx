// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
import { Button, Dialog } from "@cloudflare/kumo";
import { useRef } from "react";
import { useInboxLocale } from "~/lib/inbox-locale";
import { escapeHtml } from "~/lib/utils";
import type { Email } from "~/types";

function printableBody(html: string) {
	const template = document.createElement("template");
	template.innerHTML = html
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<\/(?:p|div|li)>/gi, "\n");
	template.content.querySelectorAll("script, style, noscript").forEach((item) => item.remove());
	return template.content.textContent?.trim() ?? "";
}

export default function EmailPrintPreview({ email, onClose }: { email: Email; onClose: () => void }) {
	const { locale, t } = useInboxLocale();
	const frame = useRef<HTMLIFrameElement>(null);
	const title = t("Print preview", "打印预览");
	const metadata = [
		[t("From", "发件人"), email.sender],
		[t("To", "收件人"), email.recipient],
		[t("Date", "日期"), email.date],
		[t("Attachments", "附件"), email.attachments?.map((item) => item.filename).join(", ")],
	].filter(([, value]) => value);
	const content = `<!doctype html><html lang="${locale}"><meta charset="utf-8">
		<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
		<title>${escapeHtml(email.subject || title)}</title>
		<style>body{color:#1c2025;background:white;font:16px/1.55 system-ui;margin:2rem;overflow-wrap:anywhere} h1{font-size:1.5rem;line-height:1.2} dl{border-bottom:1px solid #bbb;padding-bottom:1rem} dt{font-weight:650} dd{margin:0 0 .5rem} p{white-space:pre-wrap}</style>
		<h1>${escapeHtml(email.subject || t("(No subject)", "（无主题）"))}</h1>
		<dl>${metadata.map(([label, value]) => `<dt>${escapeHtml(label!)}</dt><dd>${escapeHtml(value!)}</dd>`).join("")}</dl>
		<p>${escapeHtml(printableBody(email.body ?? ""))}</p></html>`;
	return (
		<Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
			<Dialog size="lg" className="p-4 md:p-6">
				<Dialog.Title className="mb-4 text-lg font-semibold">{title}</Dialog.Title>
				<iframe ref={frame} className="h-[58vh] w-full rounded border border-kumo-line bg-white" title={title} sandbox="allow-same-origin allow-modals" srcDoc={content} />
				<div className="mt-4 flex justify-end gap-2">
					<Button title={t("Close this dialog or edit without confirming a new action.", "关闭当前弹窗或编辑，不确认新的操作。")} variant="secondary" onClick={onClose}>{t("Close", "关闭")}</Button>
					<Button title={t("Open the browser print dialog for this preview.", "为当前预览打开浏览器打印窗口。")} variant="primary" onClick={() => frame.current?.contentWindow?.print()}>{t("Print", "打印")}</Button>
				</div>
			</Dialog>
		</Dialog.Root>
	);
}
