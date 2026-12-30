import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { open, save } from "@tauri-apps/plugin-dialog";
import { formatFileSize } from "../data/files";
import { formatRelativeTime } from "./format";
import type { Template } from "../types";

export interface RpcField {
  key: string;
  value: string;
  protected: boolean;
}

export interface RpcEntry {
  id: string;
  /** Carpeta de la entrada; Rust siempre lo envía, ausente = raíz. */
  groupId?: string | null;
  title: string;
  tags: string[];
  favorite: boolean;
  templateId: string | null;
  updatedAt: string | null;
  fields: RpcField[];
}

export interface VaultInfo {
  name: string;
  path: string;
  entryCount: number;
}

export interface RecentFileRaw {
  path: string;
  name: string;
  openedAt: string;
  sizeBytes: number | null;
  modifiedAt: string | null;
  exists: boolean;
}

export interface WifiConnectResult {
  status: "connected" | "already-configured";
  message: string;
}

export interface KdfInfo {
  algorithm: string;
  iterations: number | null;
  memoryBytes: number | null;
  parallelism: number | null;
}

export interface BackupSettings {
  enabled: boolean;
  directory: string;
  maxBackups: number;
  nameFormat: string;
}

/** Payload de escritura para crear o actualizar una entrada. */
export interface EntryWrites {
  title: string;
  templateId: string;
  favorite: boolean;
  tags: string[];
  fields: RpcField[];
  group: string | null;
}

/** Carpeta (grupo KDBX) de la bóveda, serializada para el frontend. */
export interface RpcGroup {
  id: string;
  name: string;
  parent: string | null;
}

export function groupsList(): Promise<RpcGroup[]> {
  return invoke<RpcGroup[]>("groups_list");
}

export function groupCreate(name: string, parent: string | null): Promise<RpcGroup> {
  return invoke<RpcGroup>("group_create", { name, parent });
}

export function groupRename(id: string, name: string): Promise<void> {
  return invoke<void>("group_rename", { id, name });
}

export function groupDelete(id: string): Promise<void> {
  return invoke<void>("group_delete", { id });
}

export function groupClone(id: string): Promise<void> {
  return invoke<void>("group_clone", { id });
}

export function isTauri(): boolean {
  return "__TAURI_INTERNALS__" in window;
}

export type KeyfileFormat = "raw" | "hex" | "auto";

export function vaultOpen(
  path: string,
  password: string,
  keyfile?: string | null,
  keyfileFormat?: KeyfileFormat | null,
): Promise<VaultInfo> {
  return invoke<VaultInfo>("vault_open", {
    path,
    password,
    keyfile: keyfile ?? null,
    keyfileFormat: keyfileFormat ?? null,
  });
}

export function vaultReload(): Promise<VaultInfo> {
  return invoke<VaultInfo>("vault_reload");
}

export function vaultCreate(
  path: string,
  password: string,
  keyfile?: string | null,
  keyfileFormat?: KeyfileFormat | null,
): Promise<VaultInfo> {
  return invoke<VaultInfo>("vault_create", {
    path,
    password,
    keyfile: keyfile ?? null,
    keyfileFormat: keyfileFormat ?? null,
  });
}

export function vaultSave(): Promise<void> {
  return invoke<void>("vault_save");
}

export function vaultClose(): Promise<void> {
  return invoke<void>("vault_close");
}

export function vaultKdfInfo(): Promise<KdfInfo> {
  return invoke<KdfInfo>("vault_kdf_info");
}

export function vaultTransformKdf(
  iterations: number,
  memoryMib: number,
  parallelism: number,
): Promise<KdfInfo> {
  return invoke<KdfInfo>("vault_transform_kdf", { iterations, memoryMib, parallelism });
}

export function backupSettingsGet(): Promise<BackupSettings> {
  return invoke<BackupSettings>("backup_settings_get");
}

export function backupSettingsSet(settings: BackupSettings): Promise<BackupSettings> {
  return invoke<BackupSettings>("backup_settings_set", { settings });
}

export function entriesList(): Promise<RpcEntry[]> {
  return invoke<RpcEntry[]>("entries_list");
}

export function entryCreate(entry: EntryWrites): Promise<RpcEntry> {
  return invoke<RpcEntry>("entry_create", { entry });
}

export function entryUpdate(id: string, entry: EntryWrites): Promise<RpcEntry> {
  return invoke<RpcEntry>("entry_update", { id, entry });
}

export function entryDelete(id: string, permanent = false): Promise<void> {
  return invoke<void>("entry_delete", { id, permanent });
}

/** Renombra (`replacement`) o elimina (`null`) una tag en todas las entradas. */
export function entriesUpdateTag(tag: string, replacement: string | null): Promise<number> {
  return invoke<number>("entries_update_tag", { tag, replacement });
}

