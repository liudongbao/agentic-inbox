// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { Button, Tooltip } from "@cloudflare/kumo";
import {
	CheckIcon,
	CopyIcon,
	PlugsIcon,
	WrenchIcon,
} from "@phosphor-icons/react";
import { useState } from "react";
import { useParams } from "react-router";
import { useInboxLocale } from "~/lib/inbox-locale";

function CopyButton({ text }: { text: string }) {
	const { t } = useInboxLocale();
	const [copied, setCopied] = useState(false);

	const handleCopy = async () => {
		try {
			await navigator.clipboard.writeText(text);
			setCopied(true);
			setTimeout(() => setCopied(false), 2000);
		} catch {
			// Clipboard API unavailable or permission denied — ignore silently
		}
	};

	return (
		<Tooltip content={copied ? t("Copied!", "已复制") : t("Copy", "复制")} asChild>
			<Button title={t("Copy the displayed content to the clipboard.", "将显示的内容复制到剪贴板。")}
				variant="ghost"
				shape="square"
				size="sm"
				icon={
					copied ? (
						<CheckIcon size={12} weight="bold" className="text-kumo-success" />
					) : (
						<CopyIcon size={12} />
					)
				}
				onClick={handleCopy}
				aria-label={t("Copy to clipboard", "复制到剪贴板")}
			/>
		</Tooltip>
	);
}

const TOOLS = [
	{ name: "list_mailboxes", desc: "List all mailboxes" },
	{ name: "list_emails", desc: "List emails in a folder" },
	{ name: "get_email", desc: "Read a full email with body" },
	{ name: "get_thread", desc: "Load a conversation thread" },
	{ name: "search_emails", desc: "Search emails by query" },
	{ name: "draft_reply", desc: "Draft a reply to an email" },
	{ name: "send_reply", desc: "Send a reply" },
	{ name: "send_email", desc: "Send a new email" },
	{ name: "mark_email_read", desc: "Mark email as read/unread" },
	{ name: "move_email", desc: "Move email to a folder" },
];

const TOOL_LABELS: Record<string, string> = {
	list_mailboxes: "列出所有邮箱",
	list_emails: "列出文件夹内的邮件",
	get_email: "读取完整邮件及正文",
	get_thread: "读取邮件会话",
	search_emails: "搜索邮件",
	draft_reply: "起草邮件回复",
	send_reply: "发送回复",
	send_email: "发送新邮件",
	mark_email_read: "标为已读或未读",
	move_email: "移动邮件到文件夹",
};

export default function MCPPanel() {
	const { t } = useInboxLocale();
	const { mailboxId } = useParams<{ mailboxId: string }>();
	const baseUrl =
		typeof window !== "undefined" ? window.location.origin : "https://your-app.workers.dev";
	const mcpUrl = `${baseUrl}/mcp`;

	return (
		<div className="flex flex-col h-full">
			{/* Content */}
			<div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
				{/* Intro */}
				<div className="space-y-2">
					<div className="flex items-center gap-2">
						<div className="flex h-10 w-10 items-center justify-center rounded-xl bg-kumo-brand/10">
							<PlugsIcon
								size={20}
								weight="duotone"
								className="text-kumo-brand"
							/>
						</div>
						<div>
							<h3 className="text-sm font-semibold text-kumo-default">
								{t("Connect via MCP", "通过 MCP 连接")}
							</h3>
							<p className="text-xs text-kumo-subtle">
								{t("Model Context Protocol", "模型上下文协议")}
							</p>
						</div>
					</div>
					<p className="text-xs text-kumo-subtle leading-relaxed">
						{t("When enabled, the MCP server lets an authorized AI assistant read and search mail, prepare drafts and submit approved messages.", "启用后，MCP 服务允许获授权的 AI 助手读取、搜索邮件、准备草稿，并提交已确认的邮件。")}
					</p>
				</div>

				{/* MCP URL */}
				<div className="space-y-1.5">
					<label className="text-xs font-medium text-kumo-strong block">
						{t("Server URL", "服务地址")}
					</label>
					<div className="relative group">
						<div className="absolute right-1.5 top-1/2 -translate-y-1/2">
							<CopyButton text={mcpUrl} />
						</div>
						<div className="bg-kumo-recessed text-kumo-default font-mono text-[11px] px-3 py-2.5 pr-10 rounded-lg border border-kumo-line break-all leading-relaxed">
							{mcpUrl}
						</div>
					</div>
				</div>

				{/* Available tools */}
				<div className="space-y-2">
					<h4 className="text-xs uppercase tracking-wider font-semibold text-kumo-subtle px-0.5">
						{t("Available Tools", "可用工具")}
					</h4>
					<div className="border border-kumo-line rounded-lg divide-y divide-kumo-line">
						{TOOLS.map((tool) => (
							<div
								key={tool.name}
								className="flex items-center gap-2.5 px-3 py-2"
							>
								<WrenchIcon
									size={12}
									weight="bold"
									className="text-kumo-brand shrink-0"
								/>
								<div className="min-w-0 flex-1">
									<span className="text-xs font-mono font-medium text-kumo-default">
										{tool.name}
									</span>
								</div>
								<span className="text-[11px] text-kumo-subtle shrink-0">
									{t(tool.desc, TOOL_LABELS[tool.name])}
								</span>
							</div>
						))}
					</div>
				</div>
			</div>
		</div>
	);
}
