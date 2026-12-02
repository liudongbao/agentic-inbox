import { Button, Dialog } from "@cloudflare/kumo";
import { useInboxLocale } from "~/lib/inbox-locale";

export default function SignOutButton({ disabled = false }: { disabled?: boolean }) {
  const { t } = useInboxLocale();
  return (
    <Dialog.Root>
      <Dialog.Trigger render={<Button variant="ghost" size="sm" disabled={disabled} />}>
        {t("Sign out", "退出登录")}
      </Dialog.Trigger>
      <Dialog size="sm" className="p-5">
        <Dialog.Title className="font-semibold">{t("Sign out of Cloudflare Access?", "退出 Cloudflare Access？")}</Dialog.Title>
        <Dialog.Description className="mt-2 text-sm">
          {t("This also ends your session in other apps protected by this Cloudflare Access account. Save any work you want to keep before signing out.", "退出也会结束此 Cloudflare Access 账号下其他受保护应用的会话。请先保存需要保留的内容。")}
        </Dialog.Description>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Dialog.Close render={<Button variant="secondary" />}>{t("Cancel", "取消")}</Dialog.Close>
          <a href="/cdn-cgi/access/logout" className="inline-flex min-h-9 items-center rounded-md bg-kumo-brand px-3 text-sm font-medium text-kumo-on-brand focus-visible:outline-2 focus-visible:outline-offset-2">
            {t("Confirm sign out", "确认退出")}
          </a>
        </div>
      </Dialog>
    </Dialog.Root>
  );
}
