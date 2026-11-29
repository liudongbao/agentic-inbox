import { app, receiveEmail } from "../workers/index";
import { getMailboxStub } from "../workers/lib/email-helpers";
import type { Env } from "../workers/types";
export { MailboxDO } from "../workers/durableObject";

const mailbox = "contact@backup.example";
const sender = "test@example.net";
const mime = [
 "From: " + sender, "To: " + mailbox, "Subject: Restore an isolated test message",
 "Message-ID: <restore-fixture@example.net>", "MIME-Version: 1.0",
 'Content-Type: multipart/mixed; boundary="restore-proof"', "",
 "--restore-proof", "Content-Type: text/plain", "", "Release recovery fixture.",
 "--restore-proof", "Content-Type: application/octet-stream",
 'Content-Disposition: attachment; filename="restore.bin"',
 "Content-Transfer-Encoding: base64", "", "AP+AIAo=", "--restore-proof--", "",
].join("\r\n");

export default {
 async fetch(request: Request, env: Env, context: ExecutionContext) {
  const { hostname, pathname } = new URL(request.url);
  if (!["localhost", "127.0.0.1"].includes(hostname)) return new Response(null, { status: 404 });
  if (request.method === "POST" && pathname === "/seed") {
   await env.BUCKET.put("mailboxes/" + mailbox + ".json", "{}");
   const raw = new Blob([mime]);
   await receiveEmail({
    to: mailbox, from: sender, raw: raw.stream(), rawSize: raw.size,
    setReject: (reason) => { throw new Error(reason); },
    forward: () => { throw new Error("No remote sending"); },
   }, env);
   return new Response(null, { status: 204 });
  }
  if (request.method !== "GET" || pathname !== "/inspect") return new Response(null, { status: 404 });
  const stub = getMailboxStub(env, mailbox);
  const { id } = (await stub.getEmails({ folder: "inbox" }))[0] ?? {};
  if (!id) return new Response(null, { status: 404 });
  const message = await stub.getEmail(id);
  const attachment = message?.attachments[0];
  if (!message || !attachment) throw new Error("Fixture message or attachment missing");
  const path = "/api/v1/mailboxes/" + mailbox + "/emails/" + id + "/attachments/" + attachment.id;
  const downloaded = await app.fetch(new Request(new URL(path, request.url)), env, context);
  if (!downloaded.ok) throw new Error("Restored attachment unavailable");
  const folder = (await stub.getFolders()).find(({ id }) => id === "inbox");
  if (!folder) throw new Error("Restored inbox missing");
  return Response.json({
   id, subject: message.subject, body: message.body, thread: message.thread_id,
   messageId: message.message_id, unread: folder.unreadCount,
   attachment: { id: attachment.id, name: attachment.filename, bytes: [...new Uint8Array(await downloaded.arrayBuffer())] },
  });
 },
};
