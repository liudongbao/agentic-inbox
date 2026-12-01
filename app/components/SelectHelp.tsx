// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
import { Button, Popover, Select, Tooltip } from "@cloudflare/kumo";
import { QuestionIcon } from "@phosphor-icons/react";
import { Children, cloneElement, isValidElement, useId, type ReactNode, type ReactElement } from "react";
import { useInboxLocale } from "~/lib/inbox-locale";

/** A persistent screen-reader description plus hover/focus and touch help.
 * Keep the help button outside the field label and preserve all field handlers. */
export default function SelectHelp({ children, text, className = "" }: { children: ReactNode; text: string; className?: string }) {
  const { t } = useInboxLocale();
  const id = useId();
  function describe(nodes: ReactNode): ReactNode {
    return Children.map(nodes, child => {
      if (!isValidElement(child)) return child;
      const element = child as ReactElement<{ children?: ReactNode; "aria-describedby"?: string; title?: string }>;
      if (element.type === "select" || element.type === Select) return cloneElement(element, {
        "aria-describedby": [element.props["aria-describedby"], id].filter(Boolean).join(" "),
        ...(element.type === "select" ? { title: text } : {}),
      });
      return element.props.children ? cloneElement(element, {}, describe(element.props.children)) : element;
    });
  }
  return <div className={`flex min-w-0 items-center gap-1 ${className}`}>
    <div className="min-w-0 flex-1">{describe(children)}</div>
    <span id={id} className="sr-only">{text}</span>
    <Popover>
      <Tooltip content={text} asChild>
        <Popover.Trigger render={<Button type="button" size="sm" variant="ghost" shape="square" aria-label={t("Help: ", "说明：") + text} className="min-h-11 min-w-11 shrink-0" />}><QuestionIcon size={17} aria-hidden="true" /></Popover.Trigger>
      </Tooltip>
      <Popover.Content side="bottom" align="end" className="z-50 max-w-[min(22rem,calc(100vw-2rem))] p-3">
        <Popover.Title className="mb-1 font-semibold">{t("About this option", "选项说明")}</Popover.Title>
        <Popover.Description className="text-sm leading-6">{text}</Popover.Description>
        <Popover.Close render={<Button type="button" size="sm" variant="secondary" className="mt-2" />}>{t("Close", "关闭")}</Popover.Close>
      </Popover.Content>
    </Popover>
  </div>;
}
