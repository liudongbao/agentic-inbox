import { useInboxLocale } from "~/lib/inbox-locale";
import { useMailDisplay } from "~/lib/mail-display";
export default function MailboxIdentityControl() {
 const {t}=useInboxLocale();const {mailboxIdentity,setMailboxIdentity}=useMailDisplay();
 return <label className="grid min-w-0 gap-1 text-sm">{t("Mailbox identity", "邮箱身份显示")}
  <select aria-label={t("Mailbox identity", "邮箱身份显示")} className="min-h-9 max-w-full rounded-md border border-kumo-line bg-kumo-base px-2" value={mailboxIdentity} onChange={event=>setMailboxIdentity(event.target.value)}>
   <option value="address">{t("Address only", "仅邮箱地址")}</option>
   <option value="name">{t("Name only", "仅邮箱名称")}</option>
   <option value="both">{t("Name and address", "名称＋地址")}</option>
  </select>
 </label>;
}
