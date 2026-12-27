import { getTemplate, getTemplateFields } from "../data/templates";
import type { FieldDef, FieldKind, Template, VaultEntry } from "../types";

const SECRET_KINDS = new Set<FieldKind>(["password", "secret", "cvv", "pin", "privateKey", "totp"]);

const CUSTOM_SUGGESTABLE_KINDS = new Set<FieldKind>(["text", "email", "username", "phone", "url"]);

function isSuggestable(def: FieldDef, custom: boolean): boolean {
  if (def.sensitive || SECRET_KINDS.has(def.kind)) return false;
  if (def.kind === "username" || def.kind === "email") return true;
  return custom && CUSTOM_SUGGESTABLE_KINDS.has(def.kind);
}

export function buildSuggestions(
  entries: VaultEntry[],
  templates: Template[],
): Record<string, string[]> {
  const collected = new Map<string, Set<string>>();
  for (const entry of entries) {
    const templateFields = getTemplateFields(getTemplate(templates, entry.templateId));
    const customDefs = new Map(entry.extraFields.map((field) => [field.key, field]));
    for (const [key, value] of Object.entries(entry.fields)) {
      if (!value.trim()) continue;
      const custom = customDefs.get(key);
      const def = custom ?? templateFields.find((field) => field.key === key);
      if (!def || !isSuggestable(def, Boolean(custom))) continue;
      const values = collected.get(key) ?? new Set<string>();
      values.add(value);
      collected.set(key, values);
    }
  }
  return Object.fromEntries(
    [...collected].map(([key, values]) => [key, [...values].sort((a, b) => a.localeCompare(b))]),
  );
}