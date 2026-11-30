import type { Env } from "../types";
type Operations = NonNullable<Env["ORDER_MAIL_OPERATIONS"]>;
const address = (value: unknown): value is string => typeof value === "string" && /^[^\s@]+@[^\s@]+$/.test(value);
export function orderMailServices(env: Env) {
 const services = new Map<string, Operations>();
 if (env.ORDER_MAIL_OPERATIONS && address(env.ORDER_MAIL_MAILBOX)) services.set(env.ORDER_MAIL_MAILBOX.toLowerCase(), env.ORDER_MAIL_OPERATIONS);
 let configured: unknown;
 try { configured = typeof env.ORDER_MAIL_SITES === "string" ? JSON.parse(env.ORDER_MAIL_SITES) : env.ORDER_MAIL_SITES; }
 catch { return services; }
 if (!Array.isArray(configured) || configured.length > 8) return services;
 const sites = configured.filter(site => site && address(site.mailbox) && typeof site.binding === "string" && /^ORDER_MAIL_SITE_[1-8]$/.test(site.binding));
 // Reject every ambiguous mapping. A broken additional site must not disable existing mailboxes.
 for (const site of sites) {
  const mailbox = site.mailbox.toLowerCase();
  if (services.has(mailbox) || sites.filter(other => other.mailbox.toLowerCase() === mailbox || other.binding === site.binding).length !== 1) continue;
  const binding = Object.hasOwn(env, site.binding) ? (env as unknown as Record<string, unknown>)[site.binding] as Operations | undefined : undefined;
  if (binding && typeof binding.lookup === "function" && typeof binding.resend === "function") services.set(mailbox, binding);
 }
 return services;
}
