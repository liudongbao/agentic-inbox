// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

export interface Env extends Cloudflare.Env {
	POLICY_AUD: string;
	TEAM_DOMAIN: string;
	ACCESS_OPERATOR_EMAIL: string;
	INBOUND_FORWARD_TO?: string;
	INBOX_AUTOMATION?: unknown;
	FEISHU_INBOX_APP_ID?: string;
	FEISHU_INBOX_APP_SECRET?: string;
	FEISHU_INBOX_OWNER_OPEN_ID?: string;
	AI?: Ai;
	AI_DRAFT_MAILBOX?: string;
	MCP_ACCESS_AUD?: string;
	MCP_ACCESS_SERVICE_ID?: string;
	ORDER_MAIL_MAILBOX?: string;
	ORDER_MAIL_SITES?: unknown;
	ORDER_MAIL_OPERATIONS?: {
		lookup(orderId: string): Promise<{ httpStatus: number; order?: unknown }>;
		resend(orderId: string): Promise<{ httpStatus: number; result?: string }>;
	};
}
