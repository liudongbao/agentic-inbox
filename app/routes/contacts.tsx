import SignOutButton from "~/components/SignOutButton";
import SelectHelp from "~/components/SelectHelp";
import LanguageSwitch from "~/components/LanguageSwitch";
import { Button, Dialog, Loader } from "@cloudflare/kumo";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useMailboxes } from "~/queries/mailboxes";
import { useInboxLocale } from "~/lib/inbox-locale";
import { contactsApi, type ContactHistoryMail } from "~/services/api";
import {
  contactEmail,
  type Contact,
  type ContactPatch,
} from "../../shared/contacts";
import {
  contactsCsv,
  contactsVcard,
  parseContactCsv,
} from "../../shared/contact-portability";

type Row = Contact & { mailbox: string };
const key = (c: Row) => `${c.mailbox}\n${c.email}`;
const field =
  "w-full rounded-md border border-kumo-line bg-kumo-base p-2 text-base focus-visible:outline-2 focus-visible:outline-blue-600";
// Limit parallel mailbox reads. History and contact indexing never fetch attachments.
async function eachBox<T>(boxes: string[], run: (box: string) => Promise<T>) {
  const results: T[] = [];
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(3, boxes.length) }, async () => {
      while (cursor < boxes.length) {
        const i = cursor++;
        results[i] = await run(boxes[i]);
      }
    }),
  );
  return results;
}
function download(text: string, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ContactsRoute() {
  const { locale, folderLabel } = useInboxLocale();
  const t = useCallback(
    (en: string, zh: string) => (locale === "zh-CN" ? zh : en),
    [locale],
  );
  const [params, setParams] = useSearchParams();
  const { data: mailboxes = [], isError: mailboxError } = useMailboxes();
  const scope = params.get("mailbox") ?? "";
  const boxes = useMemo(
    () => mailboxes.filter((b) => !scope || b.id === scope).map((b) => b.id),
    [mailboxes, scope],
  );
  const [rows, setRows] = useState<Row[]>([]),
    [query, setQuery] = useState(""),
    [view, setView] = useState("active"),
    [tag, setTag] = useState("");
  const [sort, setSort] = useState("recent");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [refresh, setRefresh] = useState(0);
  const [collection, setCollection] = useState<Record<string, boolean>>({}),
    [selected, setSelected] = useState<Set<string>>(new Set());
  const [detail, setDetail] = useState<Row | null>(null),
    [editing, setEditing] = useState<ContactPatch | null>(null),
    [editRevision, setEditRevision] = useState(0),
    [editMailbox, setEditMailbox] = useState("");
  const [history, setHistory] = useState<
      (ContactHistoryMail & { mailbox: string })[]
    >([]),
    [historyCount, setHistoryCount] = useState(0),
    [historyBusy, setHistoryBusy] = useState(false);
  const [historyAll, setHistoryAll] = useState(false),
    [removed, setRemoved] = useState(false),
    [historyPage, setHistoryPage] = useState(1),
    [historyError, setHistoryError] = useState("");
  const [preview, setPreview] = useState<{
      label: string;
      run: () => Promise<void>;
    } | null>(null),
    [imports, setImports] = useState<ContactPatch[] | null>(null),
    [importBox, setImportBox] = useState(""),
    [batchTag, setBatchTag] = useState("");
  const generation = useRef(0);
  const synced = useRef(new Set<string>());
  const boxKey = boxes.join("\n");
  useEffect(() => {
    setSelected(new Set());
    setDetail(null);
    setEditing(null);
  }, [scope, view, tag, query]);
  useEffect(() => {
    const id = ++generation.current;
    let canceled = false;
    setBusy(true);
    setError("");
    (async () => {
      const result = await eachBox(boxes, async (box) => {
        if (!synced.current.has(box)) {
          let more = true;
          for (let i = 0; i < 100 && more; i++) {
            if (canceled) return { box, contacts: [] as Row[], collect: true };
            const batch = await contactsApi.sync(box);
            more = batch.more;
          }
          if (more) throw Error("index_pending");
          synced.current.add(box);
        }
        const contacts: Row[] = [];
        let page = 1,
          total = Infinity,
          collect = true;
        while (contacts.length < total) {
          if (canceled) break;
          const data = await contactsApi.list(box, {
            query,
            view,
            tag,
            page: String(page++),
          });
          total = data.totalCount;
          collect = data.collect;
          contacts.push(...data.contacts.map((c) => ({ ...c, mailbox: box })));
          if (contacts.length >= 2000 && contacts.length < total)
            throw Error("results_too_large");
        }
        return { box, contacts, collect };
      });
      if (canceled || id !== generation.current) return;
      setRows(
        result
          .flatMap((v) => v.contacts)
          .sort(
            (a, b) =>
              Number(b.favorite) - Number(a.favorite) ||
              (b.lastAt ?? "").localeCompare(a.lastAt ?? "") ||
              a.email.localeCompare(b.email),
          ),
      );
      setCollection(Object.fromEntries(result.map((r) => [r.box, r.collect])));
    })()
      .catch(() => {
        if (!canceled) {
          setRows([]);
          setError(
            t(
              "Could not finish loading/indexing. Retry; no incomplete list is presented as complete.",
              "加载或历史索引未完成，请重试；不会把不完整结果当成全部联系人。",
            ),
          );
        }
      })
      .finally(() => {
        if (!canceled) setBusy(false);
      });
    return () => {
      canceled = true;
    };
  }, [boxKey, query, view, tag, refresh, t]);
  const historyBoxes = useMemo(
    () =>
      detail
        ? historyAll
          ? mailboxes.map((b) => b.id)
          : [detail.mailbox]
        : [],
    [detail, historyAll, mailboxes],
  );
  useEffect(() => {
    setHistoryPage(1);
    setHistory([]);
  }, [detail?.email, detail?.mailbox, historyAll, removed]);
  useEffect(() => {
    if (!detail) return;
    let canceled = false;
    setHistoryBusy(true);
    setHistoryError("");
    eachBox(historyBoxes, async (box) => {
      if (!synced.current.has(box)) {
        let more = true;
        for (let i = 0; i < 100 && more; i++) {
          const b = await contactsApi.sync(box);
          more = b.more;
        }
        if (more) throw Error("index_pending");
        synced.current.add(box);
      }
      const result = await contactsApi.history(
        box,
        detail.email,
        historyPage,
        removed,
      );
      return {
        emails: result.emails.map((e) => ({ ...e, mailbox: box })),
        total: result.totalCount,
      };
    })
      .then((data) => {
        if (canceled) return;
        setHistoryCount(data.reduce((n, d) => n + d.total, 0));
        setHistory((previous) => {
          const all =
            historyPage === 1
              ? data.flatMap((d) => d.emails)
              : [...previous, ...data.flatMap((d) => d.emails)];
          return [
            ...new Map(all.map((e) => [`${e.mailbox}/${e.id}`, e])).values(),
          ].sort(
            (a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0),
          );
        });
      })
      .catch(() => {
        if (!canceled)
          setHistoryError(
            t(
              "History could not be loaded. Retry.",
              "往来历史加载失败，请重试。",
            ),
          );
      })
      .finally(() => {
        if (!canceled) setHistoryBusy(false);
      });
    return () => {
      canceled = true;
    };
  }, [
    detail?.email,
    detail?.mailbox,
    historyBoxes,
    historyPage,
    removed,
    t,
    refresh,
  ]);
  const displayed = useMemo(
    () =>
      [...rows].sort((a, b) =>
        sort === "email"
          ? a.email.localeCompare(b.email)
          : sort === "name"
            ? (a.name || a.email).localeCompare(b.name || b.email)
            : Number(b.favorite) - Number(a.favorite) ||
              (b.lastAt ?? "").localeCompare(a.lastAt ?? "") ||
              a.email.localeCompare(b.email),
      ),
    [rows, sort],
  );
  const chosen = rows.filter((c) => selected.has(key(c)));
  const allTags = [...new Set(rows.flatMap((c) => c.tags))].sort();
  const date = (v: string | null) =>
    v ? new Date(v).toLocaleString() : t("Unknown", "未知");
  const reload = () => {
    setSelected(new Set());
    setRefresh((v) => v + 1);
  };
  const save = async (box: string, patch: ContactPatch, revision: number) => {
    await contactsApi.save(box, patch, revision);
  };
  function batch(label: string, patch: (row: Row) => ContactPatch) {
    const snapshot = chosen.slice();
    setPreview({
      label,
      run: async () => {
        let failed = 0;
        for (const row of snapshot) {
          try {
            await save(row.mailbox, patch(row), row.revision);
          } catch {
            failed++;
          }
        }
        setNotice(
          t(
            `Completed ${snapshot.length - failed}; failed or changed ${failed}. Failures were not retried automatically.`,
            `完成 ${snapshot.length - failed} 条，失败或资料已变更 ${failed} 条；未自动重试。`,
          ),
        );
        reload();
      },
    });
  }
  const openDetail = (row: Row) => {
    setDetail(row);
    setEditing({ ...row });
    setEditRevision(row.revision);
    setEditMailbox(row.mailbox);
  };
  const input = (
    label: string,
    k: "email" | "name" | "company" | "notes",
    max: number,
  ) => (
    <label className="grid gap-1 text-sm">
      {label}
      {k === "notes" ? (
        <textarea
          className={field}
          maxLength={max}
          rows={3}
          value={editing?.[k] ?? ""}
          onChange={(e) =>
            setEditing((v) => v && { ...v, [k]: e.target.value })
          }
        />
      ) : (
        <input
          className={field}
          maxLength={max}
          readOnly={k === "email" && !!detail}
          value={editing?.[k] ?? ""}
          onChange={(e) =>
            setEditing((v) => v && { ...v, [k]: e.target.value })
          }
        />
      )}
    </label>
  );
  return (
    <div className="isolate min-h-screen bg-kumo-base text-kumo-default">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-kumo-line px-4 py-3">
        <Link to="/" className="rounded p-2 underline">
          ← {t("Mailboxes", "邮箱")}
        </Link>
        <LanguageSwitch /><SignOutButton />
      </header>
      <main className="mx-auto max-w-7xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">
              {t("Address book", "地址簿")}
            </h1>
            <p className="mt-1 text-sm text-kumo-subtle">
              {t(
                "Customer context and actual correspondence. Contact labels are separate from mail labels.",
                "记录客户资料与实际往来；联系人标签独立于邮件标签。",
              )}
            </p>
          </div>
          <Button title={t("Create a contact record in a selected mailbox; no message is sent.", "在选定邮箱中新建联系人资料，不会发送邮件。")}
            onClick={() => {
              setDetail(null);
              setEditing({
                email: "",
                name: "",
                company: "",
                notes: "",
                tags: [],
              });
              setEditRevision(0);
              setEditMailbox(scope || boxes[0] || "");
            }}
            disabled={!boxes.length}
          >
            {t("New contact", "新建联系人")}
          </Button>
        </div>
        <div
          className={`mt-4 grid gap-4 ${detail || editing ? "lg:grid-cols-[minmax(280px,1fr)_minmax(0,1.6fr)]" : ""}`}
        >
          <section
            className={`${detail || editing ? "hidden lg:block" : ""} min-w-0`}
            aria-label={t("Contacts", "联系人")}
          >
            <div className="grid gap-3 rounded-lg border border-kumo-line p-3">
              <SelectHelp text={t('All-mailbox view keeps separate records per mailbox; editing affects only the selected mailbox.','全部邮箱视图仍按邮箱分别保存资料；编辑只影响所选邮箱。')}> <label className="grid gap-1 text-sm">
                {t("Mailbox scope", "邮箱范围")}
                <select
                  className={field}
                  value={scope}
                  onChange={(e) => {
                    setParams(
                      e.target.value ? { mailbox: e.target.value } : {},
                    );
                  }}
                >
                  <option value="">{t("All mailboxes", "全部邮箱")}</option>
                  {mailboxes.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.email}
                    </option>
                  ))}
                </select>
              </label> </SelectHelp>
              <label className="grid gap-1 text-sm">
                {t("Search address, name or company", "搜索地址、姓名或公司")}
                <input
                  className={field}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <SelectHelp text={t('Recent includes observed correspondents awaiting review. Saved and favorites are manual choices, not verified customer identities.','最近往来包含待整理的联系人；保存和收藏由你确认，不代表已核实客户身份。')}> <label className="grid gap-1 text-sm">
                  {t("View", "分类")}
                  <select
                    className={field}
                    value={view}
                    onChange={(e) => setView(e.target.value)}
                  >
                    {[
                      ["active", t("All active", "全部可见")],
                      ["recent", t("Recent / review", "最近往来／待整理")],
                      ["saved", t("Saved", "已保存")],
                      ["favorites", t("Favorites", "收藏")],
                      ["hidden", t("Hidden", "已隐藏")],
                    ].map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label> </SelectHelp>
                <SelectHelp text={t('Filters contact tags. These are separate from message labels and apply only to the contact record in this mailbox.','按联系人标签筛选；它与邮件标签分开，只作用于当前邮箱的联系人资料。')}> <label className="grid gap-1 text-sm">
                  {t("Tag", "标签")}
                  <select
                    className={field}
                    value={tag}
                    onChange={(e) => setTag(e.target.value)}
                  >
                    <option value="">{t("All tags", "全部标签")}</option>
                    {allTags.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label> </SelectHelp>
              </div>
              <SelectHelp text={t('Changes display order only. Favorites sort first by default; no email or contact is modified.','仅调整展示顺序；默认收藏优先，再按最近联系排列，不修改邮件或联系人。')}> <label className="grid gap-1 text-sm">
                {t("Sort", "排序")}
                <select
                  className={field}
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                >
                  <option value="recent">
                    {t(
                      "Favorites, then recent contact",
                      "收藏优先，再按最近联系",
                    )}
                  </option>
                  <option value="email">
                    {t("Email address", "邮箱地址")}
                  </option>
                  <option value="name">{t("Name", "姓名")}</option>
                </select>
              </label> </SelectHelp>
              <div className="flex flex-wrap gap-2">
                <Button title={t("Read the latest data without changing messages.", "重新读取最新数据，不修改邮件。")} size="sm" onClick={reload} disabled={busy}>
                  {t("Refresh", "刷新")}
                </Button>
                <Button title={t("Export selected contact rows, or all loaded rows if none are selected.", "导出选中联系人；未勾选时导出已加载的资料。")}
                  size="sm"
                  onClick={() =>
                    download(
                      contactsCsv(chosen.length ? chosen : rows),
                      "text/csv;charset=utf-8",
                      "contacts.csv",
                    )
                  }
                  disabled={busy || !rows.length}
                >
                  {t("Export CSV", "导出 CSV")}
                </Button>
                <Button title={t("Export selected contacts as vCard, or all loaded contacts if none are selected.", "将选中联系人导出为 vCard；未勾选时导出已加载的联系人。")}
                  size="sm"
                  onClick={() =>
                    download(
                      contactsVcard(chosen.length ? chosen : rows),
                      "text/vcard;charset=utf-8",
                      "contacts.vcf",
                    )
                  }
                  disabled={busy || !rows.length}
                >
                  {t("Export vCard", "导出 vCard")}
                </Button>
              </div>
              <label className="grid gap-1 text-sm">
                {t(
                  "Import CSV (preview first, max 1 MiB / 500 rows)",
                  "导入 CSV（先预览，最多1MiB／500条）",
                )}
                <input
                  className="max-w-full text-sm"
                  type="file"
                  accept=".csv,text/csv"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    try {
                      if (f.size > 1024 * 1024) throw Error();
                      setImports(parseContactCsv(await f.text()));
                      setImportBox(scope || boxes[0] || "");
                    } catch {
                      setError(
                        t(
                          "Invalid CSV. Use email,name,company,notes,tags columns; tags use |.",
                          "CSV无效。请使用email,name,company,notes,tags表头，标签用 | 分隔。",
                        ),
                      );
                    }
                  }}
                />
              </label>
              {scope && (
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={collection[scope] ?? true}
                    disabled={busy}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      setPreview({
                        label: t(
                          `Set automatic collection to ${enabled ? "on" : "off"} for ${scope}`,
                          `将 ${scope} 的自动收集设为${enabled ? "开启" : "关闭"}`,
                        ),
                        run: async () => {
                          await contactsApi.collection(scope, enabled);
                          synced.current.delete(scope);
                          reload();
                        },
                      });
                    }}
                  />
                  {t(
                    "Automatically collect correspondents (turning off keeps existing contacts and history)",
                    "自动收集往来地址（关闭后保留现有联系人和历史）",
                  )}
                </label>
              )}
            </div>
            {busy ? (
              <div role="status" className="p-4">
                <Loader size="sm" />
                {t("Loading and indexing history…", "正在加载并索引历史…")}
              </div>
            ) : (
              <>
                <p className="my-3 text-sm">
                  {rows.length}{" "}
                  {t(
                    "mailbox contact records; export uses selected rows, or all loaded rows.",
                    "条邮箱联系人记录；导出选中项，未选择时导出当前全部结果。",
                  )}
                </p>
                {!!rows.length && (
                  <label className="flex min-h-10 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selected.size === rows.length}
                      onChange={(e) =>
                        setSelected(
                          e.target.checked ? new Set(rows.map(key)) : new Set(),
                        )
                      }
                    />
                    {t("Select all results", "全选当前结果")}
                  </label>
                )}
                {!!chosen.length && (
                  <div className="mb-3 grid gap-2 rounded-lg border border-blue-500 p-3">
                    <p>
                      {t("Selected", "已选")} {chosen.length}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button title={t("Save the current edits in this mailbox; this does not send mail.", "保存当前邮箱的编辑内容，不发送邮件。")}
                        size="sm"
                        onClick={() =>
                          batch(
                            t("Save selected contacts", "保存选中联系人"),
                            (c) => ({ email: c.email, confirmed: true }),
                          )
                        }
                      >
                        {t("Save", "保存")}
                      </Button>
                      <Button title={t("Change the favorite flag used for sorting; does not delete mail.", "调整用于排序的收藏标记，不删除邮件。")}
                        size="sm"
                        onClick={() =>
                          batch(
                            t("Favorite selected contacts", "收藏选中联系人"),
                            (c) => ({ email: c.email, favorite: true }),
                          )
                        }
                      >
                        {t("Favorite", "收藏")}
                      </Button>
                      <Button title={t("Change the favorite flag used for sorting; does not delete mail.", "调整用于排序的收藏标记，不删除邮件。")}
                        size="sm"
                        onClick={() =>
                          batch(t("Remove favorites", "取消收藏"), (c) => ({
                            email: c.email,
                            favorite: false,
                          }))
                        }
                      >
                        {t("Unfavorite", "取消收藏")}
                      </Button>
                      <Button
                        size="sm"
                        onClick={() =>
                          batch(
                            view === "hidden"
                              ? t("Restore contacts", "恢复联系人")
                              : t(
                                  "Hide contacts (no mail is deleted)",
                                  "隐藏联系人（不删除邮件）",
                                ),
                            (c) => ({
                              email: c.email,
                              hidden: view !== "hidden",
                            }),
                          )
                        }
                      >
                        {view === "hidden"
                          ? t("Restore", "恢复")
                          : t("Hide", "隐藏")}
                      </Button>
                    </div>
                    <label className="grid gap-1 text-sm">
                      {t("Add tag", "添加标签")}
                      <input
                        className={field}
                        maxLength={60}
                        value={batchTag}
                        onChange={(e) => setBatchTag(e.target.value)}
                      />
                    </label>
                    <Button title={t("Add or remove the chosen tag on selected records.", "为选中资料添加或移除所选标签。")}
                      size="sm"
                      disabled={!batchTag.trim()}
                      onClick={() =>
                        batch(
                          t(
                            "Add tag to selected contacts",
                            "给选中联系人添加标签",
                          ),
                          (c) => ({
                            email: c.email,
                            tags: [...new Set([...c.tags, batchTag.trim()])],
                          }),
                        )
                      }
                    >
                      {t("Apply tag", "应用标签")}
                    </Button>
                    <Button title={t("Add or remove the chosen tag on selected records.", "为选中资料添加或移除所选标签。")}
                      size="sm"
                      disabled={!batchTag.trim()}
                      onClick={() =>
                        batch(
                          t(
                            "Remove tag from selected contacts",
                            "移除选中联系人的标签",
                          ),
                          (c) => ({
                            email: c.email,
                            tags: c.tags.filter(
                              (v) =>
                                v.toLowerCase() !==
                                batchTag.trim().toLowerCase(),
                            ),
                          }),
                        )
                      }
                    >
                      {t("Remove tag", "移除标签")}
                    </Button>
                    <Button title={t("Explicitly group addresses for one customer in this mailbox; this does not send group mail.", "明确关联当前邮箱内同一客户的多个地址，不会群发邮件。")}
                      size="sm"
                      disabled={
                        chosen.length < 2 ||
                        chosen.length > 100 ||
                        new Set(chosen.map((c) => c.mailbox)).size !== 1
                      }
                      onClick={() => {
                        const snapshot = chosen.slice();
                        setPreview({
                          label: t(
                            "Link as the same person. Existing linked aliases are included; original addresses and notes stay separate.",
                            "关联为同一人。已关联的其他地址也会纳入，原地址和备注仍分别保留。",
                          ),
                          run: async () => {
                            await contactsApi.group(
                              snapshot[0].mailbox,
                              snapshot.map((c) => ({
                                email: c.email,
                                revision: c.revision,
                              })),
                            );
                            reload();
                          },
                        });
                      }}
                    >
                      {t(
                        "Link addresses (one mailbox)",
                        "关联地址（同一邮箱内）",
                      )}
                    </Button>
                    <Button title={t("Remove checkmarks without changing any messages or records.", "取消勾选，不修改邮件或资料。")} size="sm" onClick={() => setSelected(new Set())}>
                      {t("Clear selection", "取消选择")}
                    </Button>
                  </div>
                )}
                <ul className="divide-y divide-kumo-line rounded-lg border border-kumo-line">
                  {displayed.map((row) => (
                    <li key={key(row)} className="flex items-start gap-2 p-3">
                      <input
                        aria-label={`${t("Select", "选择")} ${row.email} / ${row.mailbox}`}
                        className="mt-1.5"
                        type="checkbox"
                        checked={selected.has(key(row))}
                        onChange={(e) =>
                          setSelected((v) => {
                            const n = new Set(v);
                            e.target.checked
                              ? n.add(key(row))
                              : n.delete(key(row));
                            return n;
                          })
                        }
                      />
                      <button
                        className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-blue-600"
                        onClick={() => openDetail(row)}
                      >
                        <strong className="block break-all">
                          {row.favorite ? "★ " : ""}
                          {row.email}
                        </strong>
                        <span className="block break-words text-sm">
                          {[row.name, row.company].filter(Boolean).join(" · ")}
                        </span>
                        <span className="mt-1 block break-all text-sm text-kumo-subtle">
                          {row.mailbox}
                        </span>
                        <span className="block text-sm text-kumo-subtle">
                          {t("Last contact", "最近联系")}: {date(row.lastAt)}
                        </span>
                        <span className="block break-words text-sm">
                          {row.tags.join(" · ")}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {!rows.length && (
                  <p className="p-4">
                    {t("No matching contacts.", "没有符合条件的联系人。")}
                  </p>
                )}
              </>
            )}
          </section>
          {(editing || detail) && (
            <section
              className="min-w-0 rounded-lg border border-kumo-line p-4"
              aria-label={t("Contact details", "联系人详情")}
            >
              <Button title={t("Return to the named view without sending or deleting mail.", "返回所示页面，不发送或删除邮件。")}
                size="sm"
                onClick={() => {
                  setDetail(null);
                  setEditing(null);
                }}
              >
                {t("Back to contacts", "返回联系人列表")}
              </Button>
              {editing && (
                <form
                  className="mt-4 grid gap-3"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setError("");
                    setBusy(true);
                    try {
                      const normalized = {
                        ...editing,
                        email: contactEmail(editing.email),
                        tags: (editing.tags ?? [])
                          .map((s) => s.trim())
                          .filter(Boolean),
                        confirmed: true,
                      };
                      await save(editMailbox, normalized, editRevision);
                      setEditing(null);
                      setDetail(null);
                      setNotice(t("Contact saved.", "联系人已保存。"));
                      synced.current.delete(editMailbox);
                      reload();
                    } catch {
                      setError(
                        t(
                          "Save failed or this contact changed. Reload before retrying.",
                          "保存失败或资料已变更，请刷新后再试。",
                        ),
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <h2 className="text-xl font-semibold">
                    {detail
                      ? t("Customer details", "客户资料")
                      : t("New contact", "新建联系人")}
                  </h2>
                  {detail && (
                    <p className="break-all font-semibold">{detail.email}</p>
                  )}
                  <SelectHelp text={t('Select the mailbox that owns this contact. Existing records stay in their original mailbox; sending uses the chosen mailbox address.','选择保存此联系人的邮箱；已有资料仍属于原邮箱，写信使用选定的邮箱地址。')}> <label className="grid gap-1 text-sm">
                    {t("Edit only this mailbox", "仅编辑这个邮箱的资料")}
                    <select
                      className={field}
                      disabled={!!detail}
                      value={editMailbox}
                      onChange={(e) => setEditMailbox(e.target.value)}
                    >
                      {mailboxes.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.email}
                        </option>
                      ))}
                    </select>
                  </label> </SelectHelp>
                  {input(t("Email address", "邮箱地址"), "email", 254)}
                  {input(t("Name", "姓名"), "name", 120)}
                  {input(t("Company", "公司"), "company", 160)}
                  {input(t("Notes", "备注"), "notes", 4000)}
                  <label className="grid gap-1 text-sm">
                    {t("Tags separated by |", "标签（以 | 分隔）")}
                    <input
                      className={field}
                      value={(editing.tags ?? []).join("|")}
                      onChange={(e) =>
                        setEditing(
                          (v) => v && { ...v, tags: e.target.value.split("|") },
                        )
                      }
                    />
                  </label>
                  <Button title={t("Save the current edits in this mailbox; this does not send mail.", "保存当前邮箱的编辑内容，不发送邮件。")} type="submit" disabled={busy || !editMailbox}>
                    {t("Save contact", "保存联系人")}
                  </Button>
                </form>
              )}
              {detail && (
                <div className="mt-6 grid gap-3">
                  <h2 className="text-xl font-semibold">
                    {t("Correspondence history", "往来历史")}
                  </h2>
                  <p className="text-sm">
                    {t("First contact", "首次联系")}: {date(detail.firstAt)}
                    <br />
                    {t("Last received", "最近来信")}: {date(detail.lastInbound)}
                    <br />
                    {t("Last sent", "最近发信")}: {date(detail.lastOutbound)}
                    <br />
                    {t("Observed incoming / outgoing", "已记录收／发")}:{" "}
                    {detail.inboundCount} / {detail.outboundCount}
                  </p>
                  <Link
                    className="rounded-md border border-kumo-line p-2 text-center underline"
                    to={`/mailbox/${encodeURIComponent(detail.mailbox)}/emails/inbox?composeTo=${encodeURIComponent(detail.email)}`}
                  >
                    {t("Compose from", "从此邮箱写信")}:{" "}
                    <span className="break-all">{detail.mailbox}</span>
                  </Link>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={historyAll}
                      onChange={(e) => setHistoryAll(e.target.checked)}
                    />
                    {t("History across all mailboxes", "查看全部邮箱往来")}
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={removed}
                      onChange={(e) => setRemoved(e.target.checked)}
                    />
                    {t("Include Trash and Spam", "包含回收站和垃圾邮件")}
                  </label>
                  <p className="text-sm text-kumo-subtle">
                    {t("Available stored messages", "当前可打开的存量邮件")}:{" "}
                    {historyCount}.{" "}
                    {t(
                      "Deleted mail cannot be reopened; observed contact counts are retained.",
                      "已永久删除的邮件不可重开；联系计数保留。",
                    )}
                  </p>
                  {historyError && (
                    <p role="alert">
                      {historyError}
                      <Button title={t("Repeat the failed read or view operation; check uncertain send results before any resend.", "重试失败的加载或查看操作；发信结果不明时先核对，勿盲目补发。")}
                        size="sm"
                        onClick={() => setRefresh((v) => v + 1)}
                      >
                        {t("Retry", "重试")}
                      </Button>
                    </p>
                  )}
                  <ul className="divide-y divide-kumo-line">
                    {history.map((mail) => (
                      <li key={`${mail.mailbox}/${mail.id}`} className="py-3">
                        <Link
                          className="block break-words font-semibold underline"
                          to={`/mailbox/${encodeURIComponent(mail.mailbox)}/search?open=${encodeURIComponent(mail.id)}`}
                        >
                          {mail.subject || t("(No subject)", "（无主题）")}
                        </Link>
                        <p className="break-all text-sm">
                          {mail.sender} → {mail.recipient}
                        </p>
                        <p className="break-all text-sm text-kumo-subtle">
                          {mail.mailbox} ·{" "}
                          {folderLabel(mail.folder_id, mail.folder_id)} ·{" "}
                          {date(mail.date)}
                        </p>
                      </li>
                    ))}
                  </ul>
                  {historyBusy && (
                    <p role="status">
                      {t("Loading history…", "正在加载历史…")}
                    </p>
                  )}
                  {history.length < historyCount && !historyBusy && (
                    <Button title={t("Load the next page of this contact's correspondence.", "加载此联系人的下一页往来历史。")} onClick={() => setHistoryPage((v) => v + 1)}>
                      {t("Load more history", "加载更多历史")}
                    </Button>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
        {(error || mailboxError) && (
          <p role="alert" className="my-4 rounded border border-red-500 p-3">
            {error || t("Mailboxes could not be loaded.", "邮箱列表加载失败。")}
          </p>
        )}
        {notice && (
          <p role="status" className="my-4 rounded border border-kumo-line p-3">
            {notice}
          </p>
        )}
      </main>
      <Dialog.Root
        open={!!preview}
        onOpenChange={(open) => {
          if (!open && !busy) setPreview(null);
        }}
      >
        <Dialog className="max-h-[90dvh] w-[min(92vw,600px)] overflow-y-auto p-5">
          <Dialog.Title>
            {t("Confirm contact change", "确认联系人变更")}
          </Dialog.Title>
          <p className="my-4 break-words">{preview?.label}</p>
          {!!chosen.length && (
            <ul className="mb-4 max-h-48 overflow-y-auto text-sm">
              {chosen.map((c) => (
                <li className="break-all py-1" key={key(c)}>
                  {c.email} · {c.mailbox}
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button title={t("Close this dialog or edit without confirming a new action.", "关闭当前弹窗或编辑，不确认新的操作。")} disabled={busy} onClick={() => setPreview(null)}>
              {t("Cancel", "取消")}
            </Button>
            <Button title={t("Apply the action described in this confirmation.", "执行当前确认页说明的操作。")}
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await preview?.run();
                  setPreview(null);
                } catch {
                  setError(
                    t(
                      "Change failed or records changed; refresh before retrying.",
                      "操作失败或资料已变化，请刷新后重试。",
                    ),
                  );
                  setPreview(null);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t("Confirm", "确认")}
            </Button>
          </div>
        </Dialog>
      </Dialog.Root>
      <Dialog.Root
        open={!!imports}
        onOpenChange={(open) => {
          if (!open && !busy) setImports(null);
        }}
      >
        <Dialog className="max-h-[90dvh] w-[min(92vw,650px)] overflow-y-auto p-5">
          <Dialog.Title>
            {t("Preview CSV import", "预览 CSV 导入")}
          </Dialog.Title>
          <p className="my-3">
            {t(
              "Fill empty fields and combine tags. Existing notes, favorites and hidden status are preserved.",
              "仅补空白字段、合并标签，保留已有备注、收藏和隐藏状态。",
            )}{" "}
            {imports?.length} {t("rows", "条")}
          </p>
          <SelectHelp text={t('Import merges contacts into this mailbox after preview. Maximum 1 MiB and 500 rows; existing notes are preserved.','预览确认后合并到此邮箱；CSV 最多 1 MiB、500 行，已有备注保留。')}> <label className="grid gap-1">
            {t("Destination mailbox", "目标邮箱")}
            <select
              className={field}
              value={importBox}
              onChange={(e) => setImportBox(e.target.value)}
            >
              {mailboxes.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.email}
                </option>
              ))}
            </select>
          </label> </SelectHelp>
          <ul className="my-3 max-h-48 overflow-auto">
            {imports?.map((c, i) => (
              <li key={i} className="break-all border-b border-kumo-line py-2">
                {c.email} · {c.name} · {c.tags?.join(" · ")}
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2">
            <Button title={t("Close this dialog or edit without confirming a new action.", "关闭当前弹窗或编辑，不确认新的操作。")} disabled={busy} onClick={() => setImports(null)}>
              {t("Cancel", "取消")}
            </Button>
            <Button title={t("Apply the contact import shown in the preview.", "执行预览中列明的联系人导入。")}
              disabled={busy || !importBox || !imports?.length}
              onClick={async () => {
                setBusy(true);
                try {
                  const result = await contactsApi.import(importBox, imports!);
                  const failed = result.filter((r) => !r.ok).length;
                  setNotice(
                    t(
                      `Imported ${result.length - failed}; failed ${failed}.`,
                      `已导入 ${result.length - failed} 条；失败 ${failed} 条。`,
                    ),
                  );
                  synced.current.delete(importBox);
                  setImports(null);
                  reload();
                } catch {
                  setError(
                    t(
                      "Import result unclear; refresh before retrying. Existing contacts are preserved.",
                      "导入结果未明确，请先刷新再核对；已有资料保留。",
                    ),
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t("Import contacts", "导入联系人")}
            </Button>
          </div>
        </Dialog>
      </Dialog.Root>
    </div>
  );
}