/** Estado de la papelera de reciclaje del archivo KDBX abierto. */
export interface RecycleBinInfo {
  enabled: boolean;
  id: string | null;
  name: string | null;
  count: number;
}

export function recyclebinInfo(): Promise<RecycleBinInfo> {
  return invoke<RecycleBinInfo>("recyclebin_info");
}

export function entryRestore(id: string, group: string | null): Promise<void> {
  return invoke<void>("entry_restore", { id, group });
}

export function recyclebinEmpty(): Promise<void> {
  return invoke<void>("recyclebin_empty");
}

export function recentList(): Promise<RecentFileRaw[]> {
  return invoke<RecentFileRaw[]>("recent_list");
}

/** Mueve un `.kdbx` a la papelera del sistema operativo. */
export function fileTrash(path: string): Promise<void> {
  return invoke("file_trash", { path });
}

export function trayActive(): Promise<boolean> {
  return invoke("tray_active");
}

export function traySetEnabled(enabled: boolean): Promise<void> {
  return invoke("tray_set_enabled", { enabled });
}

export function traySetMenu(labels: {
  main: string;
  lock: string;
  quit: string;
  docs: string;
  settings: string;
}): Promise<void> {
  return invoke("tray_set_menu", labels);
}

export function windowSetCloseBehavior(minimize: boolean): Promise<void> {
  return invoke("window_set_close_behavior", { minimize });
}

export function windowSetMinimizeBehavior(hide: boolean, lock: boolean): Promise<void> {
  return invoke("window_set_minimize_behavior", { hide, lock });
}

export interface AgentStatus {
  running: boolean;
  socket: string;
}

export function sshAgentStart(passphrase?: string | null): Promise<AgentStatus> {
  return invoke("ssh_agent_start", { passphrase: passphrase ?? null });
}

export function sshAgentStop(): Promise<void> {
  return invoke("ssh_agent_stop");
}

export function sshAgentStatus(): Promise<AgentStatus> {
  return invoke("ssh_agent_status");
}

export function autoType(entryId: string): Promise<void> {
  return invoke("auto_type", { entryId });
}

export interface TransferSummary {
  format: string;
  path: string;
  entries: number;
}

export async function pickTransferFile(
  kind: "export" | "import",
  format: "csv" | "json",
): Promise<string | null> {
  const filters = [
    format === "csv"
      ? { name: "CSV", extensions: ["csv"] }
      : { name: "JSON", extensions: ["json"] },
  ];
  if (kind === "export") {
    const defaultPath = `vaultix-${new Date().toISOString().slice(0, 10)}.${format}`;
    const selected = await save({ defaultPath, filters });
    return typeof selected === "string" ? selected : null;
  }
  const selected = await open({ multiple: false, directory: false, filters });
  return typeof selected === "string" ? selected : null;
}

export function exportVault(format: "csv" | "json", path: string): Promise<TransferSummary> {
  return invoke("vault_export", { format, path });
}

export function importVault(format: "csv" | "json", path: string): Promise<TransferSummary> {
  return invoke("vault_import", { format, path });
}

/** Plantillas personalizadas persistidas del diseñador (JSON en el dir de config). */
export function customTemplatesList(): Promise<Template[]> {
  return invoke<Template[]>("custom_templates_list");
}

export function customTemplatesSave(template: Template): Promise<void> {
  return invoke("custom_templates_save", { template });
}

export function wifiConnect(ssid: string, password: string, security: string): Promise<WifiConnectResult> {
  return invoke<WifiConnectResult>("wifi_connect", { ssid, password, security });
}

export function keychainAvailable(): Promise<boolean> {
  return invoke<boolean>("keychain_available");
}

export function keychainStore(path: string, password: string): Promise<void> {
  return invoke<void>("keychain_store", { path, password });
}

export function keychainRead(path: string): Promise<string | null> {
  return invoke<string | null>("keychain_read", { path });
}

export function keychainDelete(path: string): Promise<void> {
  return invoke("keychain_delete", { path });
}

export interface PasskeyInfo {
  credentialId: string;
}

export interface PasskeyDone {
  ok: boolean;
  error?: string | null;
  vaultName?: string | null;
  entryCount?: number | null;
}

export interface PasskeyDiagnoseDone {
  ok: boolean;
  error?: string | null;
  createPrf?: boolean | null;
  assertPrf?: boolean | null;
}

export const PASSKEY_ENROLL_EVENT = "passkey-enroll-done";
export const PASSKEY_UNLOCK_EVENT = "passkey-unlock-done";
export const PASSKEY_DIAGNOSE_EVENT = "passkey-diagnose-done";

export function passkeyEnrollStart(): Promise<string> {
  return invoke("passkey_enroll_start");
}

