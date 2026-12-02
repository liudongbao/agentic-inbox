import { useInboxLocale } from "~/lib/inbox-locale";
import { Button } from "@cloudflare/kumo";
import { FileIcon, PaperclipIcon, XIcon } from "@phosphor-icons/react";
import { useRef } from "react";
import type { ComposeAttachment } from "~/lib/compose-attachments";
import { formatBytes } from "~/lib/utils";

interface Props {
	attachments: ComposeAttachment[];
	addAttachments: (files: File[]) => void;
	removeAttachment: (key: string) => void;
	disabled: boolean;
}

export default function ComposeAttachments({ attachments, addAttachments, removeAttachment, disabled }: Props) {
	const { t } = useInboxLocale();
	const inputRef = useRef<HTMLInputElement>(null);

	return (
		<div className="space-y-2">
			<input
				ref={inputRef}
				type="file"
				multiple
				hidden
				disabled={disabled}
				onChange={(event) => {
					const files = Array.from(event.currentTarget.files ?? []);
					event.currentTarget.value = "";
					if (files.length) addAttachments(files);
				}}
			/>
			<Button title={t("Choose files to attach before sending; check the size limit shown.", "选择要随信发送的文件，注意界面显示的大小限制。")}
				type="button"
				variant="secondary"
				size="sm"
				icon={<PaperclipIcon size={16} />}
				disabled={disabled}
				onClick={() => inputRef.current?.click()}
			>{t("Attach files", "添加附件")}</Button>
			{attachments.length > 0 && (
				<ul aria-label={t("Attachments", "附件")} className="flex flex-wrap gap-2">
					{attachments.map(({ key, filename, size }) => (
						<li key={key} className="flex max-w-full min-w-0 items-center gap-2 rounded-md border border-kumo-line px-2 py-0.5 text-sm">
							<FileIcon size={16} className="shrink-0 text-kumo-subtle" />
							<span title={filename} className="min-w-0 truncate text-kumo-default">{filename}</span>
							<span className="shrink-0 text-kumo-subtle">{formatBytes(size)}</span>
							<Button
								type="button"
								variant="ghost"
								shape="square"
								size="sm"
								icon={<XIcon size={14} />}
								aria-label={t(`Remove ${filename}`, `移除 ${filename}`)}
								disabled={disabled}
								onClick={() => removeAttachment(key)}
							/>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
