export type ForwardResult = {
	status: "submitted" | "rejected" | "unknown";
	duplicate?: boolean;
	cleanupFailed?: boolean;
};

type Submission = { status: ForwardResult["status"]; messageId?: string };
type ForwardSteps = {
	claim(): Promise<{ existing?: ForwardResult["status"] | "started" }>;
	send(): Promise<Submission>;
	record(outcome: ForwardResult["status"]): Promise<void>;
	saveSent(messageId?: string): Promise<void>;
	trash(): Promise<void>;
};

export async function forwardOnce(steps: ForwardSteps, moveOriginal: boolean): Promise<ForwardResult> {
	const { existing } = await steps.claim();
	if (existing) return { status: existing === "started" ? "unknown" : existing, duplicate: true };

	let result: Submission;
	try {
		result = await steps.send();
	} catch {
		result = { status: "unknown" };
	}

	try {
		await steps.record(result.status);
		if (result.status !== "submitted") return { status: result.status };
		await steps.saveSent(result.messageId);
		if (moveOriginal) await steps.trash();
		return { status: "submitted" };
	} catch {
		return result.status === "submitted" ? { status: "submitted", cleanupFailed: true } : { status: result.status };
	}
}
