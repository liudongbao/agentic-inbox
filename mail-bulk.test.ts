import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { applyFollowupSnapshot, batchKey, collectBatch, runBatchItems } from "./app/lib/mail-bulk-core";

test("same message ID in separate mailboxes is never merged", () => {
 assert.notEqual(batchKey({mailboxId:"a@example.com", id:"same"}),batchKey({mailboxId:"b@example.com", id:"same"}));
});
test("bounded executor reports each failure and never retries it", async () => {
 let active=0, peak=0; const called:number[]=[];
 const result=await runBatchItems([1,2,3,4,5], async item=>{
  called.push(item); peak=Math.max(peak,++active);
  await new Promise(resolve=>setTimeout(resolve,2)); active--;
  if(item===2)throw Error("409 changed");
 },2);
 assert.equal(peak,2); assert.deepEqual(called.sort(),[1,2,3,4,5]);
 assert.deepEqual(result.failed.map(x=>x.item),[2]); assert.equal(result.succeeded.length,4);
});
test("collection walks all pages without silently including partial results", async () => {
 const pages:number[]=[];
 const rows=await collectBatch(async page=>{pages.push(page);return {emails:page===1?[{id:"a"},{id:"b"}]:[{id:"c"}],totalCount:3};},5);
 assert.deepEqual(pages,[1,2]); assert.equal(rows.length,3);
 await assert.rejects(()=>collectBatch(async()=>({emails:[{id:"a"}],totalCount:3}),5));
 await assert.rejects(()=>collectBatch(async()=>({emails:[{id:"a"}],totalCount:201}),200));
 await assert.rejects(()=>collectBatch(async page=>({emails:[{id:String(page)}],totalCount:page===1?2:3}),5));
});
test("changing preview scope aborts pagination instead of fetching obsolete pages", async () => {
 const controller=new AbortController();let calls=0;
 const getPage=async()=>{calls++;controller.abort();return {emails:[{id:"old"}],totalCount:2};};
 await assert.rejects(()=>collectBatch(getPage,200,controller.signal));
 assert.equal(calls,1);
 calls=0;
 await assert.rejects(()=>collectBatch(getPage,200,controller.signal));
 assert.equal(calls,0);
});
test("follow-up uses the original revision; missing snapshots and new inbound conflicts fail closed", async () => {
 const revisions: Array<string|null> = [];
 const write=async (revision:string|null)=>{revisions.push(revision);if(revision!=="new")throw Error("409 changed");};
 await assert.rejects(()=>applyFollowupSnapshot(undefined,write));
 assert.deepEqual(revisions,[]);
 await assert.rejects(()=>applyFollowupSnapshot({revision:"old"},write));
 assert.deepEqual(revisions,["old"]);
 await applyFollowupSnapshot({revision:"new"},write);
 assert.deepEqual(revisions,["old","new"]);
});

test("the displayed support row carries its original inbound revision across a later arrival", async () => {
 const source=readFileSync("workers/durableObject/index.ts","utf8");
 const template=source.match(/const supportThreadsSql = \(scope = ""\) => `([\s\S]*?)`;/)![1];
 const cte=new Function("scope",`return \`${template}\``)("") as string;
 assert.match(source,/folder_id, last_inbound_id AS support_revision\s+FROM support_queue/);
 const db=new DatabaseSync(":memory:");
 try {
  db.exec(`CREATE TABLE emails(id TEXT,subject TEXT,sender TEXT,recipient TEXT,date TEXT,read INT,starred INT,thread_id TEXT,folder_id TEXT,received_at TEXT,receive_sequence INT,direction TEXT);
   CREATE TABLE support_threads(thread_key TEXT,state TEXT,last_inbound_id TEXT,last_inbound_date TEXT,last_inbound_sequence INT);`);
  const insert=db.prepare("INSERT INTO emails VALUES (?, 'Help', 'sender@example.net', 'contact@example.com', ?, 0, 0, 'thread', 'inbox', ?, ?, 'incoming')");
  insert.run("old","2026-12-01T01:00:00Z","2026-12-01T01:00:00Z",1);
  const query=db.prepare(cte+" SELECT id,last_inbound_id AS support_revision FROM support_queue");
  const displayed=query.get({1:"contact@example.com"})!;
  insert.run("new","2026-12-01T02:00:00Z","2026-12-01T02:00:00Z",2);
  const current=query.get({1:"contact@example.com"})!;
  assert.equal(displayed.support_revision,"old");assert.equal(current.support_revision,"new");
  await assert.rejects(()=>applyFollowupSnapshot({revision:displayed.support_revision as string},async revision=>{if(revision!==current.support_revision)throw Error("409 changed");}));
 } finally {db.close();}
});
