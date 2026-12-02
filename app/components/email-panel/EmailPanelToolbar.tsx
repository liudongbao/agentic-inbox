// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { Button, Popover } from "@cloudflare/kumo";
import { useNarrowViewport } from "~/hooks/useNarrowViewport";
import { useInboxLocale } from "~/lib/inbox-locale";
import { useMailDisplay } from "~/lib/mail-display";
import type { Folder, Email } from "~/types";

interface EmailPanelToolbarProps {
	email: Email;
	isDraftFolder: boolean;
	isSending: boolean;
	moveToFolders: Folder[];
	onBack: () => void;
	onSendDraft: () => void;
	onEditDraft: () => void;
	onReply: () => void;
	onReplyAll: () => void;
	onForward: () => void;
	onToggleStar: () => void;
	onToggleRead: () => void;
	onMove: (folderId: string) => void;
	onViewSource: () => void;
	onPrint: () => void;
	onDelete: () => void;
}

export default function EmailPanelToolbar({
	email,
	isDraftFolder,
	isSending,
	moveToFolders,
	onBack,
	onSendDraft,
	onEditDraft,
	onReply,
	onReplyAll,
	onForward,
	onToggleStar,
	onToggleRead,
	onMove,
	onViewSource,
	onPrint,
	onDelete,
}: EmailPanelToolbarProps) {
  const { t, folderLabel } = useInboxLocale();
  const { readingPane } = useMailDisplay();
  const narrow = useNarrowViewport();
  const actions = [
    ...(!isDraftFolder ? [{ label: t("Reply all", "回复全部"), run: onReplyAll }] : []),
    { label: email.starred ? t("Remove star", "取消星标") : t("Add star", "加星标"), run: onToggleStar },
    { label: email.read ? t("Mark unread", "标为未读") : t("Mark read", "标为已读"), run: onToggleRead },
    { label: t("Print preview", "打印预览"), run: onPrint },
    { label: t("View message source", "查看原始邮件"), run: onViewSource },
  ];
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-kumo-line px-3 py-2 md:px-4"
      role="group" aria-label={t("Message actions", "邮件操作")}>
      {!narrow && readingPane !== "off" && (
        <Button variant="ghost" size="sm" onClick={onBack}>{t("Close reader", "关闭阅读窗")}</Button>
      )}
      {isDraftFolder ? (
        <>
          <Button variant="primary" loading={isSending} onClick={onSendDraft}>{t("Send", "发送")}</Button>
          <Button variant="secondary" onClick={onEditDraft}>{t("Edit draft", "编辑草稿")}</Button>
        </>
      ) : (
        <>
          <Button variant="primary" onClick={onReply} title={t("Draft a reply in the original conversation.", "在原会话中起草回复。")}>{t("Reply", "回复")}</Button>
          <Button variant="ghost" onClick={onForward} title={t("Prepare a forward and keep the original attachments.", "起草转发并保留原附件。")}>{t("Forward", "转发")}</Button>
        </>
      )}
      <Popover key={narrow ? "narrow" : "wide"}>
        <Popover.Trigger render={<Button variant="secondary" title={t("Show filing, print and other message actions.", "查看整理、打印及其他邮件操作。")} />}>
          {t("More actions", "更多操作")}
        </Popover.Trigger>
        <Popover.Content align="end" className="max-h-[70dvh] w-64 max-w-[calc(100vw-2rem)] overflow-y-auto p-3">
          <Popover.Title className="mb-2 font-semibold">{t("Message actions", "邮件操作")}</Popover.Title>
          <div className="grid gap-2">
            {actions.map(action => (
              <Popover.Close key={action.label} render={<Button onClick={action.run} />}>{action.label}</Popover.Close>
            ))}
            {moveToFolders.length > 0 && (
              <form className="grid gap-2" onSubmit={event => {
                event.preventDefault();
                const destination = new FormData(event.currentTarget).get("destination");
                if (moveToFolders.some(folder => folder.id === destination) && typeof destination === "string") onMove(destination);
              }}>
                <label className="grid gap-1 text-sm">
                  {t("Move to folder", "移到文件夹")}
                  <select name="destination" required className="min-h-11 w-full rounded border border-kumo-line bg-kumo-base px-2"
                    defaultValue="" title={t("Choose a folder, then select Move to apply.", "先选文件夹，再点击移动。")}>
                    <option value="" disabled>{t("Choose folder", "选择文件夹")}</option>
                    {moveToFolders.map(folder => <option key={folder.id} value={folder.id}>{folderLabel(folder.id, folder.name)}</option>)}
                  </select>
                </label>
                <Button type="submit">{t("Move", "移动")}</Button>
              </form>
            )}
            <Popover.Close render={<Button onClick={onDelete} title={t("Permanently deletes after confirmation. Cannot be restored.", "确认后永久删除，无法恢复。")} />}>
              {t("Permanently delete…", "永久删除…")}
            </Popover.Close>
          </div>
        </Popover.Content>
      </Popover>
    </div>
  );
}
