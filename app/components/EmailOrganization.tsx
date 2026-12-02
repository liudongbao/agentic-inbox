import { Button, Dialog } from "@cloudflare/kumo";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useInboxLocale } from "~/lib/inbox-locale";
import api from "~/services/api";

export default function EmailOrganization({ mailbox, emailId, allowReminder, threaded }: { mailbox: string; emailId: string; allowReminder: boolean; threaded: boolean }) {
	const { locale, t } = useInboxLocale();
	const client = useQueryClient();
	const [open, setOpen] = useState(false);
	const [when, setWhen] = useState("");
	const base = ["mail-organization", mailbox];
	const organization = useQuery({ queryKey: [...base, "settings"], queryFn: () => api.getOrganization(mailbox), enabled: open });
	const item = useQuery({ queryKey: [...base, "email", emailId], queryFn: () => api.getEmailOrganization(mailbox, emailId), enabled: open });
	const change = useMutation({
		mutationFn: (operation: () => Promise<void>) => operation(),
		onSuccess: async () => {
			await Promise.all([
				client.invalidateQueries({ queryKey: base }),
				client.invalidateQueries({ queryKey: ["emails", mailbox] }),
			]);
		},
	});
	const dueAt = item.data?.dueAt;
	const remindAt = (date: number | null) => change.mutate(() => api.setEmailReminder(mailbox, emailId, date));
	const selectedTime = new Date(when).getTime();

	return <>
		<Button title={t("Manage the labels and reminder for this mail.", "管理这封邮件的标签与稍后提醒。")} variant="ghost" size="sm" onClick={() => { change.reset(); setOpen(true); }}>{t("Labels and reminder", "标签与提醒")}</Button>
		<Dialog.Root open={open} onOpenChange={setOpen}>
			<Dialog size="sm" style={{ minWidth: 0, width: "min(30rem, calc(100vw - 2rem))" }} className="max-h-[85dvh] overflow-y-auto p-5">
				<Dialog.Title className="text-base font-semibold">{t("Labels and reminder", "标签与提醒")}</Dialog.Title>
				{organization.isError || item.isError ? (
					<p role="alert" className="mt-3">{t("Could not load message settings.", "无法加载这封邮件的整理设置。")}</p>
				) : !organization.data || !item.data ? (
					<p className="mt-3" role="status">{t("Loading…", "正在加载…")}</p>
				) : <>
					<fieldset className="mt-3 grid gap-2">
						<legend className="mb-1 font-medium">{t("Message labels", "邮件标签")}</legend>
						{organization.data.labels.length === 0 && <p className="text-sm text-kumo-subtle">{t("Create labels under Organize mail.", "可在「整理邮件」中创建标签。")}</p>}
						{organization.data.labels.map((label) => <label key={label.id} className="flex items-center gap-2">
							<input type="checkbox" checked={item.data.labelIds.includes(label.id)} disabled={change.isPending}
								onChange={(event) => {
									const active = event.currentTarget.checked;
									change.mutate(() => api.setEmailLabel(mailbox, emailId, label.id, active));
								}} />
							<span className="break-all">{label.name}</span>
						</label>)}
					</fieldset>
					{allowReminder && <fieldset className="mt-4 grid gap-2">
						<legend className="mb-1 font-medium">{threaded ? t("Snooze conversation", "稍后提醒此会话") : t("Snooze selected message", "稍后提醒选中的邮件")}</legend>
						<p className="text-sm text-kumo-subtle">{threaded ? t("The conversation returns to the inbox at the selected time or when a new reply arrives.", "到了指定时间，或收到新回复时，会话会回到收件箱。")
							: t("Only this message is snoozed. Other messages grouped by subject stay in the inbox.", "选中的邮件会在到期时返回收件箱。按主题归组的其他邮件仍留在收件箱。")}</p>
						{dueAt != null && <div className="flex flex-wrap items-center gap-2">
							<time dateTime={new Date(dueAt).toISOString()}>{new Date(dueAt).toLocaleString(locale)}</time>
							<Button title={t("Cancel the pending reminder without deleting mail.", "取消尚未触发的提醒，不删除邮件。")} size="sm" variant="secondary" disabled={change.isPending} onClick={() => remindAt(null)}>{t("Clear reminder", "清除提醒")}</Button>
						</div>}
						<div className="flex flex-wrap gap-2">
							<Button title={t("Set a reminder for one hour from now.", "设置从现在起一小时后的提醒。")} size="sm" variant="secondary" disabled={change.isPending} onClick={() => remindAt(Date.now() + 3600000)}>{t("In one hour", "一小时后")}</Button>
							<Button title={t("Set a reminder for tomorrow at 09:00 in the device timezone.", "按设备时区设置明天上午9点的提醒。")} size="sm" variant="secondary" disabled={change.isPending} onClick={() => {
								const tomorrow = new Date();
								tomorrow.setDate(tomorrow.getDate() + 1);
								tomorrow.setHours(9, 0, 0, 0);
								remindAt(tomorrow.getTime());
							}}>{t("Tomorrow at 9:00", "明早 9 点")}</Button>
						</div>
						<label className="grid gap-1 text-sm">
							{t("Date and time on this device", "自定义日期和时间（本机时区）")}
							<input type="datetime-local" className="min-w-0 rounded-md border border-kumo-line bg-kumo-elevated px-2 py-1"
								value={when} onChange={(event) => setWhen(event.target.value)} />
						</label>
						<Button title={t("Snooze this mail until the selected time in the device timezone.", "按设备时区将邮件稍后提醒到选定时间。")} size="sm" variant="secondary" disabled={change.isPending || !(selectedTime > Date.now() + 1000)} onClick={() => remindAt(selectedTime)}>
							{t("Set reminder", "设置提醒")}
						</Button>
					</fieldset>}
				</>}
				{change.isError && <p role="alert" className="mt-3 text-kumo-danger">{t("Could not save the change.", "无法保存修改。")}</p>}
				{change.isSuccess && <p role="status" className="mt-3 text-sm">{t("Saved.", "已保存。")}</p>}
				<div className="mt-4 flex justify-end"><Dialog.Close render={(props) => <Button title={t("Close this dialog or edit without confirming a new action.", "关闭当前弹窗或编辑，不确认新的操作。")} {...props} size="sm" variant="secondary">{t("Done", "完成")}</Button>} /></div>
			</Dialog>
		</Dialog.Root>
	</>;
}
