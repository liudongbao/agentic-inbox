// Modified from Cloudflare Agentic Inbox by the liudongbao fork.
import { Select } from "@cloudflare/kumo";
import { Children, cloneElement, isValidElement, useId, type ReactNode, type ReactElement } from "react";

/** A persistent accessible description and native hover hint on the field itself.
 * No extra help button or click interception; preserve native field behavior. */
export default function SelectHelp({ children, text, className = "" }: { children: ReactNode; text: string; className?: string }) {
  const id = useId();
  function describe(nodes: ReactNode): ReactNode {
    return Children.map(nodes, child => {
      if (!isValidElement(child)) return child;
      const element = child as ReactElement<{ children?: ReactNode; "aria-describedby"?: string; title?: string }>;
      if (element.type === "select" || element.type === Select) return cloneElement(element, {
        "aria-describedby": [element.props["aria-describedby"], id].filter(Boolean).join(" "),
        title: text,
      });
      return element.props.children ? cloneElement(element, {}, describe(element.props.children)) : element;
    });
  }
  return <div title={text} role="group" aria-describedby={id} className={`flex min-w-0 items-center gap-1 ${className}`}>
    <div className="min-w-0 flex-1">{describe(children)}</div>
    <span id={id} className="sr-only">{text}</span>

  </div>;
}
