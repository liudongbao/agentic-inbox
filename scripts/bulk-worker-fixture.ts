// Local Workerd regression only; no remote bindings, sending or customer data.
import assert from "node:assert/strict";
import { MailboxDO } from "../workers/durableObject/index";
import { saveClientReplyDraft } from "../workers/draft-pilot";
import { hasMcpGrant, issueMcpGrant } from "../workers/mcp-access";
import { Hono } from "hono";
import { requireActiveMailbox, type MailboxContext } from "../workers/lib/mailbox";
import { handleBulkForward } from "../workers/routes/bulk-forward";
import { handleReplyEmail, handleForwardEmail } from "../workers/routes/reply-forward";
import type { Env } from "../workers/types";
export { MailboxDO };

export default {
	async fetch(_request: Request, env: { MAILBOX: DurableObjectNamespace<MailboxDO> }) {
		const mailbox = "contact@bulk.example";
		const stub = env.MAILBOX.get(env.MAILBOX.idFromName(crypto.randomUUID()));
		const claims = await Promise.all(Array.from({ length: 8 }, (_, index) => stub.claimScopedAiDraft("ai-test:" + index, 5)));
		assert.equal(claims.filter(claim => claim === "ok").length, 5);
		assert.equal(claims.filter(claim => claim === "limit").length, 3);
		const accepted = claims.indexOf("ok");
		assert.equal(await stub.claimScopedAiDraft("ai-test:" + accepted, 5), "duplicate");
		const rejected = claims.indexOf("limit");
		assert.equal(await stub.claimScopedAiDraft("ai-test:" + rejected, 6), "ok");

		const draftDomain = crypto.randomUUID() + ".example";
		const addresses = ["contact@" + draftDomain, "admin@" + draftDomain];
		const noAi = { MAILBOX: env.MAILBOX, EMAIL_ADDRESSES: addresses } as Env;
		const firstGrant = await issueMcpGrant(noAi, addresses[0]);
		assert.equal(await hasMcpGrant(noAi, addresses[0], null), false);
		assert.equal(await hasMcpGrant(noAi, addresses[0], firstGrant.code), true);
		assert.equal(await hasMcpGrant(noAi, addresses[1], firstGrant.code), false);
		const secondGrant = await issueMcpGrant(noAi, addresses[1]);
		assert.equal(await hasMcpGrant(noAi, addresses[0], firstGrant.code), false);
		assert.equal(await hasMcpGrant(noAi, addresses[1], secondGrant.code), true);
		const forwardStore = env.MAILBOX.get(env.MAILBOX.idFromName(crypto.randomUUID()));
		const forwardId = crypto.randomUUID();
		const attachmentId = crypto.randomUUID();
		const bytes = new Uint8Array([0, 35, 150, 255]);
		await forwardStore.createEmail("inbox", { id: forwardId, subject: "Binary fixture", sender: "sender@example.net", recipient: mailbox, date: "2026-12-01T01:00:00Z", body: "Sample" }, [{
			id: attachmentId, email_id: forwardId, filename: "sample.pdf", mimetype: "application/pdf", disposition: "attachment", content_id: null, size: 4,
		}]);
		const sent = { calls: 0 };
		const storage = new Map<string, Uint8Array>([[`attachments/${forwardId}/${attachmentId}/sample.pdf`, bytes]]);
		const transport = new Hono<MailboxContext>();
		transport.use("*", async (c, next) => { c.set("mailboxStub", forwardStore); await next(); });
		transport.post("/forward/:mailboxId/:id", requireActiveMailbox, handleBulkForward);
		const forwardEnv = {
			...noAi, EMAIL_ADDRESSES: [mailbox],
			BUCKET: {
				get: async (key: string) => { const value = storage.get(key); return value ? { size: value.length, arrayBuffer: async () => value.slice().buffer } : null; },
				put: async (key: string, value: Uint8Array) => storage.set(key, value.slice()),
			},
			EMAIL: { send: async (request: { from: string; to: string; attachments: { content: Uint8Array }[] }) => {
				sent.calls++;
				assert.equal(request.from, mailbox);
				assert.equal(request.to, "owner@example.net");
				assert.deepEqual(request.attachments[0].content, bytes);
				return { messageId: "submitted@example.com" };
			} },
		} as unknown as Env;
		const submit = (origin = "https://inbox.example") => transport.request(
			`https://inbox.example/forward/${encodeURIComponent(mailbox)}/${forwardId}`,
			{ method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ to: "owner@example.net", trashOriginal: true }) },
			forwardEnv,
		);
		assert.equal((await submit("https://other.example")).status, 403);
		assert.deepEqual(await (await submit()).json(), { status: "submitted" });
		assert.deepEqual(await (await submit()).json(), { status: "submitted", duplicate: true });
		assert.equal(sent.calls, 1);
		assert.equal((await forwardStore.getEmail(forwardId))?.folder_id, "trash");
		assert.equal(await forwardStore.countEmails({ folder: "sent" }), 1);
		await forwardStore.deleteEmail(forwardId, "trash");
		assert.deepEqual(await (await submit()).json(), { status: "submitted", duplicate: true });
		assert.equal(sent.calls, 1);

		for (const scenario of ["latest", "explicit", "during-send", "after-send", "older", "failure", "forward"]) {
			const replyStore = env.MAILBOX.get(env.MAILBOX.idFromName(crypto.randomUUID()));
			const thread = crypto.randomUUID();
			const sender = "sender@example.net";
			const inbound = (id: string) => replyStore.createEmail("inbox", {
				id, subject: "Customer question", sender, recipient: mailbox,
				date: "2026-12-01T01:00:00Z", body: "Synthetic", thread_id: thread, message_id: id + "@example.net",
			}, []);
			await inbound("original");
			if (scenario === "explicit") assert.equal(await replyStore.setSupportState(mailbox, "original", "pending", "original"), "saved");
			if (scenario === "older") await inbound("newer");
			const reply = new Hono<MailboxContext>();
			reply.use("*", async (c, next) => { c.set("mailboxStub", replyStore); await next(); });
			reply.post("/:mailboxId/:id", scenario === "forward" ? handleForwardEmail : handleReplyEmail);
			const replyEnv = {
				...noAi, EMAIL_ADDRESSES: [mailbox],
				EMAIL: { send: async () => {
					assert.equal((await replyStore.getEmail("original"))?.read, false);
					if (scenario === "during-send") await inbound("newer");
					if (scenario === "failure") throw Object.assign(new Error("Rejected"), { code: "E_RECIPIENT_NOT_ALLOWED" });
					return { messageId: "reply@example.net" };
				} },
			} as unknown as Env;
			const result = await reply.request("https://inbox.example/" + encodeURIComponent(mailbox) + "/original", {
				method: "POST", headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ to: sender, from: mailbox, subject: "Re: Customer question", text: "Synthetic reply" }),
			}, replyEnv);
			assert.equal(result.status, scenario === "failure" ? 502 : 202, scenario + ": " + await result.text());
			const handled = ["latest", "explicit", "after-send"].includes(scenario);
			assert.equal((await replyStore.getSupportQueue(mailbox, handled ? "done" : "pending")).totalCount, 1, scenario);
			assert.equal(Boolean((await replyStore.getEmail("original"))?.read), handled, scenario);
			if (scenario === "after-send") {
				await inbound("newer");
				assert.equal((await replyStore.getSupportQueue(mailbox, "pending")).totalCount, 1, scenario);
				assert.equal((await replyStore.getSupportQueue(mailbox, "done")).totalCount, 0, scenario);
			}
			if (["during-send", "after-send", "older"].includes(scenario)) {
				assert.equal(Boolean((await replyStore.getEmail("newer"))?.read), false, scenario);
			}
		}

		for (const address of addresses) {
			const draftStore = env.MAILBOX.get(env.MAILBOX.idFromName(address));
			const sourceId = crypto.randomUUID();
			const threadId = crypto.randomUUID();
			await draftStore.createEmail("inbox", {
				id: sourceId, subject: "Synthetic client-draft original", sender: "sender@example.net", recipient: address,
				date: "2026-12-01T01:00:00Z", body: "Synthetic", thread_id: threadId, message_id: "original@example.net",
			}, []);
			const original = await draftStore.getEmail(sourceId);
			assert.ok(original);
			const saved = await saveClientReplyDraft(noAi, address, original, "<script>reply</script>\n正文");
			const draft = await draftStore.getEmail(saved.draftId);
			assert.equal(draft?.recipient, "sender@example.net");
			assert.equal(draft?.in_reply_to, sourceId);
			assert.equal(draft?.thread_id, threadId);
			assert.equal(draft?.folder_id, "draft");
			assert.deepEqual(JSON.parse(draft?.email_references ?? "null"), ["original@example.net"]);
			assert.match(draft?.body ?? "", /&lt;script&gt;/);
			assert.equal(await draftStore.countEmails({ folder: "sent" }), 0);
			assert.equal((await draftStore.getSupportQueue(address, "pending")).totalCount, 1);
			assert.equal(Boolean((await draftStore.getEmail(sourceId))?.read), false);
			await assert.rejects(saveClientReplyDraft(noAi, address, original, "Duplicate"), /duplicate/);
		}

		for (let index = 0; index < 100; index++) await stub.createEmail("inbox", {
			id: `message-${index}`, subject: `Fixture ${index}`, sender: "sender@example.net", recipient: mailbox,
			date: "2026-12-01T01:00:00Z", body: "Synthetic", thread_id: `thread-${index}`,
		}, []);
		const rows = await stub.searchEmails({ query: "", limit: 100, page: 1, supportMailboxId: mailbox });
		assert.equal(rows.length, 100);
		for (const row of rows) assert.equal((row as { support_revision: string }).support_revision, row.id);
		const queue = await stub.getSupportQueue(mailbox, "pending");
		assert.equal(queue.totalCount, 100);
		const old = queue.emails.find(row => row.id === "message-99")!;
		assert.ok(old);
		await stub.createEmail("inbox", { id: "new", subject: "New unseen inbound", sender: "sender@example.net", recipient: mailbox, date: "2026-12-01T02:00:00Z", body: "New", thread_id: "thread-99" }, []);
		assert.equal(await stub.setSupportState(mailbox, "message-99", "done", old.support_revision as string), "changed");
		const historical = await stub.searchEmails({ query: "", subject: "Fixture 99", supportMailboxId: mailbox });
		assert.equal(historical.length, 1);
		assert.equal((historical[0] as { support_revision: string }).support_revision, "new");
		const label = { id: "560cbedf-3444-4606-93ca-93d89a44e5b1", name: "Fixture" };
		await stub.putMailLabel(label); await stub.setEmailLabel("message-99", label.id, true);
		const labeled = await stub.listOrganizedMessages(label.id, 1, mailbox);
		assert.equal((labeled.emails[0] as { support_revision: string }).support_revision, "new");
		const preview = await stub.previewMailRule(mailbox, { id: label.id, domain: "example.net", subject: "Fixture 99", labelId: label.id, segment: null, enabled: false }, 1);
		assert.equal((preview.emails[0] as { support_revision: string }).support_revision, "new");
		await stub.createEmail("sent", { id: "identity-sent", subject: "Customer reply", sender: mailbox, recipient: "customer@example.net", date: "2026-12-01T03:00:00Z", body: "Reply" }, []);
		await stub.setEmailLabel("identity-sent", label.id, true);
		const sentLabel = (await stub.listOrganizedMessages(label.id, 1, mailbox)).emails.find(row => row.id === "identity-sent");
		assert.equal(sentLabel?.recipient, "customer@example.net");
		assert.equal(sentLabel?.folder_id, "sent");
		assert.equal(sentLabel?.direction, "outgoing");
		await stub.createEmail("inbox", { id: "self-inbound", subject: "Explicit incoming", sender: mailbox, recipient: "third@example.org", date: "2026-12-01T04:00:00Z", body: "Inbound" }, []);
		assert.equal((await stub.getEmails({ folder: "inbox" })).find(row => row.id === "self-inbound")?.direction, "incoming");
		assert.equal((await stub.searchEmails({ query: "", subject: "Explicit incoming" }))[0]?.direction, "incoming");
		assert.equal((await stub.getThreadedEmails({ folder: "inbox" })).find(row => row.id === "self-inbound")?.direction, "incoming");
		assert.equal((await stub.getSupportQueue(mailbox, "pending")).emails.find(row => row.id === "self-inbound")?.direction, "incoming");
		assert.equal(await stub.moveEmail("missing", "archive", true), false);
		assert.equal(await stub.moveEmail("message-0", "archive", true), true);
		assert.equal((await stub.getEmail("message-0"))?.folder_id, "archive");
		await stub.createEmail("draft", { id: "editable", subject: "Unsent", sender: mailbox, recipient: "sender@example.net", date: "2026-12-01T03:00:00Z", body: "Draft" }, []);
		for (const destination of ["archive", "trash", "inbox"]) {
			assert.equal(await stub.moveEmail("editable", destination, true), false);
			assert.equal((await stub.getEmail("editable"))?.folder_id, "draft");
		}
		assert.equal(await stub.moveEmail("editable", "trash"), true); // Existing dedicated draft action remains supported.

        await stub.createEmail('inbox',{id:'auto-json',subject:'System notice',sender:'robot@example.net',recipient:mailbox,date:'2026-12-01T05:00:00Z',body:'Synthetic',raw_headers:JSON.stringify([{key:'Auto-Submitted',value:'auto-replied'}])},[]);
        await stub.syncContacts();
        const contacts=await stub.listContacts({});
        assert.ok(contacts.contacts.some(c=>c.email==='sender@example.net'));
        assert.ok(!contacts.contacts.some(c=>c.email==='robot@example.net'));
        assert.ok(!contacts.contacts.some(c=>c.email===mailbox));
        assert.ok(contacts.contacts.some(c=>c.email==='customer@example.net'));
        assert.ok(!contacts.contacts.some(c=>c.email==='third@example.org'));
        const contact=contacts.contacts.find(c=>c.email==='customer@example.net')!;
        assert.equal(contact.outboundCount,1);
        assert.equal((await stub.contactHistory(contact.email,{})).emails[0].id,'identity-sent');
        assert.equal((await stub.saveContact({email:contact.email,notes:'Manual note',hidden:true},contact.revision)).ok,true);
        assert.equal((await stub.saveContact({email:contact.email,notes:'Stale'},contact.revision)).ok,false);
        const hidden=await stub.listContacts({view:'hidden'});assert.equal(hidden.contacts[0].notes,'Manual note');

        const bulkRule={id:'29d0d142-40f1-460a-b423-ae48e427d98b',domain:'example.net',subject:'',labelId:label.id,segment:null,enabled:true} as const;
        await stub.putMailRule(bulkRule);
        assert.equal(await stub.manageMailDefinition({kind:'labels',action:'delete',expected:label}),'referenced');
        assert.equal(await stub.manageMailDefinition({kind:'rules',action:'disable',expected:bulkRule}),'ok');
        assert.equal(await stub.manageMailDefinition({kind:'rules',action:'delete',expected:bulkRule}),'changed');
        assert.equal(await stub.manageMailDefinition({kind:'rules',action:'delete',expected:{...bulkRule,enabled:false}}),'ok');
        const template={id:'79811d74-7c04-48f1-ab02-00bad2b91386',name:'Fixture',body:'Synthetic'};
        await stub.putReplyTemplate(template);
        assert.equal(await stub.manageMailDefinition({kind:'templates',action:'delete',expected:{...template,body:'Stale'}}),'changed');
        assert.equal(await stub.manageMailDefinition({kind:'templates',action:'delete',expected:template}),'ok');
		return Response.json({ result: "PASS", replyScenarios: 7, protectedDraft: true, missingMove: false, normalMove: true, dedicatedDraftMove: true, searchRows: 100, queueCount: 100, staleWrite: "changed", historicalRevision: "new", labelRevision: "new", ruleRevision: "new" });
	},
};
