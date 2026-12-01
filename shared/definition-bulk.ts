import type { MailLabel, OrganizationRule } from "./mail-organization";
import type { ReplyTemplate } from "./support-workflow";
export type DefinitionKind = "labels" | "rules" | "templates";
export type Definition = MailLabel | OrganizationRule | ReplyTemplate;
export type DefinitionAction = "delete" | "enable" | "disable";
export type DefinitionChange = {
  kind: DefinitionKind;
  action: DefinitionAction;
  expected: Definition;
};
