import { useEffect, useRef } from "react";

export const IDLE_LOCK_KEY = "vaultix.idleLockMinutes";
export const IDLE_LOCK_DEFAULT_MINUTES = 15;
export const IDLE_LOCK_OPTIONS = [0, 1, 5, 10, 15, 30, 60];

const ACTIVITY_EVENTS = ["pointerdown", "keydown", "wheel", "mousemove", "touchstart"] as const;

export function readIdleLockMinutes(): number {
  if (typeof localStorage === "undefined") return IDLE_LOCK_DEFAULT_MINUTES;
  const raw = localStorage.getItem(IDLE_LOCK_KEY);
  if (raw === null) return IDLE_LOCK_DEFAULT_MINUTES;
  const saved = Number(raw);
  return IDLE_LOCK_OPTIONS.includes(saved) ? saved : IDLE_LOCK_DEFAULT_MINUTES;
}

export function writeIdleLockMinutes(minutes: number): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(IDLE_LOCK_KEY, String(minutes));
}

export function useIdleLock(enabled: boolean, minutes: number, onIdle: () => void): void {
  const onIdleRef = useRef(onIdle);

  useEffect(() => {
    onIdleRef.current = onIdle;
  }, [onIdle]);

  useEffect(() => {
    if (!enabled || minutes <= 0) return;

    const timeoutMs = minutes * 60_000;
    function fire() {
      onIdleRef.current();
    }
    let timer = window.setTimeout(fire, timeoutMs);

    function reset() {
      window.clearTimeout(timer);
      timer = window.setTimeout(fire, timeoutMs);
    }

    ACTIVITY_EVENTS.forEach((name) => window.addEventListener(name, reset));
    return () => {
      window.clearTimeout(timer);
      ACTIVITY_EVENTS.forEach((name) => window.removeEventListener(name, reset));
    };
  }, [enabled, minutes]);
}