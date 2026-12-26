import { check, type DownloadEvent, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { openUrl } from "@tauri-apps/plugin-opener";

export const RELEASES_URL = "https://github.com/hitokiri/Vaultix/releases/latest";

export type { Update, DownloadEvent };

export interface UpdateProgress {
  receivedBytes: number;
  totalBytes: number | null;
}

/** True si corre dentro de Tauri (en el navegador o en tests el updater no aplica). */
export function isTauri(): boolean {
  return "__TAURI_INTERNALS__" in window;
}

/** Pregunta al endpoint si hay una versión nueva; null si estás al día o si la consulta falla (el update nunca rompe la app). */
export async function checkForUpdate(): Promise<Update | null> {
  if (!isTauri()) return null;
  try {
    return await check();
  } catch {
    return null;
  }
}

/** Descarga e instala la actualización reportando el progreso acumulado; en Windows la app se cierra sola al lanzar el instalador. */
export async function installUpdate(
  update: Update,
  onProgress?: (progress: UpdateProgress) => void,
): Promise<void> {
  let receivedBytes = 0;
  let totalBytes: number | null = null;
  await update.downloadAndInstall((event: DownloadEvent) => {
    if (event.event === "Started") {
      totalBytes = event.data.contentLength ?? null;
    } else if (event.event === "Progress") {
      receivedBytes += event.data.chunkLength;
    }
    onProgress?.({ receivedBytes, totalBytes });
  });
}

/** Reinicia la app para arrancar con la nueva versión (macOS/Linux; Windows ya salió solo). */
export async function restartApp(): Promise<void> {
  await relaunch();
}

/** Abre la página de descargas manuales (fallback cuando la actualización automática falla). */
export async function openReleasePage(): Promise<void> {
  if (!isTauri()) {
    window.open(RELEASES_URL, "_blank", "noopener");
    return;
  }
  await openUrl(RELEASES_URL);
}