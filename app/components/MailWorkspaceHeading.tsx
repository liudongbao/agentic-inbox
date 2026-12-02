import type { ReactNode } from "react";

export default function MailWorkspaceHeading({ title, summary, actions, children }: {
	title: string;
	summary?: ReactNode;
	actions?: ReactNode;
	children?: ReactNode;
}) {
	return <header className="shrink-0 space-y-2 border-b border-kumo-line bg-kumo-base px-4 py-3 md:px-6 md:py-4">
		<div className="flex flex-wrap items-start justify-between gap-2 sm:items-center">
			<div className="min-w-0">
				<h1 className="break-words text-lg font-semibold leading-tight text-kumo-default">{title}</h1>
				{summary && <p className="mt-1 break-words text-sm text-kumo-subtle">{summary}</p>}
			</div>
			{actions && <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
		</div>
		{children}
	</header>;
}
