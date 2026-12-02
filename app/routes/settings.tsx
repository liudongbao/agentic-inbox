// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { useInboxLocale } from "~/lib/inbox-locale";
import { Button, Input, Loader, useKumoToastManager } from "@cloudflare/kumo";
import { useEffect, useState } from "react";
import { useParams } from "react-router";
import ReplyTemplateSettings from "~/components/ReplyTemplateSettings";
import { useMailbox, useUpdateMailbox } from "~/queries/mailboxes";

export default function SettingsRoute() {
	const { t } = useInboxLocale();
	const { mailboxId } = useParams<{ mailboxId: string }>();
	const toastManager = useKumoToastManager();
	const { data: mailbox } = useMailbox(mailboxId);
	const updateMailboxMutation = useUpdateMailbox();

	const [displayName, setDisplayName] = useState("");
	const [signatureEnabled, setSignatureEnabled] = useState(false);
	const [signatureText, setSignatureText] = useState("");
	const [isSaving, setIsSaving] = useState(false);

	useEffect(() => {
		if (mailbox) {
			setDisplayName(mailbox.settings?.fromName || mailbox.name || "");
			setSignatureEnabled(mailbox.settings?.signature?.enabled ?? false);
			setSignatureText(mailbox.settings?.signature?.text ?? "");
		}
	}, [mailbox]);

	const handleSave = async () => {
		if (!mailbox || !mailboxId) return;
		setIsSaving(true);
		const previous = mailbox.settings?.signature;
		const settings = {
			...mailbox.settings,
			fromName: displayName,
			signature: {
				enabled: signatureEnabled,
				text: signatureText,
				...(previous?.html && signatureText === previous.text ? { html: previous.html } : {}),
			},
		};
		try {
			await updateMailboxMutation.mutateAsync({ mailboxId, settings });
			toastManager.add({ title: t("Settings saved!", "设置已保存") });
		} catch {
			toastManager.add({
				title: t("Failed to save settings", "无法保存设置"),
				variant: "error",
			});
		} finally {
			setIsSaving(false);
		}
	};

	if (!mailbox) {
		return (
			<div className="flex justify-center py-20">
				<Loader size="lg" />
			</div>
		);
	}

	return (
		<div className="max-w-2xl px-4 py-4 md:px-8 md:py-6 h-full overflow-y-auto">
			<h1 className="text-lg font-semibold text-kumo-default mb-6">{t("Settings", "设置")}</h1>

			<div className="space-y-6">
				{/* Account */}
				<div className="rounded-lg border border-kumo-line bg-kumo-base p-5">
					<div className="text-sm font-medium text-kumo-default mb-4">{t("Account", "账号")}</div>
					<div className="space-y-3">
						<Input
							label={t("Display Name", "显示名称")}
							value={displayName}
							onChange={(e) => setDisplayName(e.target.value)}
						/>
						<Input label={t("Email", "邮箱地址")} type="email" value={mailbox.email} disabled />
					</div>
				</div>

				<section className="grid gap-3 rounded-lg border border-kumo-line bg-kumo-base p-5">
					<h2 className="text-sm font-medium">{t("Signature", "邮件签名")}</h2>
					<label className="flex items-center gap-2 text-sm">
						<input type="checkbox" checked={signatureEnabled} onChange={(event) => setSignatureEnabled(event.target.checked)} />
						{t("Add signature to new messages and replies", "写信和回复时插入签名")}
					</label>
					<label className="grid gap-1 text-sm">
						{t("Signature text", "签名内容")}
						<textarea className="min-w-0 rounded-md border border-kumo-line bg-kumo-elevated p-2" rows={3} maxLength={3000}
							value={signatureText} onChange={(event) => setSignatureText(event.target.value)} />
					</label>
				</section>
				{mailboxId && <ReplyTemplateSettings key={mailboxId} mailboxId={mailboxId} />}

				{/* Save account settings */}
				<div className="flex justify-end">
					<Button title={t("Save the current edits in this mailbox; this does not send mail.", "保存当前邮箱的编辑内容，不发送邮件。")} variant="primary" onClick={handleSave} loading={isSaving}>{t("Save Changes", "保存设置")}</Button>
				</div>
			</div>
		</div>
	);
}
