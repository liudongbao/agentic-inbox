// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
// Copyright (c) 2026 Cloudflare, Inc.
// Licensed under the Apache 2.0 license found in the LICENSE file or at:
//     https://opensource.org/licenses/Apache-2.0

import { type ReactNode, useEffect, useRef, useSyncExternalStore } from "react";
import ComposePanel from "~/components/ComposePanel";
import EmailPanel from "~/components/EmailPanel";
import { Button } from "@cloudflare/kumo";
import { useInboxLocale } from "~/lib/inbox-locale";
import { useUIStore } from "~/hooks/useUIStore";
import { useMailDisplay } from "~/lib/mail-display";

const narrowQuery = "(max-width: 767px)";
const subscribeNarrow = (notify:()=>void) => {const query=window.matchMedia(narrowQuery);query.addEventListener('change',notify);return ()=>query.removeEventListener('change',notify);};
const readNarrow = () => window.matchMedia(narrowQuery).matches;
interface MailboxSplitViewProps {
	selectedEmailId: string | null;
	isComposing: boolean;
	children: ReactNode;
}

export default function MailboxSplitView({
	selectedEmailId,
	isComposing,
	children,
}: MailboxSplitViewProps) {
	const narrow=useSyncExternalStore(subscribeNarrow,readNarrow,()=>false);
	const isPanelOpen = selectedEmailId !== null || isComposing;
	const { readingPane } = useMailDisplay();
	const { t } = useInboxLocale();
	const closePanel = useUIStore((state) => state.closePanel);
	const previousFocus = useRef<HTMLElement | null>(null);
	const back = useRef<HTMLButtonElement>(null);
	const readingBelow = !narrow && readingPane === "bottom" && selectedEmailId !== null && !isComposing;
	const fullReader = (narrow || readingPane === "off") && selectedEmailId !== null && !isComposing;
	const wasFullReader = useRef(false);
	useEffect(() => {
		if (fullReader && !wasFullReader.current) back.current?.focus();
		if (!isPanelOpen && wasFullReader.current) previousFocus.current?.focus();
		wasFullReader.current = isPanelOpen && (fullReader || wasFullReader.current);
	}, [fullReader, isPanelOpen]);

	return (
		<div className={`flex h-full min-h-0 ${readingBelow ? "flex-col" : ""}`}>
			<div
				onFocusCapture={(event) => { previousFocus.current = event.target; }}
				className={`flex flex-col min-h-0 min-w-0 shrink-0 ${
					readingBelow
						? "h-[38%] w-full overflow-hidden border-b border-kumo-line md:h-[42%]"
						: isPanelOpen
						? !narrow && readingPane === "right" ? "hidden md:flex md:w-[380px] md:border-r md:border-kumo-line" : "hidden"
						: "w-full"
				}`}
			>
				{children}
			</div>
			{isPanelOpen && (
				<div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden w-full md:w-auto">
					{fullReader && (
						<div className="border-b border-kumo-line px-4 py-2">
							<Button title={t("Return to the named view without sending or deleting mail.", "返回所示页面，不发送或删除邮件。")} ref={back} size="sm" variant="ghost" onClick={closePanel}>{t("Back to list", "返回列表")}</Button>
						</div>
					)}
					{isComposing && !selectedEmailId ? (
						<ComposePanel />
					) : isComposing && selectedEmailId ? (
						<div className="flex flex-col h-full overflow-y-auto">
							<ComposePanel />
							<div className="border-t border-kumo-line">
								<EmailPanel emailId={selectedEmailId} />
							</div>
						</div>
					) : selectedEmailId ? (
						<EmailPanel emailId={selectedEmailId} />
					) : null}
				</div>
			)}
		</div>
	);
}
