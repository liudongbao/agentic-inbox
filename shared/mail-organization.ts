import { z } from "zod";

export const mailLabel = z.object({
	id: z.uuid(),
	name: z.string().trim().min(1).max(60),
});
export type MailLabel = z.infer<typeof mailLabel>;

const domain = z.string().trim().toLowerCase().max(253).refine((value) =>
	value === "" || /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(value),
);

const domainList = z.array(domain.refine(Boolean)).max(100).transform((domains) => [...new Set(domains)]);
export const customerDomains = z.object({ businessDomains: domainList, personalDomains: domainList })
	.refine(({ businessDomains, personalDomains }) => !businessDomains.some((item) => personalDomains.includes(item)));
export type CustomerDomains = z.infer<typeof customerDomains>;

export const organizationRule = z.object({
	id: z.uuid(),
	domain,
	subject: z.string().trim().max(160),
	labelId: z.uuid().nullable(),
	segment: z.enum(["business", "personal"]).nullable(),
	enabled: z.boolean(),
}).refine((rule) => (rule.domain || rule.subject) && (rule.labelId || rule.segment));
export type OrganizationRule = z.infer<typeof organizationRule>;

const foldSubject = (value: string) => value.replace(/[A-Z]/g, (character) => character.toLowerCase());

export function matchesRule(rule: OrganizationRule, sender: string, subject: string) {
	const address = sender.trim();
	const at = address.indexOf("@");
	const senderDomain = address.slice(at + 1).toLowerCase();
	return (!rule.domain || (at > 0 && rule.domain === senderDomain))
		&& (!rule.subject || foldSubject(subject).includes(foldSubject(rule.subject)));
}
