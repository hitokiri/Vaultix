import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  formatShortcut,
  isMacPlatform,
  readSettings,
  shortcutMatches,
  writeSettings,
} from "./settings";
import type { Settings, ShortcutKeyEvent } from "./settings";

function keyEvent(key: string, mods: Partial<Omit<ShortcutKeyEvent, "key">> = {}): ShortcutKeyEvent {
  return { key, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...mods };
}

afterEach(() => {
  window.localStorage.removeItem(SETTINGS_KEY);
});

describe("settings", () => {
  it("readSettings devuelve los defaults cuando no hay nada guardado", () => {
    const settings = readSettings();
    expect(settings).toEqual(DEFAULT_SETTINGS);
    expect(settings).not.toBe(DEFAULT_SETTINGS);
    expect(settings.shortcuts).not.toBe(DEFAULT_SETTINGS.shortcuts);
  });

  it("writeSettings y readSettings hacen round-trip", () => {
    const custom: Settings = {
      ...DEFAULT_SETTINGS,
      fontSize: "large",
      confirmDelete: false,
      doubleClickAction: "copyUrl",
      clearClipboardSeconds: 30,
      lockOnMinimize: true,
      hideNotes: true,
      shortcuts: {
        ...DEFAULT_SETTINGS.shortcuts,
        focusSearch: "mod+j",
        lockVault: "",
      },
    };
    writeSettings(custom);
    expect(readSettings()).toEqual(custom);
  });

  it("readSettings tolera JSON inválido o basura", () => {
    window.localStorage.setItem(SETTINGS_KEY, "{no-es-json");
    expect(readSettings()).toEqual(DEFAULT_SETTINGS);
    window.localStorage.setItem(SETTINGS_KEY, '"hola"');
    expect(readSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it("readSettings normaliza valores desconocidos campo por campo", () => {
    window.localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({
        fontSize: "gigante",
        confirmDelete: "sí",
        doubleClickAction: 42,
        shortcuts: { focusSearch: "mod+j" },
      }),
    );
    const settings = readSettings();
    expect(settings.fontSize).toBe("medium");
    expect(settings.confirmDelete).toBe(true);
    expect(settings.doubleClickAction).toBe("none");
    expect(settings.clearClipboardSeconds).toBe(DEFAULT_SETTINGS.clearClipboardSeconds);
    expect(settings.lockOnMinimize).toBe(DEFAULT_SETTINGS.lockOnMinimize);
    expect(settings.hideTotp).toBe(DEFAULT_SETTINGS.hideTotp);
    expect(settings.hideNotes).toBe(DEFAULT_SETTINGS.hideNotes);
    expect(settings.shortcuts.focusSearch).toBe("mod+j");
    expect(settings.shortcuts.lockVault).toBe(DEFAULT_SETTINGS.shortcuts.lockVault);
    expect(settings.shortcuts.newEntry).toBe(DEFAULT_SETTINGS.shortcuts.newEntry);
  });

  it("isMacPlatform devuelve un booleano", () => {
    expect(typeof isMacPlatform()).toBe("boolean");
  });

  it("formatShortcut formatea combinaciones por plataforma", () => {
    expect(formatShortcut("mod+k", false)).toBe("Ctrl+K");
    expect(formatShortcut("mod+k", true)).toBe("⌘K");
    expect(formatShortcut("mod+shift+l", false)).toBe("Ctrl+Shift+L");
    expect(formatShortcut("mod+shift+l", true)).toBe("⌘⇧L");
    expect(formatShortcut("mod+alt+f1", false)).toBe("Ctrl+Alt+F1");
    expect(formatShortcut("mod+space", false)).toBe("Ctrl+Space");
    expect(formatShortcut("", true)).toBe("");
  });

  it("shortcutMatches exige la combinación exacta", () => {
    expect(shortcutMatches(keyEvent("k", { ctrlKey: true }), "mod+k", false)).toBe(true);
    expect(shortcutMatches(keyEvent("K", { ctrlKey: true }), "mod+k", false)).toBe(true);
    expect(shortcutMatches(keyEvent("k", { metaKey: true }), "mod+k", false)).toBe(false);
    expect(shortcutMatches(keyEvent("k", { ctrlKey: true, shiftKey: true }), "mod+k", false)).toBe(false);
    expect(shortcutMatches(keyEvent("j", { ctrlKey: true }), "mod+k", false)).toBe(false);
    expect(shortcutMatches(keyEvent("k"), "mod+k", false)).toBe(false);
    expect(shortcutMatches(keyEvent("l", { ctrlKey: true, shiftKey: true }), "mod+shift+l", false)).toBe(true);
    expect(shortcutMatches(keyEvent(" ", { ctrlKey: true }), "mod+space", false)).toBe(true);
    expect(shortcutMatches(keyEvent("k", { ctrlKey: true }), "", false)).toBe(false);
  });

  it("shortcutMatches usa meta en macOS", () => {
    expect(shortcutMatches(keyEvent("k", { metaKey: true }), "mod+k", true)).toBe(true);
    expect(shortcutMatches(keyEvent("k", { ctrlKey: true }), "mod+k", true)).toBe(false);
  });
});