import { useEffect, useRef } from "react";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export const SESSION_LOCK_EVENT = "system-session-lock";

type SessionLockPayload = { locked: boolean };

export function useSystemSessionLock(enabled: boolean, onLock: () => void): void {
  const onLockRef = useRef(onLock);

  useEffect(() => {
    onLockRef.current = onLock;
  }, [onLock]);

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;
    let unlisten: UnlistenFn | undefined;
    void listen<SessionLockPayload>(SESSION_LOCK_EVENT, (event) => {
      if (event.payload.locked) onLockRef.current();
    }).then((fn) => {
      if (cancelled) {
        fn();
        return;
      }
      unlisten = fn;
    });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [enabled]);
}