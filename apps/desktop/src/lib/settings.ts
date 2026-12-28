export type FontSize = "small" | "medium" | "large";
export type DoubleClickAction = "none" | "copyUrl" | "openUrl";
export type ToolbarButtonStyle = "icons" | "icons-text";

export interface Shortcuts {
  focusSearch: string;
  lockVault: string;
  newEntry: string;
  deleteEntry: string;
  copyPassword: string;
  copyUsername: string;
  toggleFavorite: string;
  openSettings: string;
  openDocs: string;
}

export interface Settings {
  fontSize: FontSize;
  confirmDelete: boolean;
  doubleClickAction: DoubleClickAction;
  minimizeAfterUnlock: boolean;
  showSuggestions: boolean;
  clearClipboardSeconds: number;
  lockOnMinimize: boolean;
  lockOnSessionLock: boolean;
  hideTotp: boolean;
  hideNotes: boolean;
  monospaceNotes: boolean;
  trayIcon: boolean;
  showTopbar: boolean;
  passwordStrengthColor: boolean;
  minimizeOnClose: boolean;
  toolbarButtonStyle: ToolbarButtonStyle;
  shortcuts: Shortcuts;
}

export interface ShortcutKeyEvent {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

export const SETTINGS_KEY = "vaultix.settings";

export const DEFAULT_SETTINGS: Settings = {
  fontSize: "medium",
  confirmDelete: true,
  doubleClickAction: "none",
  minimizeAfterUnlock: false,
  showSuggestions: true,
  clearClipboardSeconds: 0,
  lockOnMinimize: false,
  lockOnSessionLock: true,
  hideTotp: false,
  hideNotes: false,
  monospaceNotes: false,
  trayIcon: true,
  showTopbar: true,
  passwordStrengthColor: true,
  minimizeOnClose: false,
  toolbarButtonStyle: "icons",
  shortcuts: {
    focusSearch: "mod+k",
    lockVault: "mod+shift+l",
    newEntry: "mod+n",
    deleteEntry: "mod+shift+backspace",
    copyPassword: "mod+shift+c", // NOSONAR — combinación de teclas por defecto, no una credencial
    copyUsername: "mod+shift+u",
    toggleFavorite: "mod+shift+f",
    openSettings: "mod+,",
    openDocs: "mod+shift+d",
  },
};

const FONT_SIZES: FontSize[] = ["small", "medium", "large"];
const DOUBLE_CLICK_ACTIONS: DoubleClickAction[] = ["none", "copyUrl", "openUrl"];
const TOOLBAR_BUTTON_STYLES: ToolbarButtonStyle[] = ["icons", "icons-text"];
export const CLIPBOARD_CLEAR_OPTIONS = [0, 10, 20, 30, 60];

function defaults(): Settings {
  return { ...DEFAULT_SETTINGS, shortcuts: { ...DEFAULT_SETTINGS.shortcuts } };
}

export function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  const platform = navigator.platform ?? "";
  if (platform) return /Mac|iPhone|iPad|iPod/i.test(platform);
  return /Mac|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

export function formatShortcut(combo: string, isMac: boolean): string {
  if (!combo) return "";
  const parts = combo.split("+");
  const key = parts.pop() ?? "";
  const modifiers = parts.map((part) => {
    if (part === "mod") return isMac ? "⌘" : "Ctrl";
    if (part === "shift") return isMac ? "⇧" : "Shift";
    if (part === "alt") return isMac ? "⌥" : "Alt";
    return part;
  });
  const label =
    key === "space"
      ? "Space"
      : key.length === 1
        ? key.toUpperCase()
        : key.charAt(0).toUpperCase() + key.slice(1);
  return [...modifiers, label].join(isMac ? "" : "+");
}

export function shortcutMatches(event: ShortcutKeyEvent, combo: string, isMac: boolean): boolean {
  if (!combo) return false;
  const parts = combo.split("+");
  const key = parts.pop() ?? "";
  const wantsMod = parts.includes("mod");
  const wantsShift = parts.includes("shift");
  const wantsAlt = parts.includes("alt");
  const mod = isMac ? event.metaKey : event.ctrlKey;
  const otherMod = isMac ? event.ctrlKey : event.metaKey;
  if (mod !== wantsMod) return false;
  if (otherMod) return false;
  if (event.shiftKey !== wantsShift) return false;
  if (event.altKey !== wantsAlt) return false;
  const pressed = event.key === " " ? "space" : event.key.toLowerCase();
  return pressed === key;
}

function normalizeSettings(raw: unknown): Settings {
  const base = defaults();
  if (!raw || typeof raw !== "object") return base;
  const parsed = raw as Partial<Record<keyof Settings, unknown>>;
  const rawShortcuts = (parsed.shortcuts ?? {}) as Partial<Record<keyof Shortcuts, unknown>>;
  const bool = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);
  const combo = (value: unknown, fallback: string) => (typeof value === "string" ? value : fallback);
  return {
    fontSize: FONT_SIZES.includes(parsed.fontSize as FontSize)
      ? (parsed.fontSize as FontSize)
      : base.fontSize,
    confirmDelete: bool(parsed.confirmDelete, base.confirmDelete),
    doubleClickAction: DOUBLE_CLICK_ACTIONS.includes(parsed.doubleClickAction as DoubleClickAction)
      ? (parsed.doubleClickAction as DoubleClickAction)
      : base.doubleClickAction,
    minimizeAfterUnlock: bool(parsed.minimizeAfterUnlock, base.minimizeAfterUnlock),
    showSuggestions: bool(parsed.showSuggestions, base.showSuggestions),
    clearClipboardSeconds: CLIPBOARD_CLEAR_OPTIONS.includes(parsed.clearClipboardSeconds as number)
      ? (parsed.clearClipboardSeconds as number)
      : base.clearClipboardSeconds,
    lockOnMinimize: bool(parsed.lockOnMinimize, base.lockOnMinimize),
    lockOnSessionLock: bool(parsed.lockOnSessionLock, base.lockOnSessionLock),
    hideTotp: bool(parsed.hideTotp, base.hideTotp),
    hideNotes: bool(parsed.hideNotes, base.hideNotes),
    monospaceNotes: bool(parsed.monospaceNotes, base.monospaceNotes),
    trayIcon: bool(parsed.trayIcon, base.trayIcon),
    showTopbar: bool(parsed.showTopbar, base.showTopbar),
    passwordStrengthColor: bool(parsed.passwordStrengthColor, base.passwordStrengthColor),
    minimizeOnClose: bool(parsed.minimizeOnClose, base.minimizeOnClose),
    toolbarButtonStyle: TOOLBAR_BUTTON_STYLES.includes(
      parsed.toolbarButtonStyle as ToolbarButtonStyle,
    )
      ? (parsed.toolbarButtonStyle as ToolbarButtonStyle)
      : base.toolbarButtonStyle,
    shortcuts: {
      focusSearch: combo(rawShortcuts.focusSearch, base.shortcuts.focusSearch),
      lockVault: combo(rawShortcuts.lockVault, base.shortcuts.lockVault),
      newEntry: combo(rawShortcuts.newEntry, base.shortcuts.newEntry),
      deleteEntry: combo(rawShortcuts.deleteEntry, base.shortcuts.deleteEntry),
      copyPassword: combo(rawShortcuts.copyPassword, base.shortcuts.copyPassword),
      copyUsername: combo(rawShortcuts.copyUsername, base.shortcuts.copyUsername),
      toggleFavorite: combo(rawShortcuts.toggleFavorite, base.shortcuts.toggleFavorite),
      openSettings: combo(rawShortcuts.openSettings, base.shortcuts.openSettings),
      openDocs: combo(rawShortcuts.openDocs, base.shortcuts.openDocs),
    },
  };
}

export function readSettings(): Settings {
  if (typeof localStorage === "undefined") return defaults();
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults();
    return normalizeSettings(JSON.parse(raw));
  } catch {
    return defaults();
  }
}

export function writeSettings(settings: Settings): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // almacenamiento no disponible o lleno: las preferencias viven solo en memoria
  }
}