// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { useInboxLocale } from "~/lib/inbox-locale";
import { Button, Input, Loader, useKumoToastManager } from "@cloudflare/kumo";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useParams } from "react-router";
import ReplyTemplateSettings from "~/components/ReplyTemplateSettings";
import MailWorkspaceHeading from "~/components/MailWorkspaceHeading";
import { useMailbox, useUpdateMailbox } from "~/queries/mailboxes";
import { queryKeys } from "~/queries/keys";
import api from "~/services/api";

function McpMailboxAccess({ mailbox }: { mailbox: string }) {
	const { t } = useInboxLocale();
	const [grant, setGrant] = useState<{ code: string; expiresAt: number }>();
	const [pending, setPending] = useState(false);
	const [status, setStatus] = useState("");

	async function authorizeMailbox() {
		setStatus("");
		setPending(true);
		try {
			setGrant(await api.issueMcpMailboxCode(mailbox));
		} catch {
			setStatus(t("Could not authorize this mailbox.", "无法授权此邮箱。"));
		} finally {
			setPending(false);
		}
	}

	async function copyCode(code: string) {
		try {
			await navigator.clipboard.writeText(code);
			setStatus(t("Code copied.", "授权码已复制。"));
		} catch {
			setStatus(t("Select the code and copy it manually.", "请选中授权码并手动复制。"));
		}
	}

	return (
		<section className="grid gap-3 rounded-lg border border-kumo-line bg-kumo-base p-5">
			<h2 className="text-sm font-medium">{t("MCP mailbox access", "MCP 邮箱授权")}</h2>
			<p className="text-sm text-kumo-subtle">{t("Allow your MCP client to read and save drafts in this inbox for one hour. Authorizing a mailbox replaces the previous code.", "允许 MCP 客户端在一小时内读取此收件箱并保存回复草稿。授权此邮箱会使上一个授权码失效。")}</p>
			<div>
				<Button size="sm" className="min-h-11" loading={pending} disabled={pending} onClick={authorizeMailbox} title={t("Generate a one-hour code for this mailbox", "生成仅用于此邮箱的一小时授权码")}>{t("Authorize this mailbox", "授权此邮箱")}</Button>
			</div>
			{grant && (
				<div className="grid min-w-0 gap-2">
					<Input label={t("MCP mailbox code", "MCP 邮箱授权码")} readOnly value={grant.code} autoComplete="off" spellCheck={false} />
					<div className="flex flex-wrap items-center gap-2">
						<Button size="sm" className="min-h-11" onClick={() => copyCode(grant.code)} title={t("Copy the code for the X-Inbox-MCP-Mailbox-Code header", "复制用于 X-Inbox-MCP-Mailbox-Code 请求头的授权码")}>{t("Copy code", "复制授权码")}</Button>
						<span className="text-sm text-kumo-subtle">{t("Expires", "到期时间")} {new Date(grant.expiresAt).toLocaleTimeString()}</span>
					</div>
				</div>
			)}
			{status && <p role="status" className="text-sm">{status}</p>}
		</section>
	);
}

export default function SettingsRoute() {
	const { t } = useInboxLocale();
	const { mailboxId } = useParams<{ mailboxId: string }>();
	const toastManager = useKumoToastManager();
	const { data: mailbox } = useMailbox(mailboxId);
	const { data: config } = useQuery({ queryKey: queryKeys.config, queryFn: api.getConfig, staleTime: Infinity });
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
		<div className="h-full overflow-y-auto">
			<MailWorkspaceHeading title={t("Settings", "设置")} />
			<div className="mx-auto max-w-2xl space-y-4 px-4 py-4 md:px-6 md:py-6">
				{/* Account */}
				<div className="rounded-lg border border-kumo-line bg-kumo-base p-5">
					<h2 className="mb-4 text-sm font-medium text-kumo-default">{t("Account", "账号")}</h2>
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
				{config?.mcpEnabled && config.emailAddresses.some(address => address.toLowerCase() === mailbox.email.toLowerCase()) &&
					<McpMailboxAccess key={mailbox.email} mailbox={mailbox.email} />}

				{/* Save account settings */}
				<div className="flex justify-end">
					<Button title={t("Save the current edits in this mailbox; this does not send mail.", "保存当前邮箱的编辑内容，不发送邮件。")} variant="primary" onClick={handleSave} loading={isSaving}>{t("Save Changes", "保存设置")}</Button>
				</div>
			</div>
		</div>
	);
}
