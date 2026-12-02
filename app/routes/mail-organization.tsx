import SelectHelp from "~/components/SelectHelp";
import MailWorkspaceHeading from "~/components/MailWorkspaceHeading";
import {useDefinitionBatch} from "~/components/DefinitionBatch";
import { correspondenceAddresses } from "../../shared/mail-identity";
import { useMailBatch } from "~/components/MailBatch";
import MailPagination from "~/components/MailPagination";
import { Button } from "@cloudflare/kumo";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useParams } from "react-router";
import MailboxSplitView from "~/components/MailboxSplitView";
import { useUIStore } from "~/hooks/useUIStore";
import { useInboxLocale } from "~/lib/inbox-locale";
import api, { ApiError, type OrganizedMessage } from "~/services/api";
import { customerDomains, organizationRule, type CustomerDomains, type MailLabel, type OrganizationRule } from "../../shared/mail-organization";

const field = "w-full min-w-0 rounded-md border border-kumo-line bg-kumo-elevated px-2 py-1.5";
const freshRule = (): OrganizationRule => ({ id: crypto.randomUUID(), domain: "", subject: "", labelId: null, segment: null, enabled: false });
const freshLabel = (): MailLabel => ({ id: crypto.randomUUID(), name: "" });
type View = { kind: "manage" } | { kind: "reminders" } | { kind: "label"; id: string } | { kind: "preview"; rule: OrganizationRule };

export default function MailOrganizationRoute() {
	const { mailboxId } = useParams<{ mailboxId: string }>();
	return mailboxId ? <MailOrganization key={mailboxId} mailbox={mailboxId} /> : null;
}

