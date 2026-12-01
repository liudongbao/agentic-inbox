// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
export type ParsedAddress = { email: string; name: string };
/** Display parsing only: never use this to authorize a sender or broaden a send envelope. */
export function parseAddressList(value: string | null | undefined): ParsedAddress[] {
 const parts:string[]=[];let part="", quoted=false, escaped=false, angled=0;
 for (const char of value ?? "") {
  if(escaped){part+=char;escaped=false;continue;}
  if(char==="\\"&&quoted){part+=char;escaped=true;continue;}
  if(char==='"')quoted=!quoted;
  if(!quoted){if(char==="<")angled++;if(char===">")angled=Math.max(0,angled-1);}
  if(!quoted&&!angled&&(char===","||char===";")){parts.push(part);part="";}else part+=char;
 }
 parts.push(part);
 const seen=new Set<string>();const result:ParsedAddress[]=[];
 for(const raw of parts){
  const text=raw.trim();if(!text)continue;
  const match=/^(.*?)<([^<>]+)>$/.exec(text);
  const email=(match?.[2]??text).trim();const key=email.toLowerCase();
  if(seen.has(key))continue;seen.add(key);
  result.push({email,name:(match?.[1]??"").trim().replace(/^"|"$/g,"")});
 }
 return result;
}
export const addressList=(value:string | null | undefined)=>parseAddressList(value).map(item=>item.email).join(", ");
export function correspondenceAddresses(email:{ sender:string; recipient:string; folder_id?:string|null; direction?: string|null; participants?:string }, mailbox?:string, folder?:string) {
 const context=folder??email.folder_id;
 if(context==="sent"||context==="draft"||email.direction==="outgoing"||(email.direction==null&&mailbox&&addressList(email.sender).toLowerCase()===mailbox.toLowerCase()))return addressList(email.recipient);
 const all=parseAddressList(email.participants||email.sender);
 const external=mailbox?all.filter(item=>item.email.toLowerCase()!==mailbox.toLowerCase()):all;
 return (external.length?external:all).map(item=>item.email).join(", ");
}

export function mailboxDisplayName(mailbox:{ email:string; name?:string|null; settings?:{fromName?:string|null} }) {
 return mailbox.settings?.fromName?.trim() || mailbox.name?.trim() || mailbox.email;
}
