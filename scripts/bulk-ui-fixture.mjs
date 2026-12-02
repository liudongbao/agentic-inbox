import { DatabaseSync } from 'node:sqlite';
import { build } from 'esbuild';
await build({entryPoints:['workers/lib/contact-store.ts'],bundle:true,platform:'node',format:'esm',outfile:'.wrangler/contact-fixture.mjs'});
const {ContactStore,CONTACT_SCHEMA}=await import('../.wrangler/contact-fixture.mjs?'+Date.now());
await build({entryPoints:['workers/lib/email-helpers.ts'],bundle:true,platform:'node',format:'esm',outfile:'.wrangler/mailbox-list-fixture.mjs'});
const {listMailboxes}=await import('../.wrangler/mailbox-list-fixture.mjs?'+Date.now());
// Local synthetic browser acceptance only. Never deploy this Vite middleware.
// Run from the repository root: node scripts/bulk-ui-fixture.mjs
import { createServer } from "vite";
const addresses = Array.from({length:16},(_,i)=>`contact@site-${String(i+1).padStart(2,"0")}.example`);
addresses[12]='contact@a-very-long-business-domain.example';addresses[13]='submissions@another-long-service.example';
let failNameRead=false,armDefinitionRefreshFailure=false,definitionRefreshFailed=false,loseDefinitionResponse=false;
const mailboxSettings=new Map(addresses.map((box,i)=>[box,{fromName:i===0?'Support Team':i===1?'Administration':i===15?'':`Site ${i+1} inbox`} ]));
const mailboxBucket={list:async()=>({objects:addresses.map(a=>({key:`mailboxes/${a}.json`})),truncated:false}),get:async(key)=>{if(failNameRead&&key.includes(addresses[15]))throw Error('Synthetic name failure');return {json:async()=>mailboxSettings.get(key.slice('mailboxes/'.length,-'.json'.length))};}};
const mail = new Map(addresses.map((address,index)=>[address,index<2 ? [
 {id:"alpha",subject:`Alpha mailbox ${index+1}`,sender:"sender@example.net",recipient:address,folder_id:"inbox",thread_id:"alpha-thread",read:false,starred:false,attachments:[{id:"proof",filename:"proof.txt",mimetype:"text/plain",size:13}],body:"<p>Synthetic proof</p>"},
 {id:"beta",subject:`Beta mailbox ${index+1}`,sender:"other@example.net",recipient:address,folder_id:"inbox",thread_id:"beta-thread",read:false,starred:false,attachments:[],body:"<p>Synthetic proof</p>"},
 {id:"archived",subject:`Archived mailbox ${index+1}`,sender:"other@example.net",recipient:address,folder_id:"archive",thread_id:"old-thread",read:true,starred:false,attachments:[],body:"<p>Outside inbox scope</p>"},
 ...["sent","draft","trash","spam","work"].map(folder_id=>({id:folder_id,subject:`${folder_id} mailbox ${index+1}`,sender:["sent","draft"].includes(folder_id)?address:"sender@example.net",recipient:["sent","draft"].includes(folder_id)?"customer+long-reference@long-customer-business-domain.example":address,folder_id,thread_id:`${folder_id}-thread`,read:false,starred:false,attachments:[],body:"<p>All-folder fixture</p>"})),
].map(row=>({date:"2026-12-01T01:00:00Z",...row})):[]]));
const contactStores=new Map(addresses.map(box=>{
 const db=new DatabaseSync(':memory:');db.exec(CONTACT_SCHEMA);db.exec('CREATE TABLE emails(id TEXT PRIMARY KEY,sender TEXT,recipient TEXT,cc TEXT,bcc TEXT,date TEXT,folder_id TEXT,direction TEXT,subject TEXT,body TEXT,read INT,starred INT,thread_id TEXT,raw_headers TEXT)');
 const insert=db.prepare('INSERT INTO emails(id,sender,recipient,date,folder_id,direction,subject,body)VALUES(?,?,?,?,?,?,?,?)');
 for(const e of mail.get(box))insert.run(e.id,e.sender,e.recipient,e.date,e.folder_id,['sent','draft'].includes(e.folder_id)?'outgoing':'incoming',e.subject,e.body);
 const sql={exec(q,...args){return {toArray:()=>db.prepare(q).all(...args)};}};
 const store=new ContactStore(sql,fn=>{db.exec('BEGIN');try{const value=fn();db.exec('COMMIT');return value;}catch(e){db.exec('ROLLBACK');throw e;}});
 return [box,store];
}));
const support=new Map(),revisions=new Map(),labels=new Map(),rules=new Map(),templates=new Map(),assigned=new Map(),reminders=new Map();
const key=(box,id)=>JSON.stringify([box,id]);
support.set(key(addresses[0],"sent"),"waiting");
const body=async req=>{const parts=[];for await(const part of req)parts.push(part);return JSON.parse(Buffer.concat(parts).toString()||"{}");};
let rejectBeta=false;
const fixture={name:"synthetic-bulk-mail",configureServer(server){server.middlewares.use(async(req,res,next)=>{
 const url=new URL(req.url,"http://localhost"), path=url.pathname, method=req.method;
 const json=(value,status=200)=>{res.writeHead(status,{"Content-Type":"application/json"});res.end(JSON.stringify(value));};
 const ok=()=>{res.writeHead(204);res.end();};
 if(path==="/fixture/state")return json([...mail].map(([mailbox,emails])=>({mailbox,emails,support:[...support]})));
 if(path==="/fixture/control"&&method==="POST"){
  const value=await body(req);rejectBeta=!!value.rejectBeta;
  if('loseDefinitionResponse' in value)loseDefinitionResponse=!!value.loseDefinitionResponse;
  if('failNameRead' in value)failNameRead=!!value.failNameRead;
  if('definitionRefreshFailure' in value){armDefinitionRefreshFailure=!!value.definitionRefreshFailure;if(!armDefinitionRefreshFailure)definitionRefreshFailed=false;}
  if(value.newInbound){
   revisions.set(key(addresses[0],"alpha"),"new-inbound");
   if(!mail.get(addresses[0]).some(row=>row.id==="new-inbound"))mail.get(addresses[0]).push({...mail.get(addresses[0])[0],id:"new-inbound",subject:"Latest incoming outside the historical search",date:"2026-12-01T02:00:00Z",attachments:[]});
  }
  return ok();
 }
 if(!path.startsWith("/api/v1"))return next();
 if(path==="/api/v1/config")return json({domains:addresses.map(a=>a.split("@")[1]),emailAddresses:addresses,mcpEnabled:true,orderMailMailboxes:[addresses[0]]});
 if(path==="/api/v1/mcp-mailbox-access"&&method==="POST"){
  const {mailbox}=await body(req);
  if(!addresses.includes(mailbox))return json({},404);
  return json({code:"a".repeat(64),expiresAt:Date.now()+3600000},201);
 }
 if(path==="/api/v1/mailboxes")return json(await listMailboxes(mailboxBucket));
 const match=path.match(/^\/api\/v1\/mailboxes\/([^/]+)(?:\/(.*))?$/);
 if(!match)return json({},404);
 const box=decodeURIComponent(match[1]),sub=match[2]??"",emails=mail.get(box);
 if(!emails)return json({},404);
 if(sub==="order-mail"&&method==="GET"&&url.searchParams.get("orderId")==="fixture-order"){
  return json({orderId:"fixture-order",orderState:"paid",original:{status:"bounced",submittedAt:1796086800000,observedAt:1796086820000},resend:null,canResend:true,replacementKind:"zip"});
 }
 if(!sub){if(method==='PUT'){const {settings}=await body(req);mailboxSettings.set(box,settings);}return json({id:box,email:box,name:box,settings:mailboxSettings.get(box)});}
 if(sub.startsWith('contacts')){
  const store=contactStores.get(box);
  if(sub==='contacts/sync')return json(store.sync(addresses));
  if(sub==='contacts/history')return json(store.history(url.searchParams.get('email'),{page:Number(url.searchParams.get('page')??1),includeRemoved:url.searchParams.get('includeRemoved')==='1'}));
  if(sub==='contacts/collection'){const {enabled}=await body(req);return json(store.setCollect(enabled));}
  if(sub==='contacts/group'){const {contacts}=await body(req);return json(store.group(contacts));}
  if(sub==='contacts/import'){const {contacts}=await body(req);return json(store.import(contacts));}
  if(method==='PUT'){const {contact,revision}=await body(req);const value=store.save(contact,revision);return json(value,value.ok?200:409);}
  return json(store.list({query:url.searchParams.get('query')??'',view:url.searchParams.get('view')??'active',tag:url.searchParams.get('tag')??'',page:Number(url.searchParams.get('page')??1),limit:100}));
 }
 if(sub==="folders")return json(Object.entries({inbox:"Inbox",sent:"Sent",draft:"Drafts",archive:"Archive",trash:"Trash",spam:"Spam",work:"Work"}).map(([id,name])=>({id,name,unreadCount:emails.filter(e=>e.folder_id===id&&!e.read).length,pendingCount:emails.filter(e=>e.folder_id===id&&(support.get(key(box,e.id))??"pending")==="pending").length})));
 if(sub==='reply-templates'&&definitionRefreshFailed)return json({error:'Synthetic refresh failure'},503);
 if(sub==='reply-templates')return json([...(templates.get(box)?.values()??[])]);
 if(sub.startsWith('reply-templates/')){if(!templates.has(box))templates.set(box,new Map());const id=sub.split('/')[1];if(method==='PUT'){const value=await body(req);const item={...value,id};templates.get(box).set(id,item);return json(item);}if(method==='DELETE'){templates.get(box).delete(id);return ok();}}
 if(sub==='management'){
  const {kind,action,expected}=await body(req);const store=kind==='labels'?labels:kind==='rules'?rules:templates;
  const actual=store.get(box)?.get(expected.id);if(!actual)return json({status:'missing'});
  if(Object.keys(actual).some(k=>JSON.stringify(actual[k])!==JSON.stringify(expected[k])))return json({status:'changed'});
  if(kind==='labels'&&[...(rules.get(box)?.values()??[])].some(r=>r.labelId===expected.id))return json({status:'referenced'});
  if(action==='delete')store.get(box).delete(expected.id);else store.get(box).set(expected.id,{...actual,enabled:action==='enable'});
  if(armDefinitionRefreshFailure)definitionRefreshFailed=true;if(loseDefinitionResponse)return json({error:'Synthetic response lost after commit'},500);return json({status:'ok'});
 }
 if(sub==="organization"&&definitionRefreshFailed)return json({error:"Synthetic refresh failure"},503);
 if(sub==="organization")return json({labels:[...(labels.get(box)?.values()??[])],rules:[...(rules.get(box)?.values()??[])],businessDomains:[],personalDomains:[],customizedDomains:false});
 if(sub.startsWith("organization/labels/")||sub.startsWith("organization/rules/")){
  const store=sub.includes("/labels/")?labels:rules;
  if(!store.has(box))store.set(box,new Map());
  if(method==="PUT"){const value=await body(req);store.get(box).set(value.id,value);return json(value);}
  if(method==="DELETE"){store.get(box).delete(sub.split("/")[2]);return ok();}
 }
 const paged=rows=>{rows=rows.map(row=>({...row,support_revision:revisions.get(key(box,row.id))??row.id}));const size=Number(url.searchParams.get("limit")??25),page=Number(url.searchParams.get("page")??1);return {emails:rows.slice((page-1)*size,page*size),totalCount:rows.length};};
 if(sub==="support")return json(paged(emails.filter(e=>!["trash","draft","spam"].includes(e.folder_id)&&(support.get(key(box,e.id))??"pending")===url.searchParams.get("state"))));
 if(sub==="search"||sub==="emails")return json(paged(emails.filter(e=>
  (!url.searchParams.get("folder")||e.folder_id===url.searchParams.get("folder"))&&
  (!url.searchParams.has("is_read")||e.read===(url.searchParams.get("is_read")==="true"))&&
  (!url.searchParams.get("query")||e.subject.toLowerCase().includes(url.searchParams.get("query").toLowerCase()))&&
  (!url.searchParams.get("subject")||e.subject.toLowerCase().includes(url.searchParams.get("subject").toLowerCase())))));
 if(sub==="organization/messages")return json(paged(emails.filter(e=>url.searchParams.get("labelId")?assigned.get(key(box,e.id))?.has(url.searchParams.get("labelId")):reminders.has(key(box,e.id))).map(e=>({...e,dueAt:reminders.get(key(box,e.id))}))));
 if(sub==="organization/preview"){const rule=await body(req);return json(paged(emails.filter(e=>(!rule.subject||e.subject.includes(rule.subject))&&(!rule.domain||e.sender.endsWith("@"+rule.domain)))));}
 if(sub.startsWith("threads/"))return json(emails.filter(e=>e.thread_id===sub.split("/")[1]));
 const parts=sub.split("/"),email=emails.find(e=>e.id===decodeURIComponent(parts[1]??""));
 if(parts[0]!=="emails"||!email)return json({},404);
 if(parts[2]==="bulk-forward"&&method==="POST"){
  const {to,trashOriginal}=await body(req);
  if(email.folder_id==="draft"||typeof to!=="string")return json({error:"Invalid request"},409);
  if(email.id==="beta")return json({status:"unknown"});
  if(trashOriginal)email.folder_id="trash";
  return json({status:"submitted"});
 }
 const identity=key(box,email.id);
 if(parts[2]==="support"){
  const revision=revisions.get(identity)??email.id;
  if(method==="PUT"){const value=await body(req);if(value.revision!==revision)return json({error:"changed"},409);support.set(identity,value.state);return json({state:value.state});}
  return json({state:support.get(identity)??"pending",revision});
 }
 if(parts[2]==="organization"){
  if(parts[3]==="reminder"){const {dueAt}=await body(req);if(dueAt==null)reminders.delete(identity);else reminders.set(identity,dueAt);return ok();}
  if(parts[3]==="labels"){const {active}=await body(req);if(!assigned.has(identity))assigned.set(identity,new Set());const set=assigned.get(identity);if(active)set.add(parts[4]);else set.delete(parts[4]);return ok();}
  return json({labelIds:[...(assigned.get(identity)??[])],dueAt:reminders.get(identity)??null});
 }
 if(parts[2]==="attachments"){res.writeHead(200,{"Content-Type":"text/plain"});return res.end("fixture proof");}
 if(method==="PUT"||parts[2]==="move"){
  if(rejectBeta&&email.id==="beta")return json({error:"Synthetic rejection"},409);
  const value=await body(req);if(parts[2]==="move"&&value.protectDraft&&email.folder_id==="draft")return json({error:"Draft skipped"},400);if(parts[2]==="move")email.folder_id=value.folderId;else Object.assign(email,value);return json(email);
 }
 return json(email);
});}};
const server=await createServer({plugins:[fixture],cacheDir:"node_modules/.vite-bulk-fixture",resolve:{dedupe:["react","react-dom"]},optimizeDeps:{include:["react","react/jsx-runtime","react-dom/client","react-router","@cloudflare/kumo","@phosphor-icons/react","@tanstack/react-query","fflate","mimetext"]},server:{host:"127.0.0.1",port:Number(process.env.MAIL_UI_FIXTURE_PORT ?? 4198),strictPort:true}});
await server.listen();server.printUrls();
