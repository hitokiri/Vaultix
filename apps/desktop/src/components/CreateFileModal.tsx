import { useEffect, useState, type FormEvent } from "react";
import { FilePlus2, Loader2, X } from "lucide-react";
import { ensureKdbxExtension } from "../data/files";

interface CreateFileModalProps {
  onClose: () => void;
  onCreate: (name: string, location: string, password: string) => void | Promise<void>;
  realMode?: boolean;
}

export function CreateFileModal({ onClose, onCreate, realMode = false }: CreateFileModalProps) {
  const [name, setName] = useState("nuevo-vault.kdbx");
  const [location, setLocation] = useState("~/Vaults");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
      setError("Escribí un nombre para el archivo.");
      return;
    }
    if (password.length < 4) {
      setError("La contraseña maestra debe tener al menos 4 caracteres.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    setBusy(true);
    try {
      await onCreate(ensureKdbxExtension(name), location, password);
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
            <span className="eyebrow">Nueva base KDBX</span>
            <h2 id="create-file-title">Crear archivo</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={submit}>
          <div className="modal-body create-file-body">
            <label className="edit-field" htmlFor="create-file-name">
              <span className="edit-label">Nombre del archivo</span>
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

            {realMode ? null : (
              <label className="edit-field" htmlFor="create-file-location">
                <span className="edit-label">Ubicación</span>
                <select
                  id="create-file-location"
                  className="text-input"
                  value={location}
                  onChange={(event) => setLocation(event.target.value)}
                >
                  <option value="~/Vaults">~/Vaults</option>
                  <option value="~/Documentos">~/Documentos</option>
                  <option value="/home/hiko/Documents/personal/share_sync">~/share_sync</option>
                  <option value="~/Escritorio">~/Escritorio</option>
                </select>
              </label>
            )}

            <div className="create-file-grid">
              <label className="edit-field" htmlFor="create-file-password">
                <span className="edit-label">Contraseña maestra</span>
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
                <span className="edit-label">Confirmar contraseña</span>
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

            {error ? <p className="form-error" role="alert">{error}</p> : null}

            <p className="modal-hint">
              {realMode
                ? "Se creará un archivo KDBX 4.1 real. La ubicación la elegís en el diálogo del sistema."
                : "Se creará un archivo KDBX 4.1 en la ubicación elegida. En este prototipo el archivo queda registrado en la biblioteca; la escritura real llega con el core Rust."}
            </p>
          </div>

          <div className="modal-actions">
            <button type="button" className="ghost-button" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="primary-button" disabled={busy}>
              {busy ? (
                <>
                  <Loader2 size={16} className="spin" aria-hidden="true" />
                  Creando…
                </>
              ) : (
                <>
                  <FilePlus2 size={16} aria-hidden="true" />
                  Crear archivo
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
