export type FontSize = "small" | "medium" | "large";
export type DoubleClickAction = "none" | "copyUrl" | "openUrl";

export interface Shortcuts {
  focusSearch: string;
  lockVault: string;
}

export interface Settings {
  fontSize: FontSize;
  confirmDelete: boolean;
  doubleClickAction: DoubleClickAction;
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
  shortcuts: { focusSearch: "mod+k", lockVault: "mod+shift+l" },
};

const FONT_SIZES: FontSize[] = ["small", "medium", "large"];
const DOUBLE_CLICK_ACTIONS: DoubleClickAction[] = ["none", "copyUrl", "openUrl"];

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
  return {
    fontSize: FONT_SIZES.includes(parsed.fontSize as FontSize)
      ? (parsed.fontSize as FontSize)
      : base.fontSize,
    confirmDelete:
      typeof parsed.confirmDelete === "boolean" ? parsed.confirmDelete : base.confirmDelete,
    doubleClickAction: DOUBLE_CLICK_ACTIONS.includes(parsed.doubleClickAction as DoubleClickAction)
      ? (parsed.doubleClickAction as DoubleClickAction)
      : base.doubleClickAction,
    shortcuts: {
      focusSearch:
        typeof rawShortcuts.focusSearch === "string"
          ? rawShortcuts.focusSearch
          : base.shortcuts.focusSearch,
      lockVault:
        typeof rawShortcuts.lockVault === "string" ? rawShortcuts.lockVault : base.shortcuts.lockVault,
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