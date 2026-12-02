export type ForwardResult = {
	status: "submitted" | "rejected" | "unknown";
	duplicate?: boolean;
	cleanupFailed?: boolean;
};

type Submission = { status: ForwardResult["status"]; messageId?: string };
type ForwardSteps = {
	claim(): Promise<ForwardResult | undefined>;
	send(): Promise<Submission>;
	record(outcome: ForwardResult): Promise<void>;
	saveSent(messageId?: string): Promise<void>;
	trash(): Promise<void>;
};

export async function forwardOnce(steps: ForwardSteps, moveOriginal: boolean): Promise<ForwardResult> {
	const existing = await steps.claim();
	if (existing) return { ...existing, duplicate: true };

	let result: Submission;
	try {
		result = await steps.send();
	} catch {
		result = { status: "unknown" };
	}

	try {
		await steps.record(result.status === "submitted" ? { status: "submitted", cleanupFailed: true } : { status: result.status });
		if (result.status !== "submitted") return { status: result.status };
		await steps.saveSent(result.messageId);
		if (moveOriginal) await steps.trash();
		await steps.record({ status: "submitted" });
		return { status: "submitted" };
	} catch {
		return result.status === "submitted" ? { status: "submitted", cleanupFailed: true } : { status: result.status };
	}
}
