import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { listen } from "@tauri-apps/api/event";
import { SESSION_LOCK_EVENT, useSystemSessionLock } from "./sessionLock";

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(() => Promise.resolve(() => {})),
}));

afterEach(cleanup);

type LockEvent = { payload: { locked: boolean } };

function emittedHandler(): (event: LockEvent) => void {
  const call = vi.mocked(listen).mock.calls[0];
  return call[1] as unknown as (event: LockEvent) => void;
}

describe("useSystemSessionLock", () => {
  afterEach(() => {
    vi.mocked(listen).mockClear();
  });

  it("se suscribe al evento cuando el hook está habilitado", async () => {
    renderHook(() => useSystemSessionLock(true, vi.fn()));
    await act(async () => {});

    expect(listen).toHaveBeenCalledWith(SESSION_LOCK_EVENT, expect.any(Function));
  });

  it("no se suscribe cuando el hook está deshabilitado", async () => {
    renderHook(() => useSystemSessionLock(false, vi.fn()));
    await act(async () => {});

    expect(listen).not.toHaveBeenCalled();
  });

  it("llama onLock cuando el sistema notifica sesión bloqueada", async () => {
    const onLock = vi.fn();
    renderHook(() => useSystemSessionLock(true, onLock));
    await act(async () => {});

    act(() => {
      emittedHandler()({ payload: { locked: true } });
    });
    expect(onLock).toHaveBeenCalledTimes(1);
  });

  it("no llama onLock cuando el sistema notifica desbloqueo", async () => {
    const onLock = vi.fn();
    renderHook(() => useSystemSessionLock(true, onLock));
    await act(async () => {});

    act(() => {
      emittedHandler()({ payload: { locked: false } });
    });
    expect(onLock).not.toHaveBeenCalled();
  });

  it("cancela la suscripción al desmontar", async () => {
    const unlisten = vi.fn();
    vi.mocked(listen).mockResolvedValueOnce(unlisten);
    const { unmount } = renderHook(() => useSystemSessionLock(true, vi.fn()));
    await act(async () => {});

    unmount();
    expect(unlisten).toHaveBeenCalledTimes(1);
  });
});