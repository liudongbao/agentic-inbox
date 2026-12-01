// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
export type BatchIdentity = { mailboxId: string; id: string };
export const batchKey = (item: BatchIdentity) => JSON.stringify([item.mailboxId, item.id]);

/** Pass the selection-time revision through unchanged; never refresh it before writing. */
export async function applyFollowupSnapshot<T>(snapshot: { revision: string | null } | undefined, write: (revision: string | null) => Promise<T>) {
	if (!snapshot) throw new Error("support_snapshot_unavailable");
	return write(snapshot.revision);
}

/** One attempt per item. A failed item is never retried implicitly. */
export async function runBatchItems<T>(items: readonly T[], apply: (item: T) => Promise<unknown>, concurrency = 4) {
	const succeeded: T[] = [];
	const failed: { item: T; error: unknown }[] = [];
	let next = 0;
	await Promise.all(Array.from({ length: Math.min(Math.max(1, concurrency), items.length) }, async () => {
		while (next < items.length) {
			const item = items[next++];
			try { await apply(item); succeeded.push(item); }
			catch (error) { failed.push({ item, error }); }
		}
	}));
	return { succeeded, failed };
}

/** Fail closed if a paginated preview is incomplete, changes count or exceeds its bound. */
export async function collectBatch<T extends { id: string }>(
	getPage: (page: number) => Promise<{ emails: T[]; totalCount: number }>, limit = 200, signal?: AbortSignal,
) {
	const result: T[] = [];
	const seen = new Set<string>();
	let count: number | undefined;
	for (let page = 1; page <= limit + 1; page++) {
		signal?.throwIfAborted();
		const data = await getPage(page);
		signal?.throwIfAborted();
		if (!Number.isSafeInteger(data.totalCount) || data.totalCount < 0 || data.totalCount > limit ||
			(count !== undefined && count !== data.totalCount)) throw new Error("batch_preview_changed_or_too_large");
		count = data.totalCount;
		for (const email of data.emails) {
			if (seen.has(email.id)) throw new Error("batch_preview_changed");
			seen.add(email.id); result.push(email);
		}
		if (result.length === count) return result;
		if (!data.emails.length || result.length > count) break;
	}
	throw new Error("batch_preview_incomplete");
}
