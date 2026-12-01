import SelectHelp from "~/components/SelectHelp";
import { Select } from "@cloudflare/kumo";
import { useId } from "react";
import { useInboxLocale } from "~/lib/inbox-locale";
import { useMailDisplay } from "~/lib/mail-display";
export default function MailboxIdentityControl({
  compact = false,
}: {
  compact?: boolean;
}) {
  const { t } = useInboxLocale();
  const { mailboxIdentity, setMailboxIdentity } = useMailDisplay();
  const descriptionId = useId();
  const choices = [
    { value: "address", label: t("Address only", "仅邮箱地址") },
    { value: "name", label: t("Name only", "仅邮箱名称") },
    { value: "both", label: t("Name and address", "名称＋地址") },
  ];
  const hint = t(
    "Mailbox names come from Settings; missing names use the address.",
    "邮箱名称来自邮箱设置；未设置时显示完整地址。",
  );
  return (
    <div className="min-w-0" title={hint}>
      <SelectHelp text={t('Changes mailbox labels only, not sender identity. Names come from mailbox Settings; missing names use the full address. Preferences are saved in this browser.','只改变邮箱的展示，不改变发件身份；名称来自邮箱设置，未设置时显示完整地址。偏好保存在当前浏览器。')}> <Select
        className={compact ? undefined : "w-full"}
        size={compact ? "sm" : "base"}
        label={compact ? undefined : t("Mailbox identity", "邮箱身份显示")}
        aria-label={t("Mailbox identity", "邮箱身份显示")}
        aria-describedby={descriptionId}
        value={mailboxIdentity}
        onValueChange={(value) => {
          if (value) setMailboxIdentity(value);
        }}
        renderValue={(value) =>
          choices.find((item) => item.value === value)?.label ?? ""
        }
      >
        {choices.map((item) => (
          <Select.Option key={item.value} value={item.value}>
            {item.label}
          </Select.Option>
        ))}
      </Select> </SelectHelp>
      <span className="sr-only" id={descriptionId}>
        {hint}
      </span>
    </div>
  );
}
