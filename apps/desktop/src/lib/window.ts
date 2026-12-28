import { getCurrentWindow } from "@tauri-apps/api/window";

// Fuera de Tauri (tests, navegador puro) no hay ventana que controlar:
// getCurrentWindow() lanza y estas funciones se vuelven no-ops.
function currentWindow() {
  try {
    return getCurrentWindow();
  } catch {
    return null;
  }
}

export function minimizeWindow(): void {
  currentWindow()?.minimize().catch(() => undefined);
}

export function hideWindow(): void {
  currentWindow()?.hide().catch(() => undefined);
}

/** Intercepta el cierre de ventana (para minimizar en vez de salir). */
export function onCloseRequest(handler: () => void): () => void {
  const window = currentWindow();
  if (!window) return () => undefined;
  let cancelled = false;
  let unlisten: (() => void) | undefined;
  void window
    .onCloseRequested((event) => {
      event.preventDefault();
      if (!cancelled) handler();
    })
    .then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    })
    .catch(() => undefined);
  return () => {
    cancelled = true;
    unlisten?.();
  };
}

export function onWindowMinimized(onMinimized: () => void): () => void {
  const window = currentWindow();
  if (!window) return () => undefined;
  let cancelled = false;
  let unlisten: (() => void) | undefined;

  // Tauri v2 no expone un evento de minimizado: se detecta cuando la
  // ventana se redimensiona a 0×0 y, como respaldo, cuando el documento
  // pasa a estar oculto (comportamiento común al minimizar).
  void window
    .onResized(({ payload }) => {
      if (!cancelled && payload.width === 0 && payload.height === 0) onMinimized();
    })
    .then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    })
    .catch(() => undefined);

  const onVisibility = () => {
    if (!cancelled && document.visibilityState === "hidden") onMinimized();
  };
  document.addEventListener("visibilitychange", onVisibility);

  return () => {
    cancelled = true;
    unlisten?.();
    document.removeEventListener("visibilitychange", onVisibility);
  };
}