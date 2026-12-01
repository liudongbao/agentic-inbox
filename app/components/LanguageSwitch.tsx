// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
import { Button, Tooltip } from "@cloudflare/kumo";
import { useInboxLanguageControl } from "~/lib/inbox-locale";
export default function LanguageSwitch() {
  const { t, toggle } = useInboxLanguageControl();
  const hint = t("Switch to Simplified Chinese", "切换到英文");
  return <Tooltip content={hint} asChild><Button type="button" variant="ghost" size="sm" onClick={toggle} aria-label={hint}>{t("简体中文", "English")}</Button></Tooltip>;
}
