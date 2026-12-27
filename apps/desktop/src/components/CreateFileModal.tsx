import { useEffect, useState, type FormEvent } from "react";
import { FilePlus2, Loader2, X } from "lucide-react";
import { ensureKdbxExtension } from "../data/files";
import { useI18n } from "../lib/i18n";

interface CreateFileModalProps {
  keychainReady: boolean;
  onClose: () => void;
  onCreate: (name: string, password: string, remember: boolean) => void | Promise<void>;
}

export function CreateFileModal({ keychainReady, onClose, onCreate }: CreateFileModalProps) {
  const { t } = useI18n();
  const [name, setName] = useState("nuevo-vault.kdbx");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [remember, setRemember] = useState(false);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!name.trim()) {
      setError(t("Escribí un nombre para el archivo."));
      return;
    }
    if (password.length < 4) {
      setError(t("La contraseña maestra debe tener al menos 4 caracteres."));
      return;
    }
    if (password !== confirmPassword) {
      setError(t("Las contraseñas no coinciden."));
      return;
    }
    setBusy(true);
    try {
      await onCreate(ensureKdbxExtension(name), password, remember);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal file-modal" role="dialog" aria-modal="true" aria-labelledby="create-file-title">
        <div className="modal-header">
          <div>
            <span className="eyebrow">{t("Nueva base KDBX")}</span>
            <h2 id="create-file-title">{t("Crear archivo")}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label={t("Cerrar")}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={submit}>
          <div className="modal-body create-file-body">
            <label className="edit-field" htmlFor="create-file-name">
              <span className="edit-label">{t("Nombre del archivo")}</span>
              <input
                id="create-file-name"
                className="text-input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="mi-vault.kdbx"
                autoComplete="off"
                autoFocus
              />
            </label>

            <div className="create-file-grid">
              <label className="edit-field" htmlFor="create-file-password">
                <span className="edit-label">{t("Contraseña maestra")}</span>
                <input
                  id="create-file-password"
                  className="text-input"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="new-password"
                />
              </label>
              <label className="edit-field" htmlFor="create-file-confirm">
                <span className="edit-label">{t("Confirmar contraseña")}</span>
                <input
                  id="create-file-confirm"
                  className="text-input"
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  autoComplete="new-password"
                />
              </label>
            </div>

            {keychainReady ? (
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(event) => setRemember(event.target.checked)}
                />
                <span>{t("Recordar contraseña en el keychain del sistema")}</span>
              </label>
            ) : null}

            {error ? <p className="form-error" role="alert">{error}</p> : null}

            <p className="modal-hint">
              {t("Se creará un archivo KDBX 4.1 real. La ubicación la elegís en el diálogo del sistema.")}
            </p>
          </div>

          <div className="modal-actions">
            <button type="button" className="ghost-button" onClick={onClose}>
              {t("Cancelar")}
            </button>
            <button type="submit" className="primary-button" disabled={busy}>
              {busy ? (
                <>
                  <Loader2 size={16} className="spin" aria-hidden="true" />
                  {t("Creando…")}
                </>
              ) : (
                <>
                  <FilePlus2 size={16} aria-hidden="true" />
                  {t("Crear archivo")}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}