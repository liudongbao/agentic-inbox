// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
export type SupportState = "pending" | "waiting" | "done";

export type ReplyTemplate = {
	id: string;
	name: string;
	body: string;
};
