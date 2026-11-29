import { app, receiveEmail } from "../workers/index";
import { createDraftPilot } from "../workers/draft-pilot";
import { getMailboxStub } from "../workers/lib/email-helpers";
import type { Env } from "../workers/types";
export { MailboxDO } from "../workers/durableObject";

type PilotEnv = Env & {
	MCP_PILOT_MAILBOX: string;
	MCP_PILOT_TOKEN: string;
	MCP_PILOT_OPERATOR_TOKEN: string;
	MCP_PILOT_ORIGINAL_SENDER: string;
	MCP_PILOT_OTHER_MAILBOX: string;
	MCP_PILOT_FAKE_MODEL?: boolean;
};

export default {
	async fetch(request: Request, env: PilotEnv, context: ExecutionContext) {
		const url = new URL(request.url);
		if (!["localhost", "127.0.0.1"].includes(url.hostname) ||
			!env.MCP_PILOT_OPERATOR_TOKEN || env.MCP_PILOT_OPERATOR_TOKEN === env.MCP_PILOT_TOKEN) {
			return new Response(null, { status: 404 });
		}
		const { MCP_PILOT_MAILBOX: mailbox, MCP_PILOT_OTHER_MAILBOX: other } = env;
		if (url.pathname === "/mcp") {
			const ai = env.MCP_PILOT_FAKE_MODEL
				? { run: async () => ({ response: "Thanks for your question. The link will be in the purchase email." }) } as unknown as Ai
				: env.AI;
			return createDraftPilot({ ...env, AI: ai }, mailbox, env.MCP_PILOT_TOKEN)(request);
		}
		if (request.headers.get("X-Pilot-Operator") !== env.MCP_PILOT_OPERATOR_TOKEN) {
			return new Response(null, { status: 403 });
		}
		if (url.pathname === "/seed" && request.method === "POST") {
			const mime = await request.text();
			if (!mime || mime.length > 8192) return new Response(null, { status: 400 });
			await env.BUCKET.put("mailboxes/" + mailbox + ".json", "{}");
			await env.BUCKET.put("mailboxes/" + other + ".json", "{}");
			const decoyId = crypto.randomUUID();
			await getMailboxStub(env, other).createEmail("inbox", {
				id: decoyId, subject: "Decoy only", sender: "decoy@example.invalid",
				recipient: other, body: "This synthetic data belongs to a different mailbox.", date: new Date().toISOString(),
			}, []);
			const raw = new Blob([mime]);
			await receiveEmail({
				to: mailbox, from: env.MCP_PILOT_ORIGINAL_SENDER, raw: raw.stream(), rawSize: raw.size,
				setReject: () => { throw new Error("Pilot seed rejected"); },
				forward: async () => { throw new Error("External transfer disabled"); },
			}, env);
			return Response.json({ decoyId });
		}
		// The acceptance worker does not expose the human email-send endpoints or bind a provider.
		const mailboxBase = "/api/v1/mailboxes/" + mailbox + "/";
		if (request.method !== "GET" || !url.pathname.startsWith(mailboxBase)) return new Response(null, { status: 404 });
		return app.fetch(request, env, context);
	},
};
