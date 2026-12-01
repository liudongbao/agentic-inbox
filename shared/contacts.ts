export type Contact = {
  email: string;
  name: string;
  company: string;
  notes: string;
  tags: string[];
  favorite: boolean;
  hidden: boolean;
  confirmed: boolean;
  personId: string | null;
  revision: number;
  firstAt: string | null;
  lastAt: string | null;
  lastInbound: string | null;
  lastOutbound: string | null;
  inboundCount: number;
  outboundCount: number;
};
export type ContactPatch = Partial<
  Pick<
    Contact,
    "name" | "company" | "notes" | "tags" | "favorite" | "hidden" | "confirmed"
  >
> & { email: string };
export const contactEmail = (value: string) => {
  const email = value.trim().toLowerCase();
  if (
    email.length > 254 ||
    !/^[^\s<>,;@]+@[^\s<>,;@]+\.[^\s<>,;@]+$/.test(email)
  )
    throw Error("invalid_contact_address");
  return email;
};
export function contactTags(tags: readonly string[]) {
  if (tags.length > 30) throw Error("too_many_tags");
  const result: string[] = [];
  for (const value of tags) {
    const tag = value.trim();
    if (!tag || tag.length > 60 || /[\r\n]/.test(tag))
      throw Error("invalid_contact_tag");
    if (!result.some((v) => v.toLowerCase() === tag.toLowerCase()))
      result.push(tag);
  }
  return result;
}
