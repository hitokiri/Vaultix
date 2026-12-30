import { useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { listen } from "@tauri-apps/api/event";
import { BookOpen, CalendarClock, Cloud, Languages, Lock, Moon, RefreshCw, Search, Settings as SettingsIcon, Sun, X } from "lucide-react";
import type {
  AzurePullOutcome,
  AzureUploadOutcome,
  CategoryId,
  Template,
  VaultData,
  VaultEntry,
} from "./types";
import { expiringWithin, formatAzureTags, stripFileEncodingTags } from "./lib/format";
import { disable as disableAutostart, enable as enableAutostart, isEnabled } from "@tauri-apps/plugin-autostart";
import { BUILTIN_TEMPLATES, CATEGORIES, getAllFields, getTemplate } from "./data/templates";
import { createEntry } from "./data/mockVault";
import {
  azureSecretGet,
  azureSecretSet,
  azureSecretSetAttributes,
  customTemplatesList,
  customTemplatesSave,
  entriesList,
  entryCreate,
  entryDelete,
  entriesUpdateTag,
  entryRestore,
  entryUpdate,
  groupClone,
  groupCreate,
  groupDelete,
  groupRename,
  groupsList,
  openExternalUrl,
  autoType,
  exportVault,
  importVault,
  passkeyDiagnoseStart,
  passkeyEnrollStart,
  passkeyList,
  passkeyRevoke,
  passkeyUnlockStart,
  pickTransferFile,
  recyclebinEmpty,
  recyclebinInfo,
  sshAgentStop,
  trayActive,
  traySetEnabled,
  traySetMenu,
  windowSetCloseBehavior,
  windowSetMinimizeBehavior,
  vaultClose,
  vaultCreate,
  vaultOpen,
  vaultReload,
  wifiConnect,
} from "./lib/tauri";
import type {
  AzureSecretDetail,
  RecycleBinInfo,
  RpcGroup,
  PasskeyDiagnoseDone,
  PasskeyDone,
  PasskeyInfo,
  RpcEntry,
} from "./lib/tauri";
import { PASSKEY_DIAGNOSE_EVENT, PASSKEY_ENROLL_EVENT, PASSKEY_UNLOCK_EVENT } from "./lib/tauri";
import { entryToWrites, mapRpcEntry, mapRpcEntries } from "./lib/vaultMapping";
import { withConditionalAccessHint } from "./lib/azureErrors";
import { checkForUpdate, installUpdate, openReleasePage, restartApp } from "./lib/updater";
import type { Update, UpdateProgress } from "./lib/updater";
import { useI18n } from "./lib/i18n";
import { useTheme } from "./lib/theme";
import { readIdleLockMinutes, useIdleLock, writeIdleLockMinutes } from "./lib/idleLock";
import { useSystemSessionLock } from "./lib/sessionLock";
import { useVaultFileChange } from "./lib/vaultFileChange";
import { hideWindow } from "./lib/window";
import { formatShortcut, isMacPlatform, readSettings, shortcutMatches, writeSettings } from "./lib/settings";
import type { Settings } from "./lib/settings";
import { SecurityMenu } from "./components/SecurityMenu";
import { Sidebar } from "./components/Sidebar";
import { EntryList } from "./components/EntryList";
import { EntryDetail } from "./components/EntryDetail";
import { EntryContextMenu } from "./components/EntryContextMenu";
import { NewEntryModal } from "./components/NewEntryModal";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { GroupContextMenu } from "./components/GroupContextMenu";
import { TagContextMenu } from "./components/TagContextMenu";
import { buildSuggestions } from "./lib/suggestions";
import { SettingsModal } from "./components/SettingsModal";
import { DocsModal } from "./components/DocsModal";
import { AutoTypeModal } from "./components/AutoTypeModal";
import { TemplateModal } from "./components/TemplateModal";
import { LockScreen } from "./components/LockScreen";
import { Toast } from "./components/Toast";
import { UpdateBanner } from "./components/UpdateBanner";
import type { UpdatePhase } from "./components/UpdateBanner";

type CategoryFilter = CategoryId | "all" | "favorites";
type ToastState = { id: number; message: string; tone: "success" | "info" };

interface RealUnlockOptions {
  path: string;
  password: string;
  keyfile?: string | null;
  keyfileFormat?: "raw" | "hex" | "auto" | null;
  create?: boolean;
}

const SECRET_SEARCH_KINDS = new Set(["password", "secret", "cvv", "pin", "privateKey", "totp"]);

const EMPTY_VAULT: VaultData = { name: "", entries: [], templates: BUILTIN_TEMPLATES };

export default function App() {
  const { t, lang, setLanguage } = useI18n();
  const { theme, toggleTheme } = useTheme();
  const [vault, setVault] = useState<VaultData>(EMPTY_VAULT);
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>("all");
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [groups, setGroups] = useState<RpcGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [recycleBin, setRecycleBin] = useState<RecycleBinInfo | null>(null);
  const [recycleOrigins, setRecycleOrigins] = useState<Record<string, string>>({});
  const [pendingEmpty, setPendingEmpty] = useState(false);
  const [groupEditor, setGroupEditor] = useState<{
    mode: "create" | "rename";
    id: string | null;
    parent: string | null;
    name: string;
  } | null>(null);
  const [groupContextMenu, setGroupContextMenu] = useState<{
    x: number;
    y: number;
    groupId: string;
  } | null>(null);
  const [pendingGroupDelete, setPendingGroupDelete] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [tagContextMenu, setTagContextMenu] = useState<{
    x: number;
    y: number;
    tag: string;
  } | null>(null);
  const [tagEditor, setTagEditor] = useState<{ from: string } | null>(null);
  const [pendingTagDelete, setPendingTagDelete] = useState<{ tag: string } | null>(null);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [entryEditing, setEntryEditing] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    entry: VaultEntry;
  } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    id: string;
    title: string;
    permanent: boolean;
  } | null>(null);
  const [locked, setLocked] = useState(true);
  const [trayAvailable, setTrayAvailable] = useState(false);
  const [idleLockMinutes, setIdleLockMinutes] = useState(readIdleLockMinutes);
  const [showNewEntry, setShowNewEntry] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState("Sincronizado · LAN");
  const [update, setUpdate] = useState<Update | null>(null);
  const [updatePhase, setUpdatePhase] = useState<UpdatePhase | null>(null);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgress | null>(null);
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);
  const [appVersion, setAppVersion] = useState("");
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [settings, setSettings] = useState<Settings>(readSettings);
  const showToolbarLabels = settings.toolbarButtonStyle === "icons-text";
  const [customTemplates, setCustomTemplates] = useState<Template[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const [vaultPath, setVaultPath] = useState<string | null>(null);
  const [passkeys, setPasskeys] = useState<PasskeyInfo[]>([]);
  const [expiryNotice, setExpiryNotice] = useState<{ titles: string[]; total: number } | null>(
    null,
  );
  const passkeyWaiter = useRef<((payload: PasskeyDone) => void) | null>(null);
  const diagnoseWaiter = useRef<((payload: PasskeyDiagnoseDone) => void) | null>(null);
  const [showDocs, setShowDocs] = useState(false);
  const [showAutoType, setShowAutoType] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  // Las plantillas del diseñador viven en el dir de config del sistema: se
  // cargan una vez y se mezclan con las integradas al abrir cada bóveda.
  useEffect(() => {
    let cancelled = false;
    customTemplatesList()
      .then((templates) => {
        if (!cancelled && Array.isArray(templates)) setCustomTemplates(templates);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    trayActive()
      .then((active) => {
        if (!cancelled) setTrayAvailable(active === true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Sincroniza el ajuste `trayIcon` con el backend y traduce el menú de la
  // bandeja en cada cambio de idioma.
  useEffect(() => {
    traySetEnabled(settings.trayIcon).catch(() => undefined);
    traySetMenu({
      main: t("Mostrar u ocultar la ventana"),
      lock: t("Bloquear la bóveda"),
      quit: t("Salir"),
      docs: t("Documentación"),
      settings: t("Ajustes"),
    }).catch(() => undefined);
  }, [t]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!copiedKey) return;
    const timer = window.setTimeout(() => setCopiedKey(null), 1500);
    return () => window.clearTimeout(timer);
  }, [copiedKey]);

  useEffect(() => {
    let cancelled = false;
    void checkForUpdate().then((found) => {
      if (!cancelled && found) {
        setUpdate(found);
        setUpdatePhase("available");
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    getVersion()
      .then((version) => {
        if (!cancelled) setAppVersion(version);
      })
      .catch(() => {
        if (!cancelled) setAppVersion("dev");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (locked) return;
    const isMac = isMacPlatform();
    const focusCombo = settings.shortcuts.focusSearch;
    const lockCombo = settings.shortcuts.lockVault;
    const settingsCombo = settings.shortcuts.openSettings;
    const docsCombo = settings.shortcuts.openDocs;
    const refreshCombo = settings.shortcuts.refreshVault;
    function onKeyDown(event: KeyboardEvent) {
      if (shortcutMatches(event, focusCombo, isMac)) {
        event.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (shortcutMatches(event, lockCombo, isMac)) {
        event.preventDefault();
        void handleLock();
        return;
      }
      if (shortcutMatches(event, settingsCombo, isMac)) {
        event.preventDefault();
        setShowSettings(true);
        return;
      }
      if (shortcutMatches(event, docsCombo, isMac)) {
        event.preventDefault();
        setShowDocs(true);
        return;
      }
      if (shortcutMatches(event, refreshCombo, isMac)) {
        event.preventDefault();
        refreshVaultRef.current();
        return;
      }
      if (event.key === "Escape" && document.activeElement === searchRef.current) {
        setSearch("");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    locked,
    settings.shortcuts.focusSearch,
    settings.shortcuts.lockVault,
    settings.shortcuts.openSettings,
    settings.shortcuts.openDocs,
    settings.shortcuts.refreshVault,
  ]);

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    void listen<{ action: string }>("tray-command", (event) => {
      if (cancelled) return;
      if (event.payload.action === "docs") setShowDocs(true);
      if (event.payload.action === "settings") setShowSettings(true);
    }).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    if (locked) return;
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    void listen("auto-type-request", () => {
      if (!cancelled) setShowAutoType(true);
    }).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [locked]);

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    void listen<{ message: string }>("auto-type-error", (event) => {
      if (!cancelled) showToast(event.payload.message, "info");
    }).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const unlistens: Array<Promise<() => void>> = [
      listen<PasskeyDone>(PASSKEY_ENROLL_EVENT, (event) => {
        if (!cancelled) passkeyWaiter.current?.(event.payload);
      }),
      listen<PasskeyDone>(PASSKEY_UNLOCK_EVENT, (event) => {
        if (!cancelled) passkeyWaiter.current?.(event.payload);
      }),
      listen<PasskeyDiagnoseDone>(PASSKEY_DIAGNOSE_EVENT, (event) => {
        if (!cancelled) diagnoseWaiter.current?.(event.payload);
      }),
    ];
    const fns: Array<() => void> = [];
    void Promise.all(unlistens).then((list) => {
      if (cancelled) list.forEach((fn) => fn());
      else fns.push(...list);
    });
    return () => {
      cancelled = true;
      fns.forEach((fn) => fn());
    };
  }, []);

  useEffect(() => {
    if (showSettings && vaultPath) void refreshPasskeys(vaultPath);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSettings, vaultPath]);

  useEffect(() => {
    document.documentElement.dataset.fontSize = settings.fontSize;
  }, [settings.fontSize]);

  useIdleLock(!locked, idleLockMinutes, () => {
    void handleLock();
  });

  useSystemSessionLock(!locked && settings.lockOnSessionLock, () => {
    void handleLock();
  });

  useEffect(() => {
    void windowSetCloseBehavior(settings.minimizeOnClose).catch(() => undefined);
  }, [settings.minimizeOnClose]);

  // El sondeo de minimizado vive en Rust: WebKitGTK pausa el JS al minimizar.
  useEffect(() => {
    void windowSetMinimizeBehavior(settings.hideOnMinimize, settings.lockOnMinimize).catch(
      () => undefined,
    );
  }, [settings.hideOnMinimize, settings.lockOnMinimize]);

  useVaultFileChange(!locked, () => {
    void handleVaultFileChanged();
  });

  async function handleVaultFileChanged() {
    if (entryEditing) {
      showToast(
        t("El archivo cambió externamente, pero hay una edición en curso; terminá para recargar."),
        "info",
      );
      return;
    }
    try {
      const info = await vaultReload();
      const entries = await entriesList();
      setVault({
        name: info.name,
        entries: mapRpcEntries(entries),
        templates: [...BUILTIN_TEMPLATES, ...customTemplates],
      });
      void loadGroups();
      void loadRecycleBin();
      setSelectedId((current) =>
        entries.some((entry) => entry.id === current) ? current : entries[0]?.id ?? null,
      );
      showToast(t("La bóveda se recargó tras un cambio externo."), "info");
    } catch (error) {
      showToast(errorMessage(error), "info");
    }
  }

  function handleIdleLockChange(minutes: number) {
    setIdleLockMinutes(minutes);
    writeIdleLockMinutes(minutes);
  }

  /** Refresca la lista tras importar secretos desde Azure Key Vault. */
  async function handleAzureImported(count: number) {
    try {
      const entries = await entriesList();
      setVault((current) => ({ ...current, entries: mapRpcEntries(entries) }));
      setSelectedId((current) =>
        entries.some((entry) => entry.id === current) ? current : entries[0]?.id ?? null,
      );
      showToast(
        count === 1
          ? t("1 entrada importada de Azure Key Vault.")
          : t("{count} entradas importadas de Azure Key Vault.", { count }),
      );
    } catch (error) {
      showToast(errorMessage(error), "info");
    }
  }

  /** Refresca la lista tras actualizar entradas desde Azure Key Vault. */
  async function handleAzureUpdated(count: number) {
    try {
      const entries = await entriesList();
      setVault((current) => ({ ...current, entries: mapRpcEntries(entries) }));
      setSelectedId((current) =>
        entries.some((entry) => entry.id === current) ? current : entries[0]?.id ?? null,
      );
      showToast(
        count === 1
          ? t("1 entrada actualizada desde Azure Key Vault.")
          : t("{count} entradas actualizadas desde Azure Key Vault.", { count }),
      );
    } catch (error) {
      showToast(errorMessage(error), "info");
    }
  }

  const fieldSuggestions = useMemo(
    () => buildSuggestions(vault.entries, vault.templates),
    [vault.entries, vault.templates],
  );

  const filteredEntries = useMemo(() => {
    let result = vault.entries;

    // Fuera de la vista de papelera, lo reciclado no se muestra en raíz,
    // categorías ni etiquetas (como KeePassXC: solo dentro del nodo).
    const binId = recycleBin?.id ?? null;
    if (binId && selectedGroupId !== binId) {
      result = result.filter((entry) => entry.groupId !== binId);
    }

    if (selectedCategory === "favorites") {
      result = result.filter((entry) => entry.favorite);
    } else if (selectedCategory !== "all") {
      const templateIds = new Set(
        vault.templates.filter((template) => template.category === selectedCategory).map((template) => template.id),
      );
      result = result.filter((entry) => templateIds.has(entry.templateId));
    }

    if (selectedTag) {
      result = result.filter((entry) => entry.tags.includes(selectedTag));
    }

    if (selectedGroupId) {
      result = result.filter((entry) => entry.groupId === selectedGroupId);
    }

    const query = search.trim().toLowerCase();
    if (query) {
      result = result.filter((entry) => {
        if (entry.title.toLowerCase().includes(query)) return true;
        if (entry.tags.some((tag) => tag.toLowerCase().includes(query))) return true;
        const template = getTemplate(vault.templates, entry.templateId);
        const fields = getAllFields(entry, template);
        return fields.some((field) => {
          if (field.sensitive || SECRET_SEARCH_KINDS.has(field.kind)) return false;
          const value = entry.fields[field.key] ?? "";
          return value.toLowerCase().includes(query);
        });
      });
    }

    return [...result].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [vault.entries, vault.templates, selectedCategory, selectedTag, selectedGroupId, search, recycleBin?.id]);

  const selectedEntry = filteredEntries.find((entry) => entry.id === selectedId) ?? filteredEntries[0] ?? null;
  const selectedTemplate = selectedEntry ? getTemplate(vault.templates, selectedEntry.templateId) : null;

  // Refs para que los atajos lean el estado actual sin re-suscribirse en cada
  // cambio de la lista.
  const selectionRef = useRef({
    entries: [] as VaultEntry[],
    selectedId: null as string | null,
  });
  const refreshVaultRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    selectionRef.current = { entries: filteredEntries, selectedId };
    refreshVaultRef.current = () => void handleVaultFileChanged();
  });

  function moveSelection(step: number) {
    const entries = selectionRef.current.entries;
    if (entries.length === 0) return;
    const current = entries.findIndex((entry) => entry.id === selectionRef.current.selectedId);
    const nextIndex =
      current === -1
        ? step > 0
          ? 0
          : entries.length - 1
        : Math.min(entries.length - 1, Math.max(0, current + step));
    setSelectedId(entries[nextIndex].id);
  }

  // Atajos sobre la entrada seleccionada: se ignoran mientras se escribe en
  // un campo de texto para no pelear con el editor ni con la búsqueda.
  useEffect(() => {
    if (locked || !selectedEntry || !selectedTemplate) return;
    const isMac = isMacPlatform();
    const combos = settings.shortcuts;
    const fields = getAllFields(selectedEntry, selectedTemplate);
    const passwordField =
      fields.find((field) => field.kind === "password") ??
      fields.find((field) => field.kind === "secret");
    const usernameField = fields.find((field) => field.kind === "username");

    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const inTextControl =
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (inTextControl) return;

      if (shortcutMatches(event, combos.newEntry, isMac)) {
        event.preventDefault();
        setShowNewEntry(true);
        return;
      }
      if (shortcutMatches(event, combos.deleteEntry, isMac)) {
        event.preventDefault();
        void handleDeleteEntry(selectedEntry.id, false);
        return;
      }
      if (shortcutMatches(event, combos.copyPassword, isMac) && passwordField) {
        event.preventDefault();
        handleCopy(passwordField.label, selectedEntry.fields[passwordField.key] ?? "");
        return;
      }
      if (shortcutMatches(event, combos.copyUsername, isMac) && usernameField) {
        event.preventDefault();
        handleCopy(usernameField.label, selectedEntry.fields[usernameField.key] ?? "");
        return;
      }
      if (shortcutMatches(event, combos.toggleFavorite, isMac)) {
        event.preventDefault();
        void handleToggleFavorite(selectedEntry.id);
        return;
      }
      if (shortcutMatches(event, combos.nextEntry, isMac)) {
        event.preventDefault();
        moveSelection(1);
        return;
      }
      if (shortcutMatches(event, combos.prevEntry, isMac)) {
        event.preventDefault();
        moveSelection(-1);
        return;
      }
      if (shortcutMatches(event, combos.editEntry, isMac)) {
        event.preventDefault();
        setEntryEditing(true);
        return;
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [locked, selectedEntry, selectedTemplate, vault.templates, settings.shortcuts]);

  const searchShortcutLabel = formatShortcut(settings.shortcuts.focusSearch, isMacPlatform());

  const heading = selectedTag
    ? `#${selectedTag}`
    : selectedGroupId
      ? selectedGroupId === recycleBin?.id
        ? (recycleBin?.name ?? "Recycle bin")
        : (groups.find((group) => group.id === selectedGroupId)?.name ?? "Carpetas")
      : selectedCategory === "all"
        ? "Todos los secretos"
        : selectedCategory === "favorites"
          ? "Favoritos"
          : CATEGORIES.find((category) => category.id === selectedCategory)?.label ?? "Entradas";

  function tagLinesToKey(text: string): string {
    const pairs: string[] = [];
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) {
        continue;
      }
      const separator = trimmed.indexOf(":");
      const name = (separator === -1 ? trimmed : trimmed.slice(0, separator)).trim();
      const value = (separator === -1 ? "" : trimmed.slice(separator + 1)).trim();
      // Aquí NO se filtra `file-encoding`: una entrada vieja que todavía lo
      // traiga debe marcarse como distinta para que el pull la saneé.
      pairs.push(`${name}=${value}`);
    }
    return pairs.sort((a, b) => a.localeCompare(b)).join("|");
  }

  function tagsToKey(tags: Record<string, string>): string {
    return Object.entries(tags)
      .filter(([name]) => name !== "file-encoding")
      .map(([name, value]) => `${name}=${value}`)
      .sort((a, b) => a.localeCompare(b))
      .join("|");
  }

  async function handleAzurePull(
    entry: VaultEntry,
    selectedSubscription?: string | null,
  ): Promise<AzurePullOutcome> {
    const vault = (entry.fields["kvVault"] ?? "").trim();
    if (!vault) {
      return { error: t("Elegí un Key Vault de destino."), changed: [], fields: {} };
    }
    const subscription = selectedSubscription || entry.fields["kvSubscriptionId"] || null;
    try {
      const detail = await azureSecretGet(vault, entry.title, subscription);
      const changed: string[] = [];
      const fields: Record<string, string> = {};
      const track = (label: string, local: string, cloud: string, key: string) => {
        if (local !== cloud) {
          changed.push(label);
          fields[key] = cloud;
        }
      };
      track(t("Valor del secreto"), entry.fields["kvValue"] ?? "", detail.value, "kvValue");
      if (tagLinesToKey(entry.fields["kvTags"] ?? "") !== tagsToKey(detail.tags)) {
        changed.push(t("Tags"));
        fields.kvTags = formatAzureTags(detail.tags);
      }
      track(
        t("Content type"),
        entry.fields["kvContentType"] ?? "",
        detail.contentType ?? "",
        "kvContentType",
      );
      track(
        t("Identificador"),
        entry.fields["kvIdentifier"] ?? "",
        detail.identifier ?? "",
        "kvIdentifier",
      );
      track(t("Creado"), entry.fields["kvCreated"] ?? "", detail.created ?? "", "kvCreated");
      track(t("Actualizado"), entry.fields["kvUpdated"] ?? "", detail.updated ?? "", "kvUpdated");
      track(
        t("Activo desde"),
        entry.fields["kvActivationAt"] ?? "",
        detail.activationAt ?? "",
        "kvActivationAt",
      );
      track(t("Expira"), entry.fields["kvExpiresAt"] ?? "", detail.expiresAt ?? "", "kvExpiresAt");
      return { error: null, changed, fields };
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : String(error),
        changed: [],
        fields: {},
      };
    }
  }

  async function handleAzureUpload(
    entry: VaultEntry,
    selectedSubscription?: string | null,
  ): Promise<AzureUploadOutcome> {
    const vault = (entry.fields["kvVault"] ?? "").trim();
    const value = entry.fields["kvValue"] ?? "";
    if (!vault || !value) {
      return {
        error: t("El secreto de Azure necesita el campo Key Vault y el valor."),
        fields: {},
      };
    }
    const tags: Record<string, string> = {};
    for (const line of (entry.fields["kvTags"] ?? "").split("\n")) {
      const trimmedLine = line.trim();
      if (!trimmedLine) {
        continue;
      }
      const separator = trimmedLine.indexOf(":");
      const name = separator === -1 ? trimmedLine : trimmedLine.slice(0, separator).trim();
      const tagValue = separator === -1 ? "" : trimmedLine.slice(separator + 1).trim();
      // `file-encoding` lo stampa el CLI az en todo `secret set --file` y no se
      // puede evitar: Vaultix no la gestiona, así que se ignora en todas las
      // direcciones (lectura, comparación y escritura) y se borra tras escribir.
      if (name === "file-encoding") {
        continue;
      }
      if (/\s/.test(name) || /\s/.test(tagValue)) {
        return { error: t("Las etiquetas no pueden contener espacios."), fields: {} };
      }
      tags[name] = tagValue;
    }
    const subscription = selectedSubscription || entry.fields["kvSubscriptionId"] || null;
    try {
      let cloud: AzureSecretDetail | null = null;
      try {
        cloud = await azureSecretGet(vault, entry.title, subscription);
      } catch {
        // Sin lectura previa se asume valor nuevo: se escribe una versión nueva.
      }
      if (cloud && cloud.value === value) {
        // Solo cambiaron las tags: se actualizan en la versión actual (sin
        // crear una nueva) fusionándolas con las que ya existen en la cloud,
        // descartando el `file-encoding` que stampó az.
        const cloudTags: Record<string, string> = {};
        for (const [tagName, tagValue] of Object.entries(cloud.tags)) {
          if (tagName !== "file-encoding") {
            cloudTags[tagName] = tagValue;
          }
        }
        const merged: Record<string, string> = { ...cloudTags, ...tags };
        const sameTags =
          Object.keys(merged).length === Object.keys(cloud.tags).length &&
          Object.entries(merged).every(([name, val]) => cloud!.tags[name] === val);
        if (sameTags) {
          showToast(t("El secreto ya está sincronizado con Azure."));
          return { error: null, fields: {} };
        }
        await azureSecretSetAttributes(vault, entry.title, subscription, merged);
        showToast(
          t("Etiquetas actualizadas en la versión actual de «{vault}».", { vault }),
        );
      } else {
        await azureSecretSet(vault, entry.title, value, subscription, tags);
        showToast(t("Secreto «{name}» escrito en «{vault}».", { name: entry.title, vault }));
        // az agrega `file-encoding` en todo `secret set --file`: se quita en
        // seguida para que la versión nueva quede solo con las tags de la entrada.
        try {
          await azureSecretSetAttributes(vault, entry.title, subscription, tags);
        } catch {
          // Best-effort: el secreto ya quedó escrito.
        }
      }
      const fields: Record<string, string> = {};
      try {
        const detail = await azureSecretGet(vault, entry.title, subscription);
        if (detail.identifier) fields.kvIdentifier = detail.identifier;
        if (detail.contentType) fields.kvContentType = detail.contentType;
        if (detail.created) fields.kvCreated = detail.created;
        if (detail.updated) fields.kvUpdated = detail.updated;
        if (detail.activationAt) fields.kvActivationAt = detail.activationAt;
        if (detail.expiresAt) fields.kvExpiresAt = detail.expiresAt;
        fields.kvTags = formatAzureTags(detail.tags);
      } catch {
        // Los metadatos son un extra: si fallan, la subida ya quedó hecha.
      }
      return { error: null, fields };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        error: withConditionalAccessHint(
          message,
          t(
            "Pista: tu organización bloqueó la emisión del token por Acceso Condicional; volvé a iniciar sesión en Azure (Ajustes → Azure Key Vault) o pedí a tu administrador revisar la política.",
          ),
        ),
        fields: {},
      };
    }
  }

  function showToast(message: string, tone: "success" | "info" = "success") {
    setToast({ id: Date.now(), message, tone });
  }

  useEffect(() => {
    isEnabled()
      .then((enabled) => {
        if (enabled === settings.autostart) return;
        if (settings.autostart) void enableAutostart();
        else void disableAutostart();
      })
      .catch(() => undefined);
  }, [settings.autostart]);

  function maybeWarnExpiry(entries: VaultEntry[]) {
    const days = settings.expiryWarnDays;
    if (days <= 0) return;
    const soon = entries.filter((entry) => expiringWithin(entry.expiresAt, days));
    if (soon.length === 0) return;
    setExpiryNotice({ titles: soon.slice(0, 8).map((entry) => entry.title), total: soon.length });
  }

  async function handleRealUnlock(options: RealUnlockOptions): Promise<string | null> {
    try {
      const info = options.create
        ? await vaultCreate(options.path, options.password, options.keyfile, options.keyfileFormat)
        : await vaultOpen(options.path, options.password, options.keyfile, options.keyfileFormat);
      setVaultPath(info.path);
      void refreshPasskeys(info.path);
      const entries = await entriesList();
      setVault({
        name: info.name,
        entries: mapRpcEntries(entries),
        templates: [...BUILTIN_TEMPLATES, ...customTemplates],
      });
      setSelectedCategory("all");
      setSelectedTag(null);
      setSelectedGroupId(null);
      setSearch("");
      setSelectedId(entries[0]?.id ?? null);
      void loadGroups();
      void loadRecycleBin();
      maybeWarnExpiry(mapRpcEntries(entries));
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }

  async function handleLock() {
    sshAgentStop().catch(() => undefined);
    try {
      await vaultClose();
    } catch {
      // cerrar la sesión falló; bloqueamos igual
    }
    setVaultPath(null);
    setPasskeys([]);
    setLocked(true);
  }

  async function refreshPasskeys(path: string) {
    try {
      setPasskeys(await passkeyList(path));
    } catch {
      setPasskeys([]);
    }
  }

  function waitPasskeyDone(): Promise<PasskeyDone> {
    return new Promise((resolve) => {
      passkeyWaiter.current = resolve;
    });
  }

  async function handlePasskeyUnlock(path: string): Promise<string | null> {
    try {
      const url = await passkeyUnlockStart(path);
      await openExternalUrl(url);
      const result = await waitPasskeyDone();
      passkeyWaiter.current = null;
      if (!result.ok) {
        return result.error ?? t("No se pudo desbloquear con passkey.");
      }
      const entries = await entriesList();
      setVault({
        name: result.vaultName ?? "",
        entries: mapRpcEntries(entries),
        templates: [...BUILTIN_TEMPLATES, ...customTemplates],
      });
      setSelectedCategory("all");
      setSelectedTag(null);
      setSearch("");
      setSelectedId(entries[0]?.id ?? null);
      setVaultPath(path);
      void refreshPasskeys(path);
      maybeWarnExpiry(mapRpcEntries(entries));
      return null;
    } catch (error) {
      passkeyWaiter.current = null;
      return error instanceof Error ? error.message : String(error);
    }
  }

  async function handleEnrollPasskey() {
    if (!vaultPath) return;
    try {
      const url = await passkeyEnrollStart();
      await openExternalUrl(url);
      const result = await waitPasskeyDone();
      passkeyWaiter.current = null;
      if (!result.ok) {
        showToast(result.error ?? t("No se pudo registrar la passkey."), "info");
        return;
      }
      showToast(t("Passkey registrada."));
      await refreshPasskeys(vaultPath);
    } catch {
      passkeyWaiter.current = null;
      showToast(t("No se pudo registrar la passkey."), "info");
    }
  }

  function waitDiagnoseDone(): Promise<PasskeyDiagnoseDone> {
    return new Promise((resolve) => {
      diagnoseWaiter.current = resolve;
    });
  }

  function diagnoseVerdict(result: PasskeyDiagnoseDone): string {
    if (result.createPrf && result.assertPrf) {
      return "Diagnóstico PRF: create() y get() devolvieron PRF.";
    }
    if (!result.createPrf && result.assertPrf) {
      return "Diagnóstico PRF: solo get() devolvió PRF.";
    }
    if (result.createPrf && !result.assertPrf) {
      return "Diagnóstico PRF: solo create() devolvió PRF.";
    }
    return "Diagnóstico PRF: create() y get() no devolvieron PRF.";
  }

  async function handleDiagnosePasskey() {
    try {
      const url = await passkeyDiagnoseStart();
      await openExternalUrl(url);
      const result = await waitDiagnoseDone();
      diagnoseWaiter.current = null;
      if (!result.ok) {
        showToast(result.error ?? t("No se pudo completar el diagnóstico."), "info");
        return;
      }
      showToast(t(diagnoseVerdict(result)));
    } catch {
      diagnoseWaiter.current = null;
      showToast(t("No se pudo completar el diagnóstico."), "info");
    }
  }

  async function handleRevokePasskey(credentialId: string) {
    if (!vaultPath) return;
    try {
      await passkeyRevoke(vaultPath, credentialId);
      setPasskeys(await passkeyList(vaultPath));
      showToast(t("Passkey eliminada."), "info");
    } catch {
      showToast(t("No se pudo eliminar la passkey."), "info");
    }
  }

  async function handleConnectWifi(entry: VaultEntry): Promise<string | null> {
    try {
      const result = await wifiConnect(
        entry.fields.ssid ?? "",
        entry.fields.password ?? "",
        entry.fields.security ?? "WPA2",
      );
      showToast(result.message, result.status === "connected" ? "success" : "info");
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }

  function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  function replaceEntry(mapped: VaultEntry) {
    setVault((current) => ({
      ...current,
      entries: current.entries.map((entry) => (entry.id === mapped.id ? mapped : entry)),
    }));
  }

  /** Persiste una entrada editada en la bóveda real; null si falló (ya se avisó). */
  async function realUpdate(id: string, updated: VaultEntry): Promise<RpcEntry | null> {
    try {
      return await entryUpdate(
        id,
        entryToWrites(updated, getTemplate(vault.templates, updated.templateId)),
      );
    } catch (error) {
      showToast(errorMessage(error), "info");
      return null;
    }
  }

  function handleSelectCategory(category: CategoryFilter) {
    setSelectedCategory(category);
    setSelectedTag(null);
    setSelectedGroupId(null);
  }

  function handleSelectTag(tag: string | null) {
    setSelectedTag(tag);
    setSelectedCategory("all");
  }

  async function handleToggleFavorite(id: string) {
    const target = vault.entries.find((entry) => entry.id === id);
    if (!target) return;
    const updated: VaultEntry = { ...target, favorite: !target.favorite };

    const rpc = await realUpdate(id, updated);
    if (!rpc) return;
    replaceEntry(mapRpcEntry(rpc, vault.templates));
    showToast(target.favorite ? t("Quitado de favoritos") : t("Agregado a favoritos"));
  }

  async function handleSaveEntry(updated: VaultEntry) {
    // Sanear entradas viejas: el `file-encoding` que stampó az no debe
    // quedar persistido en el KDBX (mobile lo leería tal cual).
    const cleanedTags = updated.fields["kvTags"]
      ? stripFileEncodingTags(updated.fields["kvTags"])
      : null;
    const sanitized: VaultEntry =
      cleanedTags !== null && cleanedTags !== updated.fields["kvTags"]
        ? { ...updated, fields: { ...updated.fields, kvTags: cleanedTags } }
        : updated;
    const rpc = await realUpdate(sanitized.id, sanitized);
    if (!rpc) return;
    replaceEntry(mapRpcEntry(rpc, vault.templates));
    setSelectedId(updated.id);
    showToast(t("Cambios guardados"));
  }

  async function handleDeleteEntry(id: string, permanent: boolean) {
    const target = vault.entries.find((entry) => entry.id === id);
    if (!target) return;
    if (permanent || settings.confirmDelete) {
      setPendingDelete({ id: target.id, title: target.title, permanent });
      return;
    }
    await deleteEntryById(id, permanent);
  }

  function handleDeleteToRecycle(id: string) {
    void handleDeleteEntry(id, false);
  }

  async function deleteEntryById(id: string, permanent: boolean) {
    const target = vault.entries.find((entry) => entry.id === id);
    if (target) rememberRecycleOrigin(target);
    try {
      await entryDelete(id, permanent);
    } catch (error) {
      showToast(errorMessage(error), "info");
      return;
    }
    void loadRecycleBin();
    const entries = await entriesList();
    setVault((current) => ({ ...current, entries: mapRpcEntries(entries) }));
    if (permanent && selectedId === id) {
      setSelectedId(entries[0]?.id ?? null);
    }
    showToast(permanent ? t("Entrada eliminada") : t("Entrada movida a la papelera."));
  }

  /** Carga las carpetas (grupos KDBX); si falla, el árbol queda vacío. */
  async function loadGroups() {
    try {
      setGroups(await groupsList());
    } catch {
      setGroups([]);
    }
  }

  /** Carga el estado de la papelera de reciclaje del archivo abierto. */
  async function loadRecycleBin() {
    try {
      setRecycleBin(await recyclebinInfo());
    } catch {
      setRecycleBin(null);
    }
  }

  const inRecycleBin = selectedGroupId !== null && selectedGroupId === recycleBin?.id;
  const contextGroup = groupContextMenu
    ? (groups.find((group) => group.id === groupContextMenu.groupId) ?? null)
    : null;

  /** Recuerda la carpeta original de una entrada que se recicla, para poder restaurarla. */
  function rememberRecycleOrigin(entry: VaultEntry) {
    if (!entry.groupId || entry.groupId === recycleBin?.id) return;
    const groupId = entry.groupId;
    setRecycleOrigins((current) => ({ ...current, [entry.id]: groupId }));
  }

  async function handleMoveEntryToGroup(entryId: string, groupId: string | null) {
    const entry = vault.entries.find((item) => item.id === entryId);
    if (!entry) return;
    const template = getTemplate(vault.templates, entry.templateId);
    const writes = entryToWrites(entry, template);
    writes.group = groupId;
    try {
      await entryUpdate(entry.id, writes);
    } catch (error) {
      showToast(errorMessage(error), "info");
      return;
    }
    const entries = await entriesList();
    setVault((current) => ({ ...current, entries: mapRpcEntries(entries) }));
    const name = groupId ? (groups.find((group) => group.id === groupId)?.name ?? null) : null;
    showToast(name ? t("Entrada movida a «{name}».", { name }) : t("Entrada movida a la raíz."));
  }

  async function handleRestoreEntry(entry: VaultEntry) {
    try {
      await entryRestore(entry.id, recycleOrigins[entry.id] ?? null);
    } catch (error) {
      showToast(errorMessage(error), "info");
      return;
    }
    setRecycleOrigins((current) => {
      const next = { ...current };
      delete next[entry.id];
      return next;
    });
    const entries = await entriesList();
    setVault((current) => ({ ...current, entries: mapRpcEntries(entries) }));
    void loadRecycleBin();
    showToast(t("Entrada restaurada."));
  }

  async function emptyRecycleBin() {
    try {
      await recyclebinEmpty();
    } catch (error) {
      showToast(errorMessage(error), "info");
      return;
    }
    const entries = await entriesList();
    setVault((current) => ({ ...current, entries: mapRpcEntries(entries) }));
    void loadRecycleBin();
    showToast(t("Papelera vaciada."));
  }

  function handleSelectGroup(id: string | null) {
    setSelectedGroupId(id);
    setSelectedCategory("all");
    setSelectedTag(null);
  }

  /** Envía el editor en línea de carpetas (crear o renombrar). */
  async function handleGroupEditorSubmit(name: string) {
    const editor = groupEditor;
    setGroupEditor(null);
    if (!editor) return;
    try {
      if (editor.mode === "create") {
        await groupCreate(name, editor.parent);
        showToast(t("Carpeta «{name}» creada.", { name }));
      } else if (editor.id) {
        await groupRename(editor.id, name);
      }
    } catch (error) {
      showToast(errorMessage(error), "info");
      return;
    }
    await refreshGroups();
  }

  async function handleCloneGroup(id: string) {
    try {
      await groupClone(id);
    } catch (error) {
      showToast(errorMessage(error), "info");
      return;
    }
    await refreshGroups();
    showToast(t("Carpeta clonada."));
  }

  async function handleDeleteGroup(id: string) {
    try {
      await groupDelete(id);
    } catch (error) {
      showToast(errorMessage(error), "info");
      return;
    }
    if (selectedGroupId === id) setSelectedGroupId(null);
    await refreshGroups();
    showToast(t("Carpeta eliminada."));
  }

  /** Recarga carpetas, papelera y entradas tras un cambio de estructura. */
  async function refreshGroups() {
    const entries = await entriesList();
    setVault((current) => ({ ...current, entries: mapRpcEntries(entries) }));
    void loadGroups();
    void loadRecycleBin();
  }

  function handleNewFolder() {
    setGroupEditor({ mode: "create", id: null, parent: selectedGroupId, name: "" });
  }

  function handleGroupContextMenu(event: ReactMouseEvent, groupId: string) {
    event.preventDefault();
    setGroupContextMenu({ x: event.clientX, y: event.clientY, groupId });
  }

  function handleTagContextMenu(event: ReactMouseEvent, tag: string) {
    event.preventDefault();
    setTagContextMenu({ x: event.clientX, y: event.clientY, tag });
  }

  async function reloadVaultEntries() {
    const entries = await entriesList();
    setVault((current) => ({ ...current, entries: mapRpcEntries(entries) }));
  }

  async function handleRenameTag(newName: string) {
    const from = tagEditor?.from;
    setTagEditor(null);
    if (!from || newName === from) return;
    try {
      await entriesUpdateTag(from, newName);
      await reloadVaultEntries();
      if (selectedTag === from) setSelectedTag(newName);
      showToast(t("Etiqueta renombrada a «{tag}».", { tag: newName }));
    } catch (error) {
      showToast(errorMessage(error), "info");
    }
  }

  async function confirmTagDelete() {
    const tag = pendingTagDelete?.tag;
    setPendingTagDelete(null);
    if (!tag) return;
    try {
      await entriesUpdateTag(tag, null);
      await reloadVaultEntries();
      if (selectedTag === tag) setSelectedTag(null);
      showToast(t("Etiqueta «{tag}» eliminada.", { tag }));
    } catch (error) {
      showToast(errorMessage(error), "info");
    }
  }

  async function handleCreateEntry(templateId: string, title: string) {
    const draft = { ...createEntry(templateId, title, ""), groupId: selectedGroupId };
    let rpc: RpcEntry;
    try {
      rpc = await entryCreate(entryToWrites(draft, getTemplate(vault.templates, templateId)));
    } catch (error) {
      showToast(errorMessage(error), "info");
      return;
    }
    const created = mapRpcEntry(rpc, vault.templates);
    setVault((current) => ({ ...current, entries: [created, ...current.entries] }));
    setSelectedCategory("all");
    setSelectedTag(null);
    setSearch("");
    setSelectedId(created.id);
    setShowNewEntry(false);
    showToast(t("Entrada creada"));
  }

  function handleCreateTemplate(template: Template) {
    setVault((current) => ({ ...current, templates: [...current.templates, template] }));
    setCustomTemplates((current) => [...current, template]);
    void customTemplatesSave(template).catch(() => undefined);
    showToast(t("Plantilla “{name}” creada", { name: template.name }));
  }

  function handleCopy(label: string, value: string) {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(value).catch(() => undefined);
      if (settings.clearClipboardSeconds > 0) {
        const seconds = settings.clearClipboardSeconds;
        window.setTimeout(() => {
          void navigator.clipboard?.writeText("").catch(() => undefined);
        }, seconds * 1000);
      }
    }
    setCopiedKey(label);
    showToast(t("{label} copiado", { label: t(label) }));
  }

  function handleSettingsChange(patch: Partial<Settings>) {
    if (patch.trayIcon !== undefined) {
      traySetEnabled(patch.trayIcon).catch(() => undefined);
    }
    setSettings((current) => {
      const next: Settings = {
        ...current,
        ...patch,
        shortcuts: { ...current.shortcuts, ...patch.shortcuts },
      };
      writeSettings(next);
      return next;
    });
  }

  function handleAutoTypePick(entryId: string) {
    setShowAutoType(false);
    autoType(entryId).catch(() => showToast(t("No se pudo ejecutar Auto-Type."), "info"));
  }

  async function handleTransfer(kind: "export" | "import", format: "csv" | "json") {
    let path: string | null = null;
    try {
      path = await pickTransferFile(kind, format);
    } catch {
      return;
    }
    if (!path) return;
    try {
      const summary =
        kind === "export" ? await exportVault(format, path) : await importVault(format, path);
      if (kind === "import") {
        const entries = await entriesList();
        setVault((current) => ({ ...current, entries: mapRpcEntries(entries) }));
      }
      showToast(
        kind === "export"
          ? t("Se exportaron {count} entradas", { count: summary.entries })
          : t("Se importaron {count} entradas", { count: summary.entries }),
      );
    } catch {
      showToast(
        kind === "export"
          ? t("No se pudo exportar la bóveda.")
          : t("No se pudo importar el archivo."),
        "info",
      );
    }
  }

  function handleEntryDoubleClick(entry: VaultEntry) {
    if (settings.doubleClickAction === "none") return;
    const template = getTemplate(vault.templates, entry.templateId);
    const urlField = getAllFields(entry, template).find((field) => field.kind === "url");
    const url = urlField ? entry.fields[urlField.key] ?? "" : "";
    if (!url) return;
    if (settings.doubleClickAction === "copyUrl") {
      handleCopy(urlField?.label ?? "URL", url);
      return;
    }
    openExternalUrl(url)
      .then(() => {
        if (trayAvailable) hideWindow();
      })
      .catch(() => showToast(t("No se pudo abrir el enlace."), "info"));
  }

  function handleSync() {
    if (syncing) return;
    setSyncing(true);
    setSyncStatus("Sincronizando…");
    window.setTimeout(() => {
      setSyncing(false);
      setSyncStatus("Sincronizado · LAN");
      showToast(t("Vault sincronizado (simulado)"), "info");
    }, 900);
  }

  async function handleCheckForUpdates() {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    const found = await checkForUpdate();
    setCheckingUpdate(false);
    if (found) {
      setUpdate(found);
      setUpdatePhase("available");
    } else {
      showToast(t("No hay versiones nuevas por ahora"), "info");
    }
  }

  async function handleInstallUpdate() {
    if (!update) return;
    setUpdatePhase("downloading");
    setUpdateMessage(null);
    try {
      await installUpdate(update, setUpdateProgress);
      setUpdatePhase("installing");
      await restartApp();
    } catch (error) {
      setUpdatePhase("error");
      setUpdateMessage(errorMessage(error));
    }
  }

  if (locked) {
    return (
      <LockScreen
        vaultName={vault.name}
        appVersion={appVersion}
        onUnlock={() => setLocked(false)}
        onRealUnlock={handleRealUnlock}
        onPasskeyUnlock={handlePasskeyUnlock}
        autoUnlockLast={settings.openLastVault}
      />
    );
  }

  return (
    <div
      className={`app-shell${settings.monospaceNotes ? " mono-notes" : ""}${
        settings.showTopbar ? "" : " topbar-hidden"
      }`}
    >
      <Sidebar
        categories={CATEGORIES}
        templates={vault.templates}
        entries={vault.entries}
        selectedCategory={selectedCategory}
        selectedTag={selectedTag}
        groups={groups}
        recycleBinId={recycleBin?.id ?? null}
        recycleBinName={recycleBin?.name ?? "Recycle bin"}
        recycleBinCount={recycleBin?.count ?? 0}
        selectedGroupId={selectedGroupId}
        onSelectGroup={handleSelectGroup}
        groupEditor={groupEditor}
        onGroupEditorSubmit={handleGroupEditorSubmit}
        onGroupEditorCancel={() => setGroupEditor(null)}
        onNewFolder={handleNewFolder}
        onGroupContextMenu={handleGroupContextMenu}
        onMoveEntry={handleMoveEntryToGroup}
        onTagContextMenu={handleTagContextMenu}
        tagEditor={tagEditor}
        onTagEditorSubmit={(name) => void handleRenameTag(name)}
        onTagEditorCancel={() => setTagEditor(null)}
        onSelectCategory={handleSelectCategory}
        onSelectTag={handleSelectTag}
        onOpenTemplates={() => setShowTemplates(true)}
        appVersion={appVersion}
        checkingUpdate={checkingUpdate}
        onCheckForUpdates={() => void handleCheckForUpdates()}
      />

      <div className="workspace">
        <header className="topbar">
          <div className="search-box">
            <Search size={17} aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("Buscar por título, etiqueta o campo…")}
              aria-label={t("Buscar en el vault")}
            />
            {search ? (
              <button type="button" className="search-clear" onClick={() => setSearch("")} aria-label={t("Limpiar búsqueda")}>
                <X size={15} />
              </button>
            ) : searchShortcutLabel ? (
              <kbd className="search-kbd">{searchShortcutLabel}</kbd>
            ) : null}
          </div>

          <div className="topbar-actions">
            <span className="sync-status">
              <Cloud size={15} aria-hidden="true" />
              {t(syncStatus)}
            </span>
            <button type="button" className="ghost-button small" onClick={handleSync} disabled={syncing}>
              <RefreshCw size={15} className={syncing ? "spin" : undefined} aria-hidden="true" />
              {t("Sincronizar")}
            </button>
            <button
              type="button"
              className={`icon-button ${showToolbarLabels ? "has-label" : ""}`}
              onClick={() => setLanguage(lang === "es" ? "en" : "es")}
              aria-label={t("Idioma")}
              title={`${t("Idioma")}: ${lang.toUpperCase()}`}
            >
              <Languages size={16} aria-hidden="true" />
              {showToolbarLabels ? <span className="toolbar-label">{t("Idioma")}</span> : null}
            </button>
            <button
              type="button"
              className={`icon-button ${showToolbarLabels ? "has-label" : ""}`}
              onClick={toggleTheme}
              aria-label={t("Tema")}
              title={theme === "dark" ? t("Cambiar a tema claro") : t("Cambiar a tema oscuro")}
            >
              {theme === "dark" ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
              {showToolbarLabels ? <span className="toolbar-label">{t("Tema")}</span> : null}
            </button>
            <button
              type="button"
              className={`icon-button ${showToolbarLabels ? "has-label" : ""}`}
              onClick={() => setShowDocs(true)}
              aria-label={t("Documentación")}
              title={t("Documentación")}
            >
              <BookOpen size={16} aria-hidden="true" />
              {showToolbarLabels ? <span className="toolbar-label">{t("Documentación")}</span> : null}
            </button>
            <button
              type="button"
              className={`icon-button ${showToolbarLabels ? "has-label" : ""}`}
              onClick={() => setShowSettings(true)}
              aria-label={t("Ajustes")}
              title={t("Ajustes")}
            >
              <SettingsIcon size={16} aria-hidden="true" />
              {showToolbarLabels ? <span className="toolbar-label">{t("Ajustes")}</span> : null}
            </button>
            <SecurityMenu minutes={idleLockMinutes} onChange={handleIdleLockChange} />
            <button type="button" className="ghost-button small" onClick={() => void handleLock()}>
              <Lock size={15} aria-hidden="true" />
              {t("Bloquear")}
            </button>
          </div>
        </header>

        {update && updatePhase ? (
          <UpdateBanner
            phase={updatePhase}
            version={update.version}
            progress={updateProgress}
            message={updateMessage}
            onInstall={() => void handleInstallUpdate()}
            onDismiss={() => {
              void update.close().catch(() => undefined);
              setUpdatePhase(null);
              setUpdateProgress(null);
              setUpdateMessage(null);
            }}
            onOpenReleases={() => void openReleasePage().catch(() => undefined)}
          />
        ) : null}

        <div className="workspace-body">
          <EntryList
            heading={heading}
            entries={filteredEntries}
            templates={vault.templates}
            selectedId={selectedEntry?.id ?? null}
            onSelect={setSelectedId}
            onToggleFavorite={handleToggleFavorite}
            onNewEntry={inRecycleBin ? undefined : () => setShowNewEntry(true)}
            onEmptyRecycleBin={inRecycleBin ? () => setPendingEmpty(true) : undefined}
            onEntryDoubleClick={handleEntryDoubleClick}
            onEntryContextMenu={(event, entry) => {
              setContextMenu({ x: event.clientX, y: event.clientY, entry });
            }}
          />

          <main className="detail-panel">
            {selectedEntry && selectedTemplate ? (
              <EntryDetail
                entry={selectedEntry}
                template={selectedTemplate}
                templates={vault.templates}
                groups={groups}
                recycleBinId={recycleBin?.id ?? null}
                onRestore={handleRestoreEntry}
                suggestions={settings.showSuggestions ? fieldSuggestions : undefined}
                hideTotp={settings.hideTotp}
                hideNotes={settings.hideNotes}
                strengthColor={settings.passwordStrengthColor}
                copiedKey={copiedKey}
                onCopy={handleCopy}
                onSave={handleSaveEntry}
                onDelete={handleDeleteEntry}
                onDeleteRecycle={handleDeleteToRecycle}
                onToggleFavorite={handleToggleFavorite}
                onConnectWifi={handleConnectWifi}
                onAzureUpload={handleAzureUpload}
                onAzurePull={handleAzurePull}
                editing={entryEditing}
                onEditingChange={setEntryEditing}
              />
            ) : (
              <div className="empty-detail">
                <span className="empty-detail-icon">
                  <Search size={26} aria-hidden="true" />
                </span>
                <strong>{t("Nada seleccionado")}</strong>
                <p>{t("Elegí una entrada de la lista o creá una nueva.")}</p>
              </div>
            )}
          </main>
        </div>
      </div>

      {showNewEntry ? (
        <NewEntryModal
          templates={vault.templates}
          onClose={() => setShowNewEntry(false)}
          onCreate={handleCreateEntry}
        />
      ) : null}

      {showTemplates ? (
        <TemplateModal
          templates={vault.templates}
          categories={CATEGORIES}
          onClose={() => setShowTemplates(false)}
          onCreate={handleCreateTemplate}
        />
      ) : null}

      {showSettings ? (
        <SettingsModal
          settings={settings}
          onChange={handleSettingsChange}
          onClose={() => setShowSettings(false)}
          idleLockMinutes={idleLockMinutes}
          onIdleLockChange={handleIdleLockChange}
          onExport={(format) => void handleTransfer("export", format)}
          onImport={(format) => void handleTransfer("import", format)}
          passkeys={passkeys}
          onEnrollPasskey={() => void handleEnrollPasskey()}
          onRevokePasskey={(credentialId) => void handleRevokePasskey(credentialId)}
          onDiagnosePasskey={() => void handleDiagnosePasskey()}
          templates={vault.templates}
          entries={vault.entries}
          onAzureImported={(count) => void handleAzureImported(count)}
          onAzureUpdated={(count) => void handleAzureUpdated(count)}
        />
      ) : null}

      {showDocs ? <DocsModal onClose={() => setShowDocs(false)} /> : null}

      {showAutoType && !locked ? (
        <AutoTypeModal
          entries={vault.entries}
          onClose={() => setShowAutoType(false)}
          onPick={handleAutoTypePick}
        />
      ) : null}

      {pendingDelete ? (
        <ConfirmDialog
          title={pendingDelete.permanent ? t("Eliminar entrada") : t("Mover a la papelera")}
          message={
            pendingDelete.permanent
              ? t("¿Eliminar “{title}”? Esta acción no se puede deshacer.", { title: pendingDelete.title })
              : t("¿Mover “{title}” a la papelera?", { title: pendingDelete.title })
          }
          confirmLabel={pendingDelete.permanent ? t("Eliminar") : t("Mover")}
          cancelLabel={t("Cancelar")}
          onConfirm={() => {
            const { id, permanent } = pendingDelete;
            setPendingDelete(null);
            void deleteEntryById(id, permanent);
          }}
          onCancel={() => setPendingDelete(null)}
        />
      ) : null}

      {pendingEmpty ? (
        <ConfirmDialog
          title={t("Vaciar papelera")}
          message={t("¿Vaciar la papelera y borrar definitivamente todo su contenido?")}
          confirmLabel={t("Vaciar")}
          cancelLabel={t("Cancelar")}
          onConfirm={() => {
            setPendingEmpty(false);
            void emptyRecycleBin();
          }}
          onCancel={() => setPendingEmpty(false)}
        />
      ) : null}

      {pendingGroupDelete ? (
        <ConfirmDialog
          title={t("Eliminar carpeta")}
          message={t("¿Eliminar la carpeta «{name}» y todo su contenido?", {
            name: pendingGroupDelete.name,
          })}
          confirmLabel={t("Eliminar")}
          cancelLabel={t("Cancelar")}
          onConfirm={() => {
            const { id } = pendingGroupDelete;
            setPendingGroupDelete(null);
            void handleDeleteGroup(id);
          }}
          onCancel={() => setPendingGroupDelete(null)}
        />
      ) : null}

      {expiryNotice ? (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setExpiryNotice(null);
          }}
        >
          <div
            className="modal confirm-modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="expiry-dialog-title"
          >
            <div className="modal-header">
              <div className="modal-title-row">
                <span className="confirm-icon">
                  <CalendarClock size={18} aria-hidden="true" />
                </span>
                <div>
                  <span className="eyebrow">{t("Aviso")}</span>
                  <h2 id="expiry-dialog-title">{t("Entradas por vencer")}</h2>
                </div>
              </div>
            </div>
            <div className="modal-body">
              <p className="confirm-message">
                {expiryNotice.total === 1
                  ? t("1 entrada vence en {days} días o menos:", { days: settings.expiryWarnDays })
                  : t("{count} entradas vencen en {days} días o menos:", {
                      count: expiryNotice.total,
                      days: settings.expiryWarnDays,
                    })}
              </p>
              <ul className="expiry-list">
                {expiryNotice.titles.map((title) => (
                  <li key={title}>{title}</li>
                ))}
              </ul>
              {expiryNotice.total > expiryNotice.titles.length ? (
                <p className="modal-hint">
                  {t("y {count} más…", {
                    count: expiryNotice.total - expiryNotice.titles.length,
                  })}
                </p>
              ) : null}
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="ghost-button"
                autoFocus
                onClick={() => setExpiryNotice(null)}
              >
                {t("Entendido")}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {groupContextMenu && contextGroup ? (
        <GroupContextMenu
          x={groupContextMenu.x}
          y={groupContextMenu.y}
          isRecycleBin={groupContextMenu.groupId === recycleBin?.id}
          onNewSub={() =>
            setGroupEditor({
              mode: "create",
              id: null,
              parent: groupContextMenu.groupId,
              name: "",
            })
          }
          onRename={() =>
            setGroupEditor({
              mode: "rename",
              id: contextGroup.id,
              parent: contextGroup.parent,
              name: contextGroup.name,
            })
          }
          onClone={() => {
            void handleCloneGroup(contextGroup.id);
          }}
          onDelete={() =>
            setPendingGroupDelete({ id: contextGroup.id, name: contextGroup.name })
          }
          onEmptyRecycleBin={() => setPendingEmpty(true)}
          onClose={() => setGroupContextMenu(null)}
        />
      ) : null}

      {tagContextMenu ? (
        <TagContextMenu
          x={tagContextMenu.x}
          y={tagContextMenu.y}
          onRename={() => setTagEditor({ from: tagContextMenu.tag })}
          onDelete={() => setPendingTagDelete({ tag: tagContextMenu.tag })}
          onClose={() => setTagContextMenu(null)}
        />
      ) : null}

      {pendingTagDelete ? (
        <ConfirmDialog
          title={t("Eliminar etiqueta")}
          message={t("¿Eliminar la etiqueta «{tag}» de todas las entradas?", {
            tag: pendingTagDelete.tag,
          })}
          confirmLabel={t("Eliminar")}
          cancelLabel={t("Cancelar")}
          onConfirm={() => void confirmTagDelete()}
          onCancel={() => setPendingTagDelete(null)}
        />
      ) : null}

      {contextMenu && !locked ? (
        <EntryContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          entry={contextMenu.entry}
          templates={vault.templates}
          onCopy={handleCopy}
          onToggleFavorite={() => void handleToggleFavorite(contextMenu.entry.id)}
          onEdit={() => {
            setSelectedId(contextMenu.entry.id);
            setEntryEditing(true);
            setContextMenu(null);
          }}
          onDelete={() => {
            void handleDeleteEntry(contextMenu.entry.id, false);
            setContextMenu(null);
          }}
          onClose={() => setContextMenu(null)}
        />
      ) : null}
      {toast ? <Toast key={toast.id} message={toast.message} tone={toast.tone} /> : null}
    </div>
  );
}