function MailOrganization({ mailbox }: { mailbox: string }) {
	const { locale, t } = useInboxLocale();
	const queryClient = useQueryClient();
	const { selectedEmailId, selectEmail, isComposing, closePanel } = useUIStore();
	useEffect(() => { closePanel(); }, [closePanel]);
	const [view, setView] = useState<View>({ kind: "manage" });
	const [page, setPage] = useState(1);
	const [label, setLabel] = useState(freshLabel);
	const [rule, setRule] = useState(freshRule);
 const [editingLabelId,setEditingLabelId]=useState<string|null>(null);
 const [editingRuleId,setEditingRuleId]=useState<string|null>(null);
	const base = ["mail-organization", mailbox];
	const settings = useQuery({ queryKey: [...base, "settings"], queryFn: () => api.getOrganization(mailbox) });
	const messages = useQuery({
		queryKey: [...base, "messages", view, page],
		queryFn: () => view.kind === "preview"
			? api.previewMailRule(mailbox, view.rule, page)
			: api.getOrganizedMessages(mailbox, view.kind === "label" ? view.id : null, page),
		enabled: view.kind !== "manage",
		refetchInterval: view.kind === "reminders" ? 60_000 : false,
	});
	const update = useMutation({
		mutationFn: (operation: () => Promise<unknown>) => operation(),
		onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: base }); },
	});
	const show = (next: View) => { setView(next); setPage(1); closePanel(); };
	const parsed = organizationRule.safeParse(rule);
	const error = update.error instanceof ApiError ? update.error.message : null;
	const labels = settings.data?.labels ?? [];
	const rules = settings.data?.rules ?? [];
 // A committed deletion can lose its response. Trust a successful read-back,
 // even when no per-item success callback ran; do not resurrect an old edit.
 useEffect(()=>{
  if(!settings.isSuccess || !settings.data)return;
  if(editingLabelId===label.id && !settings.data.labels.some(item=>item.id===label.id)){setLabel(freshLabel());setEditingLabelId(null);}
  if(editingRuleId===rule.id && !settings.data.rules.some(item=>item.id===rule.id)){setRule(freshRule());setEditingRuleId(null);}
 },[settings.isSuccess,settings.data,editingLabelId,editingRuleId,label.id,rule.id]);
 const refreshDefinitions=()=>queryClient.invalidateQueries({queryKey:base},{throwOnError:true});
 const labelBatch=useDefinitionBatch(mailbox,'labels',labels,refreshDefinitions,update.isPending,(ids)=>{
  if(ids.includes(label.id))setLabel(freshLabel());
  queryClient.setQueryData<Awaited<ReturnType<typeof api.getOrganization>>>([...base,'settings'],old=>old?{...old,labels:old.labels.filter(item=>!ids.includes(item.id))}:old);
 });
 const ruleBatch=useDefinitionBatch(mailbox,'rules',rules,refreshDefinitions,update.isPending,(ids,action)=>{
  if(ids.includes(rule.id))setRule(freshRule());
  queryClient.setQueryData<Awaited<ReturnType<typeof api.getOrganization>>>([...base,'settings'],old=>old?{...old,rules:action==='delete'?old.rules.filter(item=>!ids.includes(item.id)):old.rules.map(item=>ids.includes(item.id)?{...item,enabled:action==='enable'}:item)}:old);
 });
 const definitionsLocked=labelBatch.locked||ruleBatch.locked;

	const selectedLabel = view.kind === "label" ? labels.find(({ id }) => id === view.id) : undefined;
	const batch = useMailBatch((messages.data?.emails ?? []).map(email => ({ ...email, mailboxId: mailbox })), JSON.stringify([mailbox, view, page]));
	const renderMessage = (email: OrganizedMessage) => {
		const date = new Date(email.dueAt ?? email.date);
		return <div key={email.id} className="flex items-center border-b border-kumo-line">{batch.checkbox({ ...email, mailboxId: mailbox })}<button type="button" onClick={() => selectEmail(email.id)}
			className="grid min-w-0 w-full gap-1 px-3 py-2 text-left hover:bg-kumo-tint">
			<strong className="break-words text-sm">{email.subject || t("(No subject)", "（无主题）")}</strong>
			<span className="flex flex-wrap gap-x-2 break-all text-xs text-kumo-subtle">
				<span className="break-all">{correspondenceAddresses(email, mailbox) || t("No recipients", "尚未填写收件人")}</span>
				{Number.isFinite(date.getTime()) && <time dateTime={date.toISOString()}>{date.toLocaleString(locale)}</time>}
				{email.dueAt != null && email.dueAt <= Date.now() && <strong>{t("Due", "已到提醒时间")}</strong>}
			</span>
		</button></div>;
	};

	return <MailboxSplitView selectedEmailId={selectedEmailId} isComposing={isComposing}>
		<div className="min-h-0 flex-1 overflow-y-auto">
			<MailWorkspaceHeading title={t("Organize mail", "整理邮件")}>
				<div className="flex flex-wrap gap-2">
					<Button title={t("Manage labels and incoming-mail rules for this mailbox.", "管理当前邮箱的标签和来信规则。")} size="sm" className="min-h-11" variant={view.kind === "manage" ? "secondary" : "ghost"} aria-pressed={view.kind === "manage"} onClick={() => show({ kind: "manage" })}>{t("Labels and rules", "标签与规则")}</Button>
					<Button title={t("Show mail with reminders and review when it is due.", "查看已设稍后提醒的邮件及到期时间。")} size="sm" className="min-h-11" variant={view.kind === "reminders" ? "secondary" : "ghost"} aria-pressed={view.kind === "reminders"} onClick={() => show({ kind: "reminders" })}>{t("Snoozed mail", "稍后提醒")}</Button>
				</div>
			</MailWorkspaceHeading>
			{view.kind !== "manage" ? <section className="p-3">
				<h2 className="mb-2 font-semibold">{selectedLabel?.name ?? (view.kind === "preview" ? t("Rule preview", "规则试运行") : t("Snoozed mail", "稍后提醒"))}</h2>
				{view.kind === "preview" && <p className="mb-2 text-sm text-kumo-subtle">{t("Rule preview does not modify mail. Use the separate batch controls to explicitly process selected matches.", "规则试运行本身不修改邮件。需要处理匹配邮件时，可另行勾选并确认批量操作。")}</p>}
				{batch.toolbar}
				{messages.isPending ? <p role="status">{t("Loading…", "正在加载…")}</p>
					: messages.isError ? <p role="alert">{t("Could not load messages.", "无法加载邮件。")}</p>
					: messages.data.emails.length === 0 ? <p>{t("No matching messages.", "没有匹配的邮件。")}</p>
					: <><p className="mb-1 text-sm text-kumo-subtle">{t(`${messages.data.totalCount} messages`, `${messages.data.totalCount} 封邮件`)}</p>{messages.data.emails.map(renderMessage)}
						{messages.data.totalCount > 25 && <MailPagination page={page} setPage={setPage} perPage={25} totalCount={messages.data.totalCount} />}</>}
			</section> : settings.isPending ? <p role="status" className="p-4">{t("Loading…", "正在加载…")}</p>
				: !settings.data ? <p role="alert" className="p-4">{t("Could not load mailbox settings.", "无法加载此邮箱的整理设置。")}</p>
				: <div className="grid gap-6 p-4">
					{update.isError && <p role="alert" className="text-kumo-danger">{error === "label_used_in_rule"
						? t("Remove this label from its rules first.", "请先从相关规则中移除此标签。")
						: error === "duplicate" ? t("That label name already exists.", "已有同名标签。")
						: t("Could not save the change.", "无法保存修改。")}</p>}
					<section className="grid gap-2">
						<h2 className="font-semibold">{t("Labels", "标签")}</h2>
						<form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
							event.preventDefault(); if(definitionsLocked)return;
							const value = { ...label, name: label.name.trim() };
							update.mutate(() => api.saveMailLabel(mailbox, value), { onSuccess: () => setLabel(freshLabel()) });
						}}><fieldset disabled={definitionsLocked} className="contents">
							<label className="grid flex-1 basis-40 gap-1 text-sm">{t("Label name", "标签名称")}
								<input className={field} maxLength={60} value={label.name} onChange={(event) => setLabel({ ...label, name: event.target.value })} required />
							</label>
							<Button type="submit" size="sm" variant="primary" disabled={definitionsLocked || update.isPending || !label.name.trim()}>{labels.some(({ id }) => id === label.id) ? t("Save label", "保存标签") : t("Create label", "创建标签")}</Button>
						</fieldset></form>
						{labelBatch.toolbar}
						{labels.map((item) => <div key={item.id} className="flex flex-wrap items-center gap-2 border-b border-kumo-line pb-1">
							{labelBatch.checkbox(item)}<Button size="sm" variant="ghost" onClick={() => show({ kind: "label", id: item.id })}>{item.name}</Button>
							<Button title={t("Load this item into its editor so you can change and save it.", "将此项载入编辑框，修改后再保存。")} size="sm" variant="secondary" disabled={definitionsLocked} onClick={() => {setEditingLabelId(item.id);setLabel(item);}}>{t("Rename", "重命名")}</Button>
							<Button title={t("Remove this label and its assignments, not the messages; referenced labels are protected.", "删除标签及其关联，不删除邮件；被规则引用的标签受保护。")} size="sm" variant="ghost" disabled={update.isPending||definitionsLocked} onClick={() => {
								if (!window.confirm(t(`Delete “${item.name}” from this mailbox?`, `从此邮箱删除「${item.name}」标签？`))) return;
								update.mutate(() => api.deleteMailLabel(mailbox, item.id), { onSuccess: () => { if (label.id === item.id) setLabel(freshLabel()); } });
							}}>{t("Delete label", "删除标签")}</Button>
						</div>)}
					</section>
					<section className="grid gap-2">
						<h2 className="font-semibold">{t("Incoming mail rules", "来信规则")}</h2>
						<CustomerDomainSettings key={JSON.stringify([settings.data.businessDomains, settings.data.personalDomains, settings.data.customizedDomains])}
							domains={settings.data} customized={settings.data.customizedDomains} busy={update.isPending}
							onSave={(domains) => update.mutate(() => api.saveCustomerDomains(mailbox, domains))} />
						<p className="text-sm text-kumo-subtle">{t("Rules apply to new incoming mail for this address. A message can have several labels. The first matching customer category takes precedence.", "规则应用于发到此地址的新邮件。一封邮件可有多个标签，客户分类采用首条匹配规则。")}</p>
						<form className="grid gap-3" onSubmit={(event) => {
							event.preventDefault(); if(definitionsLocked)return;
							if (parsed.success) update.mutate(() => api.saveMailRule(mailbox, parsed.data), { onSuccess: () => setRule(freshRule()) });
						}}><fieldset disabled={definitionsLocked} className="contents">
							<div className="grid gap-2 sm:grid-cols-2">
								<label className="grid gap-1 text-sm">{t("Sender domain", "发件人域名")}
									<input className={field} placeholder="example.com" maxLength={253} value={rule.domain} onChange={(event) => setRule({ ...rule, domain: event.target.value })} />
								</label>
								<label className="grid gap-1 text-sm">{t("Subject contains", "主题包含")}
									<input className={field} maxLength={160} value={rule.subject} onChange={(event) => setRule({ ...rule, subject: event.target.value })} />
								</label>
								<SelectHelp text={t('A matching rule adds this mailbox label to future incoming messages. Test run only previews historical matches.','规则命中时给后续来信添加此邮箱的标签；试运行仅预览历史命中，不修改旧邮件。')}> <label className="grid gap-1 text-sm">{t("Apply label", "添加标签")}
									<select className={field} value={rule.labelId ?? ""} onChange={(event) => setRule({ ...rule, labelId: event.target.value || null })}>
										<option value="">{t("None", "无")}</option>
										{labels.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
									</select>
								</label> </SelectHelp>
								<SelectHelp text={t('Business or personal is an organizational hint, not identity verification. Rules only apply in this mailbox.','企业／个人是整理线索，不是身份核验；规则仅作用于此邮箱。')}> <label className="grid gap-1 text-sm">{t("Customer category", "客户分类")}
									<select className={field} value={rule.segment ?? ""} onChange={(event) => {
										const segment = event.target.value;
										setRule({ ...rule, segment: segment === "business" || segment === "personal" ? segment : null });
									}}>
										<option value="">{t("Keep existing classification", "沿用现有分类")}</option>
										<option value="business">{t("Business", "企业")}</option>
										<option value="personal">{t("Personal", "个人")}</option>
									</select>
								</label> </SelectHelp>
							</div>
							<label className="flex items-center gap-2 text-sm">
								<input type="checkbox" checked={rule.enabled} onChange={(event) => setRule({ ...rule, enabled: event.target.checked })} />
								{t("Enable for new mail", "对新来信启用")}
							</label>
							<p className="text-sm text-kumo-subtle">{t("Enter a sender domain or subject, then choose a label or category.", "填写域名或主题条件，并选择标签或客户分类。")}</p>
							<div className="flex flex-wrap gap-2">
								<Button title={t("Read-only preview of messages matching this rule; no mail is changed.", "只读查看规则命中的邮件，不修改邮件。")} type="button" size="sm" variant="secondary" disabled={!parsed.success} onClick={() => { if (parsed.success) show({ kind: "preview", rule: parsed.data }); }}>{t("Preview matches", "试运行")}</Button>
								<Button title={t("Save the current edits in this mailbox; this does not send mail.", "保存当前邮箱的编辑内容，不发送邮件。")} type="submit" size="sm" variant="primary" disabled={!parsed.success || update.isPending}>{t("Save rule", "保存规则")}</Button>
								{rules.some(({ id }) => id === rule.id) && <Button title={t("Close this dialog or edit without confirming a new action.", "关闭当前弹窗或编辑，不确认新的操作。")} type="button" size="sm" variant="ghost" onClick={() => setRule(freshRule())}>{t("Cancel edit", "取消编辑")}</Button>}
							</div>
						</fieldset></form>
						{ruleBatch.toolbar}
						{rules.map((item) => <div className="flex flex-wrap items-center gap-2 border-b border-kumo-line py-1" key={item.id}>
							{ruleBatch.checkbox(item)}<span className="min-w-0 flex-1 break-words text-sm">{[item.domain, item.subject, labels.find(({ id }) => id === item.labelId)?.name,
								item.segment === "business" ? t("Business", "企业") : item.segment === "personal" ? t("Personal", "个人") : null].filter(Boolean).join(" · ")}</span>
							<span className="text-sm text-kumo-subtle">{item.enabled ? t("Enabled", "已启用") : t("Disabled", "未启用")}</span>
							<Button title={t("Load this item into its editor so you can change and save it.", "将此项载入编辑框，修改后再保存。")} size="sm" variant="secondary" disabled={definitionsLocked} onClick={() => {setEditingRuleId(item.id);setRule(item);}}>{t("Edit rule", "编辑规则")}</Button>
							<Button title={t("Remove this rule; previously labeled messages remain unchanged.", "删除此规则，已添加到旧邮件的标签不变。")} size="sm" variant="ghost" disabled={update.isPending||definitionsLocked} onClick={() => {
								if (window.confirm(t("Delete this mail rule?", "删除这条来信规则？"))) {
									update.mutate(() => api.deleteMailRule(mailbox, item.id), { onSuccess: () => { if (rule.id === item.id) setRule(freshRule()); } });
								}
							}}>{t("Delete rule", "删除规则")}</Button>
						</div>)}
					</section>
				</div>}
		</div>
	</MailboxSplitView>;
}