export function passkeyDiagnoseStart(): Promise<string> {
  return invoke("passkey_diagnose_start");
}

export function passkeyUnlockStart(vaultPath: string): Promise<string> {
  return invoke("passkey_unlock_start", { vaultPath });
}

export function passkeyCancel(): Promise<void> {
  return invoke("passkey_cancel");
}

export function passkeyList(vaultPath: string): Promise<PasskeyInfo[]> {
  return invoke("passkey_list", { vaultPath });
}

export function passkeyRevoke(vaultPath: string, credentialId: string): Promise<void> {
  return invoke("passkey_revoke", { vaultPath, credentialId });
}

export interface AzureStatus {
  installed: boolean;
  loggedIn: boolean;
  account: string | null;
  subscription: string | null;
  tenant: string | null;
}

export interface AzureSubscription {
  name: string;
  id: string;
  isDefault: boolean;
  state: string;
}

export interface AzureVault {
  name: string;
  location: string | null;
  resourceGroup: string | null;
}

export interface AzureSecretMeta {
  name: string;
  enabled: boolean;
  contentType: string | null;
  tags: Record<string, string>;
  updated: string | null;
  secretId: string | null;
}

export interface AzureSecretDetail {
  value: string;
  tags: Record<string, string>;
  contentType: string | null;
  created: string | null;
  updated: string | null;
  activationAt: string | null;
  expiresAt: string | null;
  identifier: string | null;
}

export function azureStatus(): Promise<AzureStatus> {
  return invoke<AzureStatus>("azure_status");
}

export function azureLogin(): Promise<AzureStatus> {
  return invoke<AzureStatus>("azure_login");
}

export function azureLogout(): Promise<AzureStatus> {
  return invoke<AzureStatus>("azure_logout");
}

export function azureSubscriptions(): Promise<AzureSubscription[]> {
  return invoke<AzureSubscription[]>("azure_subscriptions");
}

export function azureVaultsList(subscription?: string | null): Promise<AzureVault[]> {
  return invoke<AzureVault[]>("azure_vaults_list", { subscription: subscription ?? null });
}

export function azureSecretsList(
  vault: string,
  subscription?: string | null,
): Promise<AzureSecretMeta[]> {
  return invoke<AzureSecretMeta[]>("azure_secrets_list", {
    vault,
    subscription: subscription ?? null,
  });
}

export function azureSecretGet(
  vault: string,
  name: string,
  subscription?: string | null,
): Promise<AzureSecretDetail> {
  return invoke<AzureSecretDetail>("azure_secret_get", {
    vault,
    name,
    subscription: subscription ?? null,
  });
}

export function azureSecretSet(
  vault: string,
  name: string,
  value: string,
  subscription?: string | null,
  tags?: Record<string, string> | null,
): Promise<void> {
  return invoke("azure_secret_set", {
    vault,
    name,
    value,
    subscription: subscription ?? null,
    tags: tags ?? {},
  });
}

export function azureSecretSetAttributes(
  vault: string,
  name: string,
  subscription?: string | null,
  tags?: Record<string, string> | null,
): Promise<void> {
  return invoke("azure_secret_set_attributes", {
    vault,
    name,
    subscription: subscription ?? null,
    tags: tags ?? {},
  });
}

export async function pickKdbxFile(): Promise<string | null> {
  const selected = await open({
    multiple: false,
    directory: false,
    filters: [{ name: "Bóvedas KDBX", extensions: ["kdbx"] }],
  });
  return typeof selected === "string" ? selected : null;
}

export async function pickKeyfile(): Promise<string | null> {
  const selected = await open({
    multiple: false,
    directory: false,
    title: "Elegí el archivo llave",
  });
  return typeof selected === "string" ? selected : null;
}

export async function pickDirectory(): Promise<string | null> {
  const selected = await open({
    multiple: false,
    directory: true,
    title: "Elegí el directorio de copias",
  });
  return typeof selected === "string" ? selected : null;
}

export async function pickSaveLocation(defaultName: string): Promise<string | null> {
  const selected = await save({
    defaultPath: defaultName,
    filters: [{ name: "Bóveda KDBX", extensions: ["kdbx"] }],
  });
  return typeof selected === "string" ? selected : null;
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!isTauri()) {
    window.open(url, "_blank", "noopener");
    return;
  }
  await openUrl(url);
}

export function recentToFile(raw: RecentFileRaw): import("../data/files").VaultFile {
  return {
    id: raw.path,
    name: raw.name,
    path: raw.path,
    size: raw.sizeBytes !== null ? formatFileSize(raw.sizeBytes) : "—",
    modifiedAt: raw.modifiedAt ? formatRelativeTime(raw.modifiedAt) : "—",
  };
}