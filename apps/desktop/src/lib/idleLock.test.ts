import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  IDLE_LOCK_DEFAULT_MINUTES,
  IDLE_LOCK_KEY,
  readIdleLockMinutes,
  useIdleLock,
  writeIdleLockMinutes,
} from "./idleLock";

afterEach(cleanup);

describe("readIdleLockMinutes / writeIdleLockMinutes", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("devuelve el valor por defecto cuando no hay nada guardado", () => {
    expect(readIdleLockMinutes()).toBe(IDLE_LOCK_DEFAULT_MINUTES);
  });

  it("devuelve el valor guardado cuando es una opción válida", () => {
    writeIdleLockMinutes(0);
    expect(readIdleLockMinutes()).toBe(0);
    writeIdleLockMinutes(60);
    expect(readIdleLockMinutes()).toBe(60);
  });

  it("cae al valor por defecto con valores inválidos", () => {
    window.localStorage.setItem(IDLE_LOCK_KEY, "abc");
    expect(readIdleLockMinutes()).toBe(IDLE_LOCK_DEFAULT_MINUTES);
    window.localStorage.setItem(IDLE_LOCK_KEY, "-5");
    expect(readIdleLockMinutes()).toBe(IDLE_LOCK_DEFAULT_MINUTES);
  });
});

describe("useIdleLock", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("llama onIdle tras los minutos configurados sin actividad", () => {
    const onIdle = vi.fn();
    renderHook(() => useIdleLock(true, 15, onIdle));

    act(() => {
      vi.advanceTimersByTime(14 * 60_000);
    });
    expect(onIdle).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it("no bloquea cuando el timeout está desactivado", () => {
    const onIdle = vi.fn();
    renderHook(() => useIdleLock(true, 0, onIdle));

    act(() => {
      vi.advanceTimersByTime(24 * 60 * 60_000);
    });
    expect(onIdle).not.toHaveBeenCalled();
  });

  it("no bloquea mientras el vault ya está bloqueado", () => {
    const onIdle = vi.fn();
    renderHook(() => useIdleLock(false, 5, onIdle));

    act(() => {
      vi.advanceTimersByTime(10 * 60_000);
    });
    expect(onIdle).not.toHaveBeenCalled();
  });

  it("reinicia la cuenta regresiva con la actividad del usuario", () => {
    const onIdle = vi.fn();
    renderHook(() => useIdleLock(true, 5, onIdle));

    act(() => {
      vi.advanceTimersByTime(4 * 60_000);
      window.dispatchEvent(new Event("pointerdown"));
    });
    act(() => {
      vi.advanceTimersByTime(4 * 60_000);
    });
    expect(onIdle).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it("reinicia la cuenta regresiva al cambiar el timeout", () => {
    const onIdle = vi.fn();
    const { rerender } = renderHook(({ minutes }) => useIdleLock(true, minutes, onIdle), {
      initialProps: { minutes: 15 },
    });

    act(() => {
      vi.advanceTimersByTime(14 * 60_000);
    });
    rerender({ minutes: 5 });

    act(() => {
      vi.advanceTimersByTime(5 * 60_000);
    });
    expect(onIdle).toHaveBeenCalledTimes(1);
  });
});