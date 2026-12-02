import { getMailboxStub } from "./lib/email-helpers";
import type { Env } from "./types";

const accessStoreName = "mcp-operator-grant";
const accessLifetime = 60 * 60 * 1000;

export function mcpEnabled(env: Env) {
	return !!(env.MCP_ACCESS_AUD && env.MCP_ACCESS_AUD !== env.POLICY_AUD && env.MCP_ACCESS_SERVICE_ID && env.TEAM_DOMAIN);
}

const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
const hashGrant = async (code: string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code))));

export async function issueMcpGrant(env: Env, mailbox: string) {
	const code = hex(crypto.getRandomValues(new Uint8Array(32)));
	const expiresAt = Date.now() + accessLifetime;
	await getMailboxStub(env, accessStoreName).issueMcpGrant({ mailbox, digest: await hashGrant(code), expiresAt });
	return { code, expiresAt };
}

export async function hasMcpGrant(env: Env, mailbox: string, code: string | null) {
	if (!code || !/^[a-f0-9]{64}$/.test(code)) return false;
	return getMailboxStub(env, accessStoreName).hasMcpGrant(mailbox, await hashGrant(code));
}