function CustomerDomainSettings({ domains, customized, busy, onSave }: {
	domains: CustomerDomains; customized: boolean; busy: boolean; onSave: (value: CustomerDomains | null) => void;
}) {
	const { t } = useInboxLocale();
	const [business, setBusiness] = useState(domains.businessDomains.join(", "));
	const [personal, setPersonal] = useState(domains.personalDomains.join(", "));
	const split = (input: string) => input.split(/[\s,，]+/).filter(Boolean);
	const parsed = customerDomains.safeParse({ businessDomains: split(business), personalDomains: split(personal) });
	return <details className="rounded-md border border-kumo-line p-3">
		<summary className="cursor-pointer text-sm font-medium">{t("Default customer categories by domain", "按域名设置默认客户分类")}</summary>
		<form className="mt-3 grid gap-2" onSubmit={(event) => { event.preventDefault(); if (parsed.success) onSave(parsed.data); }}>
			<p className="text-sm text-kumo-subtle">{t("Separate domains with commas. An empty list leaves the category unset. Explicit incoming rules take precedence.", "多个域名用逗号分开。留空时不作默认分类。上方来信规则的分类优先。")}</p>
			<label className="grid gap-1 text-sm">{t("Business domains", "企业域名")}<input className={field} maxLength={10000} value={business} onChange={(event) => setBusiness(event.target.value)} /></label>
			<label className="grid gap-1 text-sm">{t("Personal domains", "个人域名")}<input className={field} maxLength={10000} value={personal} onChange={(event) => setPersonal(event.target.value)} /></label>
			{!parsed.success && <p role="alert" className="text-sm">{t("Check the domain format and remove domains present in both lists.", "请检查域名格式，同一个域名只能出现在一组。")}</p>}
			<div className="flex flex-wrap gap-2">
				<Button title={t("Save the current edits in this mailbox; this does not send mail.", "保存当前邮箱的编辑内容，不发送邮件。")} type="submit" size="sm" variant="secondary" disabled={busy || !parsed.success}>{t("Save customer categories", "保存默认分类")}</Button>
				{customized && <Button title={t("Restore customer-category domain lists from deployment defaults.", "将客户分类的域名列表恢复为部署默认值。")} type="button" size="sm" variant="ghost" disabled={busy} onClick={() => onSave(null)}>{t("Restore deployment defaults", "还原部署时的配置")}</Button>}
			</div>
		</form>
	</details>;
}
