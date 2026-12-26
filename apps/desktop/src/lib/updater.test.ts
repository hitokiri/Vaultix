import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { check } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  RELEASES_URL,
  checkForUpdate,
  installUpdate,
  isTauri,
  openReleasePage,
  restartApp,
  type Update,
} from "./updater";

vi.mock("@tauri-apps/plugin-updater", () => ({ check: vi.fn() }));
vi.mock("@tauri-apps/plugin-process", () => ({ relaunch: vi.fn() }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));

type FakeEvent = { event: string; data?: { contentLength?: number; chunkLength?: number } };

function enterTauri() {
  Object.defineProperty(window, "__TAURI_INTERNALS__", { value: {}, configurable: true, writable: true });
}

function fakeUpdate(impl: (onEvent?: (event: FakeEvent) => void) => Promise<void>): Update {
  return { version: "0.2.0", close: vi.fn(), downloadAndInstall: impl } as unknown as Update;
}

describe("lib/updater", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  });

  it("detects whether it runs inside tauri", () => {
    expect(isTauri()).toBe(false);
    enterTauri();
    expect(isTauri()).toBe(true);
  });

  it("does not check for updates outside tauri", async () => {
    expect(await checkForUpdate()).toBeNull();
    expect(check).not.toHaveBeenCalled();
  });

  it("returns the announced update", async () => {
    enterTauri();
    const update = fakeUpdate(async () => undefined);
    vi.mocked(check).mockResolvedValue(update);
    expect(await checkForUpdate()).toBe(update);
  });

  it("stays silent when the check fails", async () => {
    enterTauri();
    vi.mocked(check).mockRejectedValue(new Error("sin red"));
    expect(await checkForUpdate()).toBeNull();
  });

  it("accumulates download progress and installs", async () => {
    const update = fakeUpdate(async (onEvent) => {
      onEvent?.({ event: "Started", data: { contentLength: 200 } });
      onEvent?.({ event: "Progress", data: { chunkLength: 50 } });
      onEvent?.({ event: "Progress", data: { chunkLength: 50 } });
      onEvent?.({ event: "Finished" });
    });
    const onProgress = vi.fn();

    await installUpdate(update, onProgress);

    expect(onProgress).toHaveBeenCalledTimes(4);
    expect(onProgress).toHaveBeenNthCalledWith(2, { receivedBytes: 50, totalBytes: 200 });
    expect(onProgress).toHaveBeenLastCalledWith({ receivedBytes: 100, totalBytes: 200 });
  });

  it("relaunches the app", async () => {
    await restartApp();
    expect(relaunch).toHaveBeenCalledTimes(1);
  });

  it("opens the releases page with the plugin inside tauri", async () => {
    enterTauri();
    await openReleasePage();
    expect(openUrl).toHaveBeenCalledWith(RELEASES_URL);
  });

  it("falls back to window.open outside tauri", async () => {
    const open = vi.fn();
    vi.stubGlobal("open", open);
    await openReleasePage();
    expect(open).toHaveBeenCalledWith(RELEASES_URL, "_blank", "noopener");
    vi.unstubAllGlobals();
  });
});