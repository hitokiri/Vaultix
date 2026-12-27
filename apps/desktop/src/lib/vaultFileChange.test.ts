import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { listen } from "@tauri-apps/api/event";
import { VAULT_FILE_CHANGED_EVENT, useVaultFileChange } from "./vaultFileChange";

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(() => Promise.resolve(() => {})),
}));

afterEach(cleanup);

describe("useVaultFileChange", () => {
  afterEach(() => {
    vi.mocked(listen).mockClear();
  });

  it("se suscribe al evento cuando el hook está habilitado", async () => {
    renderHook(() => useVaultFileChange(true, vi.fn()));
    await act(async () => {});

    expect(listen).toHaveBeenCalledWith(VAULT_FILE_CHANGED_EVENT, expect.any(Function));
  });

  it("no se suscribe cuando el hook está deshabilitado", async () => {
    renderHook(() => useVaultFileChange(false, vi.fn()));
    await act(async () => {});

    expect(listen).not.toHaveBeenCalled();
  });

  it("llama onFileChanged cuando llega el evento", async () => {
    const onFileChanged = vi.fn();
    renderHook(() => useVaultFileChange(true, onFileChanged));
    await act(async () => {});

    const call = vi.mocked(listen).mock.calls[0];
    const handler = call[1] as unknown as () => void;
    act(() => {
      handler();
    });
    expect(onFileChanged).toHaveBeenCalledTimes(1);
  });

  it("cancela la suscripción al desmontar", async () => {
    const unlisten = vi.fn();
    vi.mocked(listen).mockResolvedValueOnce(unlisten);
    const { unmount } = renderHook(() => useVaultFileChange(true, vi.fn()));
    await act(async () => {});

    unmount();
    expect(unlisten).toHaveBeenCalledTimes(1);
  });
});