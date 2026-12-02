import assert from "node:assert/strict";
import test from "node:test";
import { forwardOnce } from "./bulk-forward.ts";

function fixture(status = "submitted", cleanupFails = false) {
	let stored;
	let calls = 0;
	let moved = false;
	return {
		stats: () => ({ calls, moved }),
		steps: {
			claim: async () => {
				if (stored) return { existing: stored };
				stored = "started";
				return { existing: undefined };
			},
			send: async () => { calls++; return { status }; },
			record: async (outcome) => { stored = outcome; },
			saveSent: async () => {},
			trash: async () => { if (cleanupFails) throw Error("failed"); moved = true; },
		},
	};
}

test("an accepted original and destination are submitted once, even for concurrent confirms", async () => {
	const f = fixture();
	const results = await Promise.all([forwardOnce(f.steps, true), forwardOnce(f.steps, true)]);
	assert.equal(results.filter(item => item.status === "submitted" && !item.duplicate).length, 1);
	assert.deepEqual(f.stats(), { calls: 1, moved: true });
});

test("unknown and explicit rejection never move the original or silently send again", async () => {
	for (const status of ["unknown", "rejected"]) {
		const f = fixture(status);
		assert.equal((await forwardOnce(f.steps, true)).status, status);
		assert.deepEqual(await forwardOnce(f.steps, true), { status, duplicate: true });
		assert.deepEqual(f.stats(), { calls: 1, moved: false });
	}
});

test("cleanup failure is reported as a submitted forward and cannot cause a resend", async () => {
	const f = fixture("submitted", true);
	assert.deepEqual(await forwardOnce(f.steps, true), { status: "submitted", cleanupFailed: true });
	assert.deepEqual(await forwardOnce(f.steps, true), { status: "submitted", duplicate: true });
	assert.equal(f.stats().calls, 1);
});
