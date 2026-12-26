import type { VaultEntry } from "../types";

const now = "2026-12-22T18:30:00.000Z";

export function createEntry(templateId: string, title: string, id: string): VaultEntry {
  return {
    id,
    templateId,
    title,
    tags: [],
    favorite: false,
    fields: {},
    extraFields: [],
    updatedAt: now,
  };
}
