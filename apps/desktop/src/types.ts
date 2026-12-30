export type FieldKind =
  | "text"
  | "secret"
  | "url"
  | "email"
  | "username"
  | "password"
  | "totp"
  | "date"
  | "monthYear"
  | "number"
  | "cardNumber"
  | "cvv"
  | "pin"
  | "multiline"
  | "file"
  | "select"
  | "boolean"
  | "phone"
  | "address"
  | "certificate"
  | "privateKey"
  | "passkey";

export type TemplateLayout = "form" | "card" | "certificate" | "passkey" | "note";

export type CategoryId = "access" | "finance" | "identity" | "keys" | "notes";

export interface FieldDef {
  key: string;
  label: string;
  kind: FieldKind;
  sensitive?: boolean;
  section?: string;
  placeholder?: string;
  help?: string;
  copyable?: boolean;
  generator?: boolean;
  options?: string[];
  fullWidth?: boolean;
}

export interface TemplateSection {
  title: string;
  fields: FieldDef[];
}

export interface Template {
  id: string;
  name: string;
  description: string;
  icon: string;
  category: CategoryId;
  layout: TemplateLayout;
  summaryFields: string[];
  sections: TemplateSection[];
}

export interface AzureUploadOutcome {
  error: string | null;
  fields: Record<string, string>;
}

export interface AzurePullOutcome {
  error: string | null;
  changed: string[];
  fields: Record<string, string>;
}

export interface VaultEntry {
  id: string;
  /** Carpeta (grupo KDBX) que contiene la entrada; `null`/ausente = raíz. */
  groupId?: string | null;
  templateId: string;
  title: string;
  tags: string[];
  favorite: boolean;
  fields: Record<string, string>;
  extraFields: FieldDef[];
  updatedAt: string;
  expiresAt?: string;
}

export interface Category {
  id: CategoryId;
  label: string;
  icon: string;
}

export interface VaultData {
  name: string;
  entries: VaultEntry[];
  templates: Template[];
}
