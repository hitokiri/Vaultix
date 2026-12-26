import { BUILTIN_TEMPLATES, getAllFields, getTemplate, getTemplateFields } from "../data/templates";
import type { FieldDef, Template, VaultEntry } from "../types";
import type { EntryWrites, RpcEntry, RpcField } from "./tauri";

/** Claves estándar de KeePass mapeadas a las claves de campo del frontend. */
const STANDARD_FIELD_MAP: Record<string, string> = {
  UserName: "username",
  Password: "password",
  URL: "url",
  Notes: "notes",
  "TOTP Seed": "totp",
  otp: "totp",
  KPEX_PASSKEY_RELYING_PARTY: "relyingParty",
  KPEX_PASSKEY_USER_HANDLE: "userHandle",
  KPEX_PASSKEY_USERNAME: "username",
  KPEX_PASSKEY_CREDENTIAL_ID: "credentialId",
  KPEX_PASSKEY_PUBLIC_KEY_PEM: "publicKey",
  KPEX_PASSKEY_PRIVATE_KEY_PEM: "privateKey",
  KPEX_PASSKEY_SIGN_COUNT: "signCount",
  KPEX_PASSKEY_TRANSPORTS: "transports",
};

function humanizeKey(key: string): string {
  return key
    .split(/[_\s]+/)
    .map((word) => (word ? `${word[0].toUpperCase()}${word.slice(1)}` : word))
    .join(" ");
}

function inferTemplateId(fields: Record<string, string>): string {
  if (fields.ssid || fields.bssid) return "wifi";
  if (fields.cardNumber || fields.cardholder || fields.cvv) return "credit-card";
  if ((fields.privateKey || fields.publicKey) && (fields.host || fields.keyType)) return "ssh-key";
  if (fields.relyingParty || fields.credentialId || fields.userHandle || fields.publicKey || fields.privateKey) {
    return "passkey";
  }
  if (fields.codes) return "recovery-codes";
  if (fields.engine || fields.database || fields.connectionString) return "database";
  if (fields.licenseKey) return "software-license";
  if (fields.content) return "secure-note";
  return "login";
}

function isKnownTemplate(id: string, templates: Template[]): boolean {
  return templates.some((template) => template.id === id);
}

/**
 * Convierte una entrada del backend al modelo de la UI.
 * Los campos que la plantilla resuelta no conoce (aunque su clave sea camelCase)
 * se devuelven como campos personalizados para que nunca queden invisibles.
 */
export function mapRpcEntry(rpc: RpcEntry, templates: Template[] = BUILTIN_TEMPLATES): VaultEntry {
  const fields: Record<string, string> = {};
  const protectedKeys = new Set<string>();

  for (const field of rpc.fields) {
    const key = STANDARD_FIELD_MAP[field.key] ?? field.key;
    if (key in fields) continue;
    fields[key] = field.value;
    if (field.protected) protectedKeys.add(key);
  }

  const templateId =
    rpc.templateId && isKnownTemplate(rpc.templateId, templates) ? rpc.templateId : inferTemplateId(fields);
  const templateKeys = new Set(getTemplateFields(getTemplate(templates, templateId)).map((field) => field.key));

  const extraFields: FieldDef[] = [];
  for (const key of Object.keys(fields)) {
    if (templateKeys.has(key) || key === "expiresAt") continue;
    const sensitive = protectedKeys.has(key);
    extraFields.push({
      key,
      label: humanizeKey(key),
      kind: sensitive ? "secret" : "text",
      sensitive,
      section: "Campos personalizados",
    });
  }

  const entry: VaultEntry = {
    id: rpc.id,
    templateId,
    title: rpc.title,
    tags: rpc.tags,
    favorite: rpc.favorite,
    fields,
    extraFields,
    updatedAt: rpc.updatedAt ?? "",
  };
  if (fields.expiresAt) entry.expiresAt = fields.expiresAt;
  return entry;
}

export function mapRpcEntries(entries: RpcEntry[], templates: Template[] = BUILTIN_TEMPLATES): VaultEntry[] {
  return entries.map((entry) => mapRpcEntry(entry, templates));
}

/** Mapeo inverso: claves del frontend a claves estándar de KeePass (interop). */
const REVERSE_FIELD_MAP: Record<string, string> = {
  username: "UserName",
  password: "Password",
  url: "URL",
  notes: "Notes",
  totp: "TOTP Seed",
  relyingParty: "KPEX_PASSKEY_RELYING_PARTY",
  userHandle: "KPEX_PASSKEY_USER_HANDLE",
  credentialId: "KPEX_PASSKEY_CREDENTIAL_ID",
  publicKey: "KPEX_PASSKEY_PUBLIC_KEY_PEM",
  privateKey: "KPEX_PASSKEY_PRIVATE_KEY_PEM",
  signCount: "KPEX_PASSKEY_SIGN_COUNT",
  transports: "KPEX_PASSKEY_TRANSPORTS",
};

/** Claves estándar que siempre se protegen en el archivo KDBX. */
const ALWAYS_PROTECTED = new Set(["Password", "TOTP Seed", "KPEX_PASSKEY_PRIVATE_KEY_PEM"]);

/**
 * Convierte una entrada de la UI al payload de escritura que espera el backend.
 * Las claves estándar se escriben con su nombre KDBX (interop con KeePassXC);
 * las claves camelCase restantes son campos personalizados de Vaultix.
 */
export function entryToWrites(entry: VaultEntry, template: Template): EntryWrites {
  const defs = new Map(getAllFields(entry, template).map((field) => [field.key, field]));
  const fields: RpcField[] = [];

  for (const [key, value] of Object.entries(entry.fields)) {
    const kdbxKey =
      entry.templateId === "passkey" && key === "username"
        ? "KPEX_PASSKEY_USERNAME"
        : (REVERSE_FIELD_MAP[key] ?? key);
    const def = defs.get(key);
    fields.push({
      key: kdbxKey,
      value,
      protected: ALWAYS_PROTECTED.has(kdbxKey) || def?.sensitive === true,
    });
  }

  return {
    title: entry.title,
    templateId: entry.templateId,
    favorite: entry.favorite,
    tags: entry.tags,
    fields,
  };
}