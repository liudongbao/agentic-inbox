// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { Hono } from "hono";
import { jwtVerify, createRemoteJWKSet } from "jose";
import { createRequestHandler } from "react-router";
import { app as apiApp, receiveEmail } from "./index";
import { Folders } from "../shared/folders";
import { saveClientReplyDraft } from "./draft-pilot";
import { getMailboxStub } from "./lib/email-helpers";
import { hasMcpGrant, mcpEnabled } from "./mcp-access";
import { createScopedMcp } from "./scoped-mcp";
import type { Env } from "./types";

export { MailboxDO } from "./durableObject";

declare module "react-router" {
	export interface AppLoadContext {
		cloudflare: {
			env: Env;
			ctx: ExecutionContext;
		};
	}
}

const requestHandler = createRequestHandler(
	() => import("virtual:react-router/server-build"),
	import.meta.env.MODE,
);

function getAccessUrls(teamDomain: string) {
	const certsPath = "/cdn-cgi/access/certs";
	const teamUrl = new URL(teamDomain);
	const issuer = teamUrl.origin;
	const certsUrl = teamUrl.pathname.endsWith(certsPath)
		? teamUrl
		: new URL(certsPath, issuer);

	return { issuer, certsUrl };
}

// Main app that wraps the API and adds React Router fallback
const app = new Hono<{ Bindings: Env }>();

app.all("/mcp", (c) => c.notFound());
app.all("/mcp/*", (c) => c.notFound());
app.all("/agents", (c) => c.notFound());
app.all("/agents/*", (c) => c.notFound());

// Mount the API routes
app.route("/", apiApp);

// React Router catch-all: serves the SPA for all non-API routes
app.all("*", (c) => {
	return requestHandler(c.req.raw, {
		cloudflare: { env: c.env, ctx: c.executionCtx as ExecutionContext },
	});
});

// Export the Hono app as the default export with an email handler
export default {
	async fetch(request: Request, env: Env, ctx: ExecutionContext) {
		if (new URL(request.url).pathname === "/mcp") {
			const audience = env.MCP_ACCESS_AUD;
			const serviceId = env.MCP_ACCESS_SERVICE_ID;
			if (!mcpEnabled(env) || !audience || !serviceId) {
				return new Response(null, { status: 404 });
			}
			try {
				const token = request.headers.get("cf-access-jwt-assertion");
				if (!token) return new Response(null, { status: 403 });
				const { issuer, certsUrl } = getAccessUrls(env.TEAM_DOMAIN);
				const { payload } = await jwtVerify(token, createRemoteJWKSet(certsUrl), {
					issuer, audience, requiredClaims: ["exp", "common_name"],
				});
				if (payload.type !== "app" || payload.common_name !== serviceId || payload.email) return new Response(null, { status: 403 });
			} catch {
				return new Response(null, { status: 403 });
			}
			const mailboxes = [...new Set((env.EMAIL_ADDRESSES ?? []).map(address => address.trim().toLowerCase()).filter(Boolean))];
			return createScopedMcp({
				mailboxes,
				list: (mailbox, page) => getMailboxStub(env, mailbox).getEmails({ folder: Folders.INBOX, limit: 10, page }),
				read: (mailbox, id) => getMailboxStub(env, mailbox).getEmail(id),
				draft: (mailbox, original, body) => saveClientReplyDraft(env, mailbox, original, body),
				allowMailbox: (mailbox) => hasMcpGrant(env, mailbox, request.headers.get("X-Inbox-MCP-Mailbox-Code")),
			}, () => true)(request);
		}

		if (!import.meta.env.DEV) {
			const { POLICY_AUD, TEAM_DOMAIN, ACCESS_OPERATOR_EMAIL } = env;
			const token = request.headers.get("cf-access-jwt-assertion");
			if (!POLICY_AUD || !TEAM_DOMAIN || !ACCESS_OPERATOR_EMAIL || !token) {
				return new Response("Cloudflare Access authorization required", { status: 403 });
			}
			try {
				const { issuer, certsUrl } = getAccessUrls(TEAM_DOMAIN);
				const { payload } = await jwtVerify(token, createRemoteJWKSet(certsUrl), {
					issuer,
					audience: POLICY_AUD,
					requiredClaims: ["exp", "email"],
				});
				if (typeof payload.email !== "string" || payload.email.toLowerCase() !== ACCESS_OPERATOR_EMAIL.trim().toLowerCase()) {
					return new Response("Cloudflare Access identity denied", { status: 403 });
				}
			} catch {
				return new Response("Invalid or expired Cloudflare Access token", { status: 403 });
			}
		}
		return app.fetch(request, env, ctx);
	},
	async email(
		event: ForwardableEmailMessage,
		env: Env,
	) {
		try {
			await receiveEmail(event, env);
		} catch (e) {
			console.error("Failed to process incoming email:", (e as Error).message, (e as Error).stack);
			// Re-throw so Cloudflare's email routing can retry delivery or bounce the message.
			// Swallowing the error would silently drop the email.
			throw e;
		}
	},
};
