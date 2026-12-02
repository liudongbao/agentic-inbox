// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
import MailWorkspaceHeading from "~/components/MailWorkspaceHeading";
import { Badge, Button, Dialog, Input, Loader } from "@cloudflare/kumo";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useParams } from "react-router";
import { useInboxLocale } from "~/lib/inbox-locale";
import api, { ApiError } from "~/services/api";

import type { OrderMailAttempt } from "~/types";

export default function OrderMailRoute() {
	const { mailboxId = "" } = useParams<{mailboxId: string}>();
	return <OrderMailPanel key={mailboxId} mailboxId={mailboxId} />;
}

function OrderMailPanel({ mailboxId }: { mailboxId: string }) {
	const { t, locale } = useInboxLocale();
	const [input, setInput] = useState("");
	const [orderId, setOrderId] = useState("");
	const [ask, setAsk] = useState(false);
	const order = useQuery({
		queryKey: ["order-mail", mailboxId, orderId],
		queryFn: ({ signal }) => api.getOrderMail(mailboxId, orderId, signal),
		enabled: !!mailboxId && !!orderId,
		retry: false,
	});
	const resend = useMutation({
		mutationFn: (id: string) => api.resendOrderMail(mailboxId, id),
		onSettled: async () => { await order.refetch(); },
	});
	const current = order.data;
	const labels = {
		submitted: t("Submitted", "已提交"), delivered: t("Delivered", "已送达"), bounced: t("Bounced", "退信"),
		unknown: t("Result unknown", "结果未知"), not_sent: t("No attempt", "暂无发送记录"),
	};
	const date = (value: number) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(value);
	const submit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const id = input.trim();
		if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) return;
		resend.reset();
		if (id === orderId) void order.refetch();
		else setOrderId(id);
	};
	const card = (title: string, attempt: OrderMailAttempt) => (
		<section className="space-y-2 rounded-lg border border-kumo-line bg-kumo-base p-4">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h2 className="font-medium">{title}</h2>
				<Badge variant={attempt.status === "delivered" ? "primary" : "secondary"}>{labels[attempt.status]}</Badge>
			</div>
			{attempt.submittedAt !== null && <p className="text-sm text-kumo-subtle">{t("Submitted ", "提交于 ")}{date(attempt.submittedAt)}</p>}
			{attempt.observedAt !== null && <p className="text-sm text-kumo-subtle">{t("Receipt time ", "回执时间 ")}{date(attempt.observedAt)}</p>}
		</section>
	);
	return (
		<div className="h-full overflow-y-auto">
			<MailWorkspaceHeading title={t("Order email", "订单邮件")} />
			<div className="mx-auto max-w-2xl space-y-4 px-4 py-4 md:px-6 md:py-6">
				<form className="flex flex-wrap items-end gap-2 rounded-lg border border-kumo-line bg-kumo-base p-4" onSubmit={submit}>
					<div className="min-w-0 flex-1">
						<Input label={t("Order ID", "订单号")} value={input} onChange={(event) => setInput(event.target.value)} maxLength={128} required />
					</div>
					<Button title={t("Find the matching order or record using the entered reference.", "按输入的编号查找对应订单或记录。")} className="min-h-11" variant="primary" type="submit" disabled={resend.isPending || !/^[A-Za-z0-9_-]{1,128}$/.test(input.trim())}>{t("Look up", "查询")}</Button>
				</form>
				{order.isFetching && <div role="status"><Loader size="sm" /></div>}
				{order.isError && <p role="alert">{order.error instanceof ApiError && order.error.status === 404 ?
					t("Order not found or unavailable.", "订单不存在或无法查询。") : t("Could not look up this order.", "订单查询失败。")}</p>}
				{current && <>
					<div className="flex flex-wrap items-center gap-2 text-sm">
						<span className="min-w-0 break-all">{current.orderId}</span>
						{current.orderState === "refunded" && <Badge variant="outline">{t("Refunded", "已退款")}</Badge>}
						{current.orderState === "revoked" && <Badge variant="outline">{t("Access revoked", "访问已撤销")}</Badge>}
					</div>
					{current.resendUnavailable === "authority_not_connected" && <p className="text-sm text-kumo-subtle">{t("This page is read-only for this website. Check the current order and download access before arranging a replacement.", "本站在此页面仅支持追踪。安排补发前，请核对当前订单和下载权限。")}</p>}
					{card(t("Original email", "原邮件"), current.original)}
					{current.resend && card(t("Replacement email", "补发邮件"), current.resend)}
					{current.canResend && <Dialog.Root open={ask} onOpenChange={setAsk}>
						<Dialog.Trigger render={(props) => <Button {...props} variant="secondary" disabled={resend.isPending}>{current.replacementKind === "download_link" ? t("Resend download link", "补发下载链接") : t("Resend ZIP", "补发 ZIP")}</Button>} />
						<Dialog size="sm" className="space-y-4 p-5">
							<Dialog.Title>{t("Resend this order email?", "确认补发订单邮件？")}</Dialog.Title>
							<Dialog.Description>{current.replacementKind === "download_link" ? t("Send the private download link once to the existing order recipient.", "向原订单收件人补发一次私有下载链接。") : t("Send one ZIP to the existing order recipient.", "向原订单收件人补发一次 ZIP。")}</Dialog.Description>
							<div className="flex flex-wrap justify-end gap-2">
								<Dialog.Close render={(props) => <Button title={t("Close this dialog or edit without confirming a new action.", "关闭当前弹窗或编辑，不确认新的操作。")} {...props} variant="secondary">{t("Cancel", "取消")}</Button>} />
								<Button title={t("Request a guarded replacement delivery for this order after review.", "核对后请求此订单的补发，服务端仍会校验防重和订单权限。")} variant="primary" onClick={() => { setAsk(false); resend.mutate(current.orderId); }}>{t("Confirm resend", "确认补发")}</Button>
							</div>
						</Dialog>
					</Dialog.Root>}
					{resend.isPending && <p role="status">{t("Submitting…", "正在提交…")}</p>}
					{resend.isSuccess && <p role="status">{t("Replacement submitted.", "补发已提交。")}</p>}
					{resend.isError && <p role="alert">{t("Check the refreshed status before taking action.", "请先核对刷新后的补发状态。")}</p>}
				</>}
			</div>
		</div>
	);
}
