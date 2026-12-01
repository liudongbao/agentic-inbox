import { useInboxLocale } from "~/lib/inbox-locale";
import { useMailDisplay } from "~/lib/mail-display";
export default function MailboxIdentityControl({
  compact = false,
}: {
  compact?: boolean;
}) {
  const { t } = useInboxLocale();
  const { mailboxIdentity, setMailboxIdentity } = useMailDisplay();
  return (
    <label
      className={
        compact
          ? "flex min-w-0 items-center gap-1 text-sm"
          : "grid min-w-0 gap-1 text-sm"
      }
    >
      <span className={compact ? "sr-only" : ""}>
        {t("Mailbox identity", "邮箱身份显示")}
      </span>
      <select
        title={t(
          "Mailbox names come from Settings; missing names use the address.",
          "邮箱名称来自邮箱设置；未设置时显示完整地址。",
        )}
        aria-label={t("Mailbox identity", "邮箱身份显示")}
        className="min-h-9 max-w-full rounded-md border border-kumo-line bg-kumo-base px-2"
        value={mailboxIdentity}
        onChange={(event) => setMailboxIdentity(event.target.value)}
      >
        <option value="address">{t("Address only", "仅邮箱地址")}</option>
        <option value="name">{t("Name only", "仅邮箱名称")}</option>
        <option value="both">{t("Name and address", "名称＋地址")}</option>
      </select>
    </label>
  );
}
