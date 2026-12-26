import { Download, RefreshCw, X } from "lucide-react";
import type { UpdateProgress } from "../lib/updater";

export type UpdatePhase = "available" | "downloading" | "installing" | "error";

export interface UpdateBannerProps {
  phase: UpdatePhase;
  version: string;
  progress?: UpdateProgress | null;
  message?: string | null;
  onInstall: () => void;
  onDismiss: () => void;
  onOpenReleases: () => void;
}

export function UpdateBanner({
  phase,
  version,
  progress,
  message,
  onInstall,
  onDismiss,
  onOpenReleases,
}: UpdateBannerProps) {
  const percent =
    progress && progress.totalBytes ? Math.round((progress.receivedBytes / progress.totalBytes) * 100) : null;

  return (
    <div className={`update-banner update-banner-${phase}`} role="status">
      <span className="update-banner-icon" aria-hidden="true">
        {phase === "available" ? (
          <Download size={16} />
        ) : phase === "error" ? (
          <X size={16} />
        ) : (
          <RefreshCw size={16} className="spin" />
        )}
      </span>

      <div className="update-banner-text">
        {phase === "available" && <strong>Vaultix {version} está disponible</strong>}
        {phase === "downloading" && (
          <strong>Descargando actualización{percent !== null ? `… ${percent}%` : "…"}</strong>
        )}
        {phase === "installing" && <strong>Instalando… Vaultix se reiniciará en un momento</strong>}
        {phase === "error" && (
          <>
            <strong>No se pudo instalar la actualización</strong>
            {message ? <span className="update-banner-message">{message}</span> : null}
          </>
        )}
        {phase === "downloading" && progress?.totalBytes ? (
          <span className="update-progress" aria-hidden="true">
            <span className="update-progress-bar" style={{ width: `${percent ?? 0}%` }} />
          </span>
        ) : null}
      </div>

      <div className="update-banner-actions">
        {phase === "available" && (
          <button type="button" className="primary-button small" onClick={onInstall}>
            <Download size={15} aria-hidden="true" />
            Descargar y reiniciar
          </button>
        )}
        {phase === "error" && (
          <button type="button" className="ghost-button small" onClick={onOpenReleases}>
            Abrir descargas
          </button>
        )}
        {(phase === "available" || phase === "error") && (
          <button type="button" className="ghost-button small" onClick={onDismiss}>
            Después
          </button>
        )}
      </div>
    </div>
  );
}