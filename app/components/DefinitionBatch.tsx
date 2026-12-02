import { Button, Dialog } from "@cloudflare/kumo";
import { useEffect, useRef, useState } from "react";
import { useInboxLocale } from "~/lib/inbox-locale";
import { manageDefinition } from "~/services/api";
import type {
  Definition,
  DefinitionAction,
  DefinitionKind,
} from "../../shared/definition-bulk";

const title = (item: Definition) =>
  "name" in item
    ? item.name
    : [item.domain, item.subject].filter(Boolean).join(" · ");
export function useDefinitionBatch(
  mailbox: string,
  kind: DefinitionKind,
  items: Definition[],
  refresh: () => Promise<unknown>,
  externalBusy = false,
  onCompleted?: (ids: string[], action: DefinitionAction) => void,
) {
  const { t } = useInboxLocale();
  const [selected, setSelected] = useState(new Map<string, Definition>()),
    [preview, setPreview] = useState<{
      action: DefinitionAction;
      items: Definition[];
    } | null>(null);
  const [busy, setBusy] = useState(false),
    [results, setResults] = useState<{ name: string; status: string }[]>([]),
    [warning, setWarning] = useState(""),
    [requiresRefresh, setRequiresRefresh] = useState(false);
  const generation = useRef(0);
  useEffect(() => {
    generation.current++;
    setSelected(new Map());
    setPreview(null);
    setResults([]);
    setBusy(false);
    setRequiresRefresh(false);
    return () => {
      generation.current++;
    };
  }, [mailbox, kind]);
  const name = (action: DefinitionAction) =>
    action === "enable"
      ? t("Enable", "启用")
      : action === "disable"
        ? t("Disable", "停用")
        : t("Delete", "删除");
  const reason = (status: string) =>
    status === "ok"
      ? t("Completed", "已完成")
      : status === "changed"
        ? t("Changed; refresh and reselect", "资料已变化，请刷新重选")
        : status === "missing"
          ? t("No longer exists", "已不存在")
          : status === "referenced"
            ? t("Used by a rule; keep this label", "被规则引用，保留此标签")
            : t(
                "Failed or unconfirmed; check before retrying",
                "失败或结果未确认，重试前先核对",
              );
  const refreshList = async () => {
    const active = generation.current;
    try {
      await refresh();
      if (active !== generation.current) return;
      setRequiresRefresh(false);
      setWarning("");
    } catch {
      if (active !== generation.current) return;
      setRequiresRefresh(true);
      setWarning(
        t(
          "Refresh failed; reload this page before continuing.",
          "刷新失败，请重新载入此页再继续。",
        ),
      );
    }
  };
  const checkbox = (item: Definition) => (
    <input
      className="shrink-0"
      type="checkbox"
      aria-label={`${t("Select", "选择")} ${title(item)}`}
      checked={selected.has(item.id)}
      disabled={busy || externalBusy || requiresRefresh}
      onChange={(e) =>
        setSelected((old) => {
          const next = new Map(old);
          e.target.checked
            ? next.set(item.id, structuredClone(item))
            : next.delete(item.id);
          return next;
        })
      }
    />
  );
  const choose = (action: DefinitionAction) =>
    setPreview({ action, items: [...selected.values()] });
  const toolbar = (
    <>
      {!!items.length && (
        <div className="my-2 flex flex-wrap items-center gap-2 rounded-md border border-kumo-line p-2 text-sm">
          <label className="flex min-h-9 items-center gap-2">
            <input
              type="checkbox"
              checked={
                items.length > 0 && items.every((item) => selected.has(item.id))
              }
              disabled={busy || externalBusy || requiresRefresh}
              onChange={(e) =>
                setSelected(
                  e.target.checked
                    ? new Map(
                        items.map((item) => [item.id, structuredClone(item)]),
                      )
                    : new Map(),
                )
              }
            />
            {t("Select all", "全选")}
          </label>
          <span>
            {t("Selected", "已选")} {selected.size}
          </span>
          {kind === "rules" && (
            <>
              <Button title={t("Enable selected rules for future incoming mail, after review.", "预览确认后，对后续新来信启用选中规则。")}
                size="sm"
                disabled={
                  !selected.size || busy || externalBusy || requiresRefresh
                }
                onClick={() => choose("enable")}
              >
                {t("Enable selected", "启用选中规则")}
              </Button>
              <Button title={t("Stop selected rules from processing future incoming mail, after review.", "预览确认后，停止选中规则处理后续新来信。")}
                size="sm"
                disabled={
                  !selected.size || busy || externalBusy || requiresRefresh
                }
                onClick={() => choose("disable")}
              >
                {t("Disable selected", "停用选中规则")}
              </Button>
            </>
          )}
          <Button title={t("Review the selected items before confirming deletion.", "先查看选中项目，确认后才删除。")}
            size="sm"
            disabled={!selected.size || busy || externalBusy || requiresRefresh}
            onClick={() => choose("delete")}
          >
            {t("Delete selected", "删除选中项")}
          </Button>
          <Button title={t("Remove checkmarks without changing any messages or records.", "取消勾选，不修改邮件或资料。")}
            size="sm"
            disabled={!selected.size || busy}
            onClick={() => setSelected(new Map())}
          >
            {t("Clear selection", "取消选择")}
          </Button>
          <Button title={t("Read the latest list again; this does not repeat previous changes.", "重新读取最新列表，不会重新执行之前的变更。")}
            size="sm"
            disabled={busy || externalBusy}
            onClick={() => void refreshList()}
          >
            {t("Refresh list", "刷新列表")}
          </Button>
        </div>
      )}
      {warning && (
        <p role="alert" className="text-sm">
          {warning}
        </p>
      )}
      {requiresRefresh && items.length === 0 && (
        <Button title={t("Read the latest list again; this does not repeat previous changes.", "重新读取最新列表，不会重新执行之前的变更。")}
          size="sm"
          disabled={busy || externalBusy}
          onClick={() => void refreshList()}
        >
          {t("Refresh list", "刷新列表")}
        </Button>
      )}
      {!!results.length && (
        <div
          className="rounded border border-kumo-line p-2 text-sm"
          role="status"
        >
          <p>
            {t("Completed", "完成")}{" "}
            {results.filter((r) => r.status === "ok").length} / {results.length}
            .{" "}
            {t(
              "No failed item was retried automatically.",
              "失败项未自动重试。",
            )}
          </p>
          <ul>
            {results
              .filter((r) => r.status !== "ok")
              .map((r, i) => (
                <li className="break-words" key={i}>
                  {r.name}: {reason(r.status)}
                </li>
              ))}
          </ul>
        </div>
      )}
      <Dialog.Root
        open={!!preview}
        onOpenChange={(open) => {
          if (!open && !busy) setPreview(null);
        }}
      >
        <Dialog className="max-h-[90dvh] w-[min(92vw,650px)] overflow-y-auto p-5">
          <Dialog.Title>
            {t("Confirm selected changes", "确认选中项变更")}
          </Dialog.Title>
          <p className="my-3 break-all">
            {mailbox} · {preview && name(preview.action)} ·{" "}
            {preview?.items.length}
          </p>
          <p className="text-sm">
            {kind === "labels"
              ? t(
                  "Deleting a label removes its assignments, not the messages. Labels used by rules are protected.",
                  "删除标签会解除邮件上的该标签，不删除邮件。被规则引用的标签会保留。",
                )
              : kind === "rules"
                ? t(
                    "Enable/disable affects future incoming mail only. Deleting a rule does not undo old message labels.",
                    "启停仅影响之后的新来信，删除规则不撤销旧邮件标签。",
                  )
                : t(
                    "Deleting templates does not delete drafts or previously sent messages.",
                    "删除模板不会删除草稿或已发送邮件。",
                  )}{" "}
            {t("Changed records are skipped.", "资料发生变化时跳过。")}
            {preview?.action === "delete" &&
              t(" Deletion cannot be undone here.", " 此处删除后不可撤销。")}
          </p>
          <ul className="my-4 max-h-60 overflow-auto">
            {preview?.items.map((item) => (
              <li
                className="break-words border-b border-kumo-line py-2"
                key={item.id}
              >
                {title(item)}
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2">
            <Button title={t("Close this dialog or edit without confirming a new action.", "关闭当前弹窗或编辑，不确认新的操作。")} disabled={busy} onClick={() => setPreview(null)}>
              {t("Cancel", "取消")}
            </Button>
            <Button title={t("Apply only the changes listed in this confirmation.", "仅执行当前确认页列明的变更。")}
              disabled={
                busy || !preview?.items.length || preview.items.length > 200
              }
              onClick={async () => {
                if (!preview) return;
                const snapshot = preview,
                  id = generation.current,
                  owner = mailbox;
                setBusy(true);
                setWarning("");
                const output: { name: string; status: string }[] = [];
                try {
                  for (const expected of snapshot.items) {
                    if (id !== generation.current) return;
                    try {
                      const result = await manageDefinition(owner, {
                        kind,
                        action: snapshot.action,
                        expected,
                      });
                      if (result.status === "ok")
                        onCompleted?.([expected.id], snapshot.action);
                      output.push({
                        name: title(expected),
                        status: result.status,
                      });
                    } catch {
                      output.push({
                        name: title(expected),
                        status: "unconfirmed",
                      });
                    }
                  }
                  if (id !== generation.current) return;
                  setResults(output);
                  setSelected(
                    new Map(
                      snapshot.items
                        .filter((_, i) => output[i].status !== "ok")
                        .map((v) => [v.id, v]),
                    ),
                  );
                  await refreshList();
                  if (id === generation.current) setPreview(null);
                } finally {
                  if (id === generation.current) setBusy(false);
                }
              }}
            >
              {t("Confirm changes", "确认变更")}
            </Button>
          </div>
        </Dialog>
      </Dialog.Root>
    </>
  );
  return { toolbar, checkbox, busy, locked: busy || requiresRefresh };
}
