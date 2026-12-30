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

