import { BUILTIN_TEMPLATES, getAllFields } from "../data/templates";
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

/** Las claves en camelCase ya son claves del frontend (entradas creadas por Vaultix). */
function isFrontendKey(key: string): boolean {
  return /^[a-z][a-zA-Z0-9]*$/.test(key);
}

function humanizeKey(key: string): string {
  return key
    .split(/[_\s]+/)
    .map((word) => (word ? `${word[0].toUpperCase()}${word.slice(1)}` : word))
    .join(" ");
}

function inferTemplateId(fields: Record<string, string>): string {
  if (fields.relyingParty || fields.credentialId || fields.userHandle || fields.publicKey || fields.privateKey) {
    return "passkey";
  }
  if (fields.cardNumber || fields.cardholder || fields.cvv) return "credit-card";
  if (fields.ssid) return "wifi";
  if (fields.content) return "secure-note";
  return "login";
}

function isBuiltinTemplate(id: string): boolean {
  return BUILTIN_TEMPLATES.some((template) => template.id === id);
}

export function mapRpcEntry(rpc: RpcEntry): VaultEntry {
  const fields: Record<string, string> = {};
  const extraFields: FieldDef[] = [];

  for (const field of rpc.fields) {
    const mapped = STANDARD_FIELD_MAP[field.key] ?? (isFrontendKey(field.key) ? field.key : null);
    if (mapped && !(mapped in fields)) {
      fields[mapped] = field.value;
      continue;
    }
    extraFields.push({
      key: field.key,
      label: humanizeKey(field.key),
      kind: field.protected ? "secret" : "text",
      sensitive: field.protected,
      section: "Campos personalizados",
    });
    if (!(field.key in fields)) {
      fields[field.key] = field.value;
    }
  }

  const templateId = rpc.templateId && isBuiltinTemplate(rpc.templateId) ? rpc.templateId : inferTemplateId(fields);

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

export function mapRpcEntries(entries: RpcEntry[]): VaultEntry[] {
  return entries.map(mapRpcEntry);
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