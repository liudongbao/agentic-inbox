import assert from "node:assert/strict";
import { test, mock } from "node:test";
import { unzipSync, strFromU8 } from "fflate";
import api from "./app/services/api";
import { downloadAcrossMailboxes } from "./app/lib/mailbox-batch";
import { searchMailbox } from "./app/queries/search";

test("unfiltered search includes every folder while inbox search remains scoped", async () => {
 const types=["inbox","sent","draft","archive","trash","spam","work"];
 const samples=types.map(folder_id=>({id:folder_id,folder_id,subject:folder_id,sender:"a@example.net",recipient:"b@example.com",date:"2026-12-01T00:00:00Z",read:false,starred:false}));
 const call=mock.method(api,"searchEmails",async(_box:string,params:Record<string,string>)=>{const emails=samples.filter(row=>!params.folder||row.folder_id===params.folder);return {emails,totalCount:emails.length};});
 try {
  const all=await searchMailbox("b@example.com","",1,25);
  assert.deepEqual(all.results.map(row=>row.folder_id),types);
  assert.equal(call.mock.calls[0].arguments[1].folder,undefined);
  assert.equal((await searchMailbox("b@example.com","in:inbox",1,25)).totalCount,1);
 }finally{call.mock.restore();}
});

test("one ZIP keeps identical IDs/names in different mailboxes separate and preserves attachment bytes", async () => {
 let saved:Blob|undefined,clicks=0;
 const originalDocument=Object.getOwnPropertyDescriptor(globalThis,"document");
 Object.defineProperty(globalThis,"document",{configurable:true,value:{createElement:()=>({click:()=>clicks++,remove:()=>{}}),body:{appendChild:()=>{}}}});
 mock.method(URL,"createObjectURL",(blob:Blob)=>{saved=blob;return "blob:test";});
 mock.method(globalThis,"setTimeout",()=>0);
 mock.method(api,"getEmail",async(mailboxId:string)=>({id:"same",subject:"Same",sender:"sender@example.net",recipient:mailboxId,date:"2026-12-01T00:00:00Z",read:false,starred:false,attachments:[{id:"file",filename:"proof.txt",mimetype:"text/plain",size:3}]}));
 mock.method(api,"getAttachment",async(mailboxId:string)=>new Blob([mailboxId.startsWith("a@")?new Uint8Array([0,255,1]):new Uint8Array([2,128,3])]));
 try {
  await downloadAcrossMailboxes([{mailboxId:"a@example.com",id:"same"},{mailboxId:"b@example.com",id:"same"}],false,"too big");
  assert.equal(clicks,1);const archive=unzipSync(new Uint8Array(await saved!.arrayBuffer()));
  assert.deepEqual([...archive["a@example.com/1-Same/attachments/1-proof.txt"]],[0,255,1]);
  assert.deepEqual([...archive["b@example.com/2-Same/attachments/1-proof.txt"]],[2,128,3]);
  await downloadAcrossMailboxes([{mailboxId:"a@example.com",id:"same"}],true,"too big");
  const eml=unzipSync(new Uint8Array(await saved!.arrayBuffer()));
  assert.match(strFromU8(Object.values(eml)[0]),/Content-Type: multipart\/mixed/i);
  mock.method(api,"getAttachment",async()=>new Blob([new Uint8Array(17*1024*1024)]));
  await assert.rejects(()=>downloadAcrossMailboxes([{mailboxId:"a@example.com",id:"same"},{mailboxId:"b@example.com",id:"same"}],false,"too big"),/too big/);
  assert.equal(clicks,2);
 } finally {mock.restoreAll();if(originalDocument)Object.defineProperty(globalThis,"document",originalDocument);else Reflect.deleteProperty(globalThis,"document");}
});
