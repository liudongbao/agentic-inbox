import { useDefinitionBatch } from "./DefinitionBatch";
import { useQueryClient } from "@tanstack/react-query";
// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
import { Button, Input } from "@cloudflare/kumo";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useInboxLocale } from "~/lib/inbox-locale";
import {
  useChangeReplyTemplate,
  useReplyTemplates,
} from "~/queries/support-workflow";

export default function ReplyTemplateSettings({
  mailboxId,
}: {
  mailboxId: string;
}) {
  const { t } = useInboxLocale();
  const query = useReplyTemplates(mailboxId);
  const mutation = useChangeReplyTemplate(mailboxId);
  const client = useQueryClient();
  const batch = useDefinitionBatch(
    mailboxId,
    "templates",
    query.data ?? [],
    () =>
      client.invalidateQueries(
        { queryKey: ["reply-templates", mailboxId] },
        { throwOnError: true },
      ),
    mutation.isPending,
    (ids) => {
      if (ids.includes(id)) {
        setId("");
        setName("");
        setBody("");
        newId.current = null;
      }
      client.setQueryData<NonNullable<typeof query.data>>(
        ["reply-templates", mailboxId],
        (old) => old?.filter((item) => !ids.includes(item.id)),
      );
    },
  );

  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const newId = useRef<string | null>(null);
  const reset = () => {
    setId("");
    setName("");
    setBody("");
    newId.current = null;
    mutation.reset();
  };
  useEffect(() => {
    if (
      id &&
      query.isSuccess &&
      !mutation.isPending &&
      !query.data.some((item) => item.id === id)
    ) {
      setId("");
      setName("");
      setBody("");
      newId.current = null;
    }
  }, [id, query.data, query.isSuccess, mutation.isPending]);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (batch.locked) return;
    mutation.mutate(
      {
        save: { id: id || (newId.current ??= crypto.randomUUID()), name, body },
      },
      { onSuccess: reset },
    );
  };
  return (
    <section className="space-y-4 rounded-lg border border-kumo-line bg-kumo-base p-4">
      <h2 className="font-medium">{t("Reply templates", "常用回复模板")}</h2>
      {query.isError && (
        <p role="alert">
          {t("Templates could not be loaded.", "无法加载回复模板。")}
        </p>
      )}
      {batch.toolbar}
      {(query.data ?? []).length > 0 && (
        <ul className="space-y-2">
          {query.data!.map((item) => (
            <li
              key={item.id}
              className="flex min-w-0 items-center justify-between gap-2"
            >
              {batch.checkbox(item)}
              <span className="min-w-0 flex-1 break-words text-sm">
                {item.name}
              </span>
              <Button title={t("Load this item into its editor so you can change and save it.", "将此项载入编辑框，修改后再保存。")}
                type="button"
                size="sm"
                disabled={mutation.isPending || batch.locked}
                variant="secondary"
                onClick={() => {
                  setId(item.id);
                  setName(item.name);
                  setBody(item.body);
                  mutation.reset();
                }}
              >
                {t("Edit", "编辑")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit} className="space-y-3">
        <fieldset disabled={batch.locked} className="contents">
          <Input
            label={t("Template name", "模板名称")}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            required
          />
          <label className="grid gap-1 text-sm">
            {t("Template text", "模板正文")}
            <textarea
              rows={4}
              className="w-full rounded-md border border-kumo-line bg-kumo-base p-2"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              maxLength={8000}
              required
            />
          </label>
          {mutation.isError && (
            <p role="alert" className="text-sm text-kumo-danger">
              {t("The template could not be updated.", "无法更新模板。")}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button title={t("Save the current edits in this mailbox; this does not send mail.", "保存当前邮箱的编辑内容，不发送邮件。")}
              type="submit"
              size="sm"
              variant="primary"
              loading={mutation.isPending}
              disabled={batch.locked || !name.trim() || !body.trim()}
            >
              {t("Save template", "保存模板")}
            </Button>
            {id && (
              <>
                <Button title={t("Close this dialog or edit without confirming a new action.", "关闭当前弹窗或编辑，不确认新的操作。")}
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={reset}
                  disabled={mutation.isPending || batch.locked}
                >
                  {t("Cancel edit", "取消编辑")}
                </Button>
                <Button title={t("Remove this saved template; existing messages and drafts remain.", "删除此模板，已有邮件和草稿保留。")}
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    if (
                      window.confirm(
                        t("Delete this reply template?", "删除这个回复模板？"),
                      )
                    )
                      mutation.mutate({ delete: id }, { onSuccess: reset });
                  }}
                  disabled={mutation.isPending || batch.locked}
                >
                  {t("Delete template", "删除模板")}
                </Button>
              </>
            )}
          </div>
        </fieldset>
      </form>
    </section>
  );
}
