import assert from "node:assert/strict";
import {test} from "node:test";
import {app} from "./workers/index";
import {orderMailServices} from "./workers/lib/order-mail-services";
const first="contact@site-a.example",second="delivery@site-b.example",third="contact@site-c.example";
test("one existing order service and additional sites stay isolated by exact mailbox",async()=>{
 const calls:string[]=[];
 const stub=(site:string)=>({lookup:async(id:string)=>{calls.push(site+":"+id);return {httpStatus:200,order:{orderId:id,orderState:"paid",original:{status:"submitted",submittedAt:null,observedAt:null},resend:null,canResend:false,email:"private@example.invalid",token:"private-token"}};},resend:async()=>({httpStatus:200,result:"submitted"})});
 const env:any={DOMAINS:"site-a.example,site-b.example,site-c.example",EMAIL_ADDRESSES:[first,second,third],
  ORDER_MAIL_MAILBOX:first,ORDER_MAIL_OPERATIONS:stub("a"),
  ORDER_MAIL_SITES:[{mailbox:second,binding:"ORDER_MAIL_SITE_1"}],ORDER_MAIL_SITE_1:stub("b"),
  BUCKET:{head:async()=>({})},MAILBOX:{idFromName:(id:string)=>id,get:()=>({})}};
 const get=async(mailbox:string)=>app.fetch(new Request("https://inbox.example/api/v1/mailboxes/"+mailbox+"/order-mail?orderId=ORDER_fixture"),env);
 assert.equal((await get(first)).status,200);
 assert.equal((await get(second)).status,200);
 assert.equal((await get(third)).status,404);
 assert.deepEqual(calls,["a:ORDER_fixture","b:ORDER_fixture"]);
 assert.deepEqual((await (await app.fetch(new Request("https://inbox.example/api/v1/config"),env)).json()).orderMailMailboxes,[first,second]);
 const request=(origin?:string)=>new Request("https://inbox.example/api/v1/mailboxes/"+second+"/order-mail",{method:"POST",headers:{"Content-Type":"application/json",...(origin?{Origin:origin}:{})},body:JSON.stringify({orderId:"ORDER_fixture"})});
 assert.equal((await app.fetch(request("https://other.example"),env)).status,403);
 assert.equal((await app.fetch(request(),env)).status,403);
 assert.equal((await app.fetch(request("https://inbox.example"),env)).status,200);
 env.EMAIL_ADDRESSES=[first];
 assert.equal((await get(second)).status,403);
});
test("broken or ambiguous additional site configuration preserves the first site and common config",async()=>{
 const ops={async lookup(orderId:string){return {httpStatus:200,order:{orderId,orderState:"paid",original:{status:"submitted",submittedAt:null,observedAt:null},resend:null,canResend:false,email:"private@example.invalid",token:"private-token"}};},async resend(){return {httpStatus:418,result:"submitted"};}};
 for (const configured of ["invalid-json",[{mailbox:second,binding:"PRIVATE_SECRET"}],[{mailbox:second,binding:"ORDER_MAIL_SITE_1"}],[{mailbox:first,binding:"ORDER_MAIL_SITE_1"}],[{mailbox:second,binding:"ORDER_MAIL_SITE_1"},{mailbox:third,binding:"ORDER_MAIL_SITE_1"}]]) {
  const env:any={DOMAINS:"site-a.example,site-b.example,site-c.example",EMAIL_ADDRESSES:[first,second,third],BUCKET:{head:async()=>({})},MAILBOX:{idFromName:(id:string)=>id,get:()=>({})},ORDER_MAIL_MAILBOX:first,ORDER_MAIL_OPERATIONS:ops,ORDER_MAIL_SITES:configured};
  if(Array.isArray(configured)&&configured.length===2)env.ORDER_MAIL_SITE_1=ops;
  assert.deepEqual([...orderMailServices(env).keys()],[first]);
  const config=await app.fetch(new Request("https://inbox.example/api/v1/config"),env);assert.equal(config.status,200);
  const result=await app.fetch(new Request("https://inbox.example/api/v1/mailboxes/"+first+"/order-mail?orderId=ORDER_fixture"),env);
  assert.equal(result.status,200);assert.doesNotMatch(await result.text(),/private-token|private@example/);
  const send=await app.fetch(new Request("https://inbox.example/api/v1/mailboxes/"+first+"/order-mail",{method:"POST",headers:{Origin:"https://inbox.example","Content-Type":"application/json"},body:JSON.stringify({orderId:"ORDER_fixture"})}),env);
  assert.equal(send.status,502);
 }
});
