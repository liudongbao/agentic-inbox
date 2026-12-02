// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { Button, Empty } from "@cloudflare/kumo";
import { WarningIcon } from "@phosphor-icons/react";
import { useInboxLocale } from "~/lib/inbox-locale";
import { useNavigate } from "react-router";

export default function NotFoundRoute() {
	const navigate = useNavigate();
	const { t } = useInboxLocale();

	return (
		<div className="flex items-center justify-center min-h-screen">
			<Empty
				icon={<WarningIcon size={48} className="text-kumo-inactive" />}
				title={t("404 — Page not found", "404 找不到页面")}
				description={t("The page you're looking for doesn't exist.", "这个页面不存在。")}
				contents={
					<Button title={t("Return to the named view without sending or deleting mail.", "返回所示页面，不发送或删除邮件。")} variant="primary" size="sm" onClick={() => navigate("/")}>
						{t("Go Home", "返回首页")}
					</Button>
				}
			/>
		</div>
	);
}
