import { useEffect, useRef } from "react";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export const VAULT_FILE_CHANGED_EVENT = "vault-file-changed";

export function useVaultFileChange(enabled: boolean, onFileChanged: () => void): void {
  const onFileChangedRef = useRef(onFileChanged);

  useEffect(() => {
    onFileChangedRef.current = onFileChanged;
  }, [onFileChanged]);

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;
    let unlisten: UnlistenFn | undefined;
    void listen(VAULT_FILE_CHANGED_EVENT, () => {
      onFileChangedRef.current();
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