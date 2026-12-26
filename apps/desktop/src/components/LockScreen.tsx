import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  ArrowRight,
  Database,
  Eye,
  EyeOff,
  FileKey2,
  FilePlus2,
  Loader2,
  LockKeyhole,
  QrCode,
  Search,
  ShieldCheck,
  Smartphone,
  Usb,
  Vault,
} from "lucide-react";
import { INITIAL_FILES, formatFileSize, type VaultFile } from "../data/files";
import { pickKdbxFile, pickKeyfile, pickSaveLocation, recentList, recentToFile } from "../lib/tauri";
import { CreateFileModal } from "./CreateFileModal";
import { FileLibraryModal } from "./FileLibraryModal";

interface RealUnlockOptions {
  path: string;
  password: string;
  keyfile?: string | null;
  keyfileFormat?: "raw" | "hex" | null;
  create?: boolean;
}

interface LockScreenProps {
  vaultName: string;
  onUnlock: () => void;
  realMode?: boolean;
  onRealUnlock?: (options: RealUnlockOptions) => Promise<string | null>;
}

type UnlockMethod = "password" | "yubikey" | "passkey";
type PendingMethod = "yubikey" | "passkey";

const QR_CELLS: Array<[number, number]> = (() => {
  const cells: Array<[number, number]> = [];
  const finder = (x: number, y: number, ox: number, oy: number): boolean | null => {
    if (x < ox || x >= ox + 7 || y < oy || y >= oy + 7) return null;
    const dx = x - ox;
    const dy = y - oy;
    const ring = dx === 0 || dx === 6 || dy === 0 || dy === 6;
    const center = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4;
    return ring || center;
  };

  for (let y = 0; y < 21; y++) {
    for (let x = 0; x < 21; x++) {
      const finderCell = finder(x, y, 0, 0) ?? finder(x, y, 14, 0) ?? finder(x, y, 0, 14);
      if (finderCell === true || (finderCell === null && (x * 3 + y * 5 + x * y) % 7 < 3)) {
        cells.push([x, y]);
      }
    }
  }

  return cells;
})();

function PasskeyQr() {
  return (
    <svg className="passkey-qr" viewBox="0 0 21 21" role="img" aria-label="QR de passkey de demostración">
      <rect width="21" height="21" fill="#ffffff" />
      {QR_CELLS.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#0f172a" />
      ))}
    </svg>
  );
}

function baseName(path: string): string {
  return path.split("/").pop() ?? path;
}

export function LockScreen({ vaultName, onUnlock, realMode = false, onRealUnlock }: LockScreenProps) {
  const [files, setFiles] = useState<VaultFile[]>(realMode ? [] : INITIAL_FILES);
  const [activeFile, setActiveFile] = useState<VaultFile | null>(realMode ? null : INITIAL_FILES[0]);
  const [method, setMethod] = useState<UnlockMethod>("password");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [keyfile, setKeyfile] = useState<string | null>(null);
  const [keyfileFormat, setKeyfileFormat] = useState<"raw" | "hex">("raw");
  const [showFileLibrary, setShowFileLibrary] = useState(false);
  const [showCreateFile, setShowCreateFile] = useState(false);
  const [pending, setPending] = useState<PendingMethod | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const keyfileInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    passwordInputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!realMode) return;
    let cancelled = false;
    recentList()
      .then((recents) => {
        if (cancelled) return;
        const mapped = recents.map(recentToFile);
        setFiles(mapped);
        setActiveFile((current) => current ?? mapped[0] ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [realMode]);

  function selectFile(file: VaultFile) {
    setActiveFile(file);
    setShowFileLibrary(false);
    setPending(null);
    setStatus(`Base seleccionada: ${file.name}`);
  }

  async function handleBrowse() {
    if (!realMode) {
      fileInputRef.current?.click();
      return;
    }
    const path = await pickKdbxFile();
    if (!path) return;
    selectFile({ id: path, name: baseName(path), path, size: "—", modifiedAt: "Ahora" });
  }

  async function handleKeyfilePick() {
    if (!realMode) {
      keyfileInputRef.current?.click();
      return;
    }
    const path = await pickKeyfile();
    if (!path) return;
    setKeyfile(path);
    setStatus(`Archivo llave cargado: ${baseName(path)}`);
  }

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const picked: VaultFile = {
      id: `file-${Date.now()}`,
      name: file.name,
      path: file.name,
      size: formatFileSize(file.size),
      modifiedAt: "Ahora",
    };
    setFiles((current) => [picked, ...current.filter((item) => item.path !== picked.path)]);
    selectFile(picked);
  }

  function handleKeyfileInput(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setKeyfile(file.name);
    setStatus(`Archivo llave cargado: ${file.name}`);
  }

  async function handleCreateFile(name: string, location: string, password: string) {
    if (realMode) {
      const path = await pickSaveLocation(name);
      if (!path || !onRealUnlock) return;
      setBusy(true);
      setStatus(null);
      const error = await onRealUnlock({ path, password, create: true });
      setBusy(false);
      if (error) {
        setStatus(error);
        return;
      }
      onUnlock();
      return;
    }

    const created: VaultFile = {
      id: `file-${Date.now()}`,
      name,
      path: `${location}/${name}`,
      size: "4 KB",
      modifiedAt: "Ahora",
    };
    setFiles((current) => [created, ...current.filter((item) => item.path !== created.path)]);
    setActiveFile(created);
    setShowCreateFile(false);
    setShowFileLibrary(false);
    setPending(null);
    setMethod("password");
    setStatus(`Archivo “${name}” creado. Ya podés desbloquearlo.`);
  }

  function handleMethodChange(next: UnlockMethod) {
    setMethod(next);
    setPending(null);
    setStatus(null);
  }

  async function handlePasswordSubmit(event: FormEvent) {
    event.preventDefault();
    if (!realMode) {
      onUnlock();
      return;
    }
    if (!activeFile) {
      setStatus("Elegí una base KDBX primero.");
      return;
    }
    if (!onRealUnlock) return;
    setBusy(true);
    setStatus(null);
    const error = await onRealUnlock({ path: activeFile.path, password, keyfile, keyfileFormat });
    setBusy(false);
    if (error) {
      setStatus(error);
      return;
    }
    onUnlock();
  }

  function handleStartPending(next: PendingMethod) {
    if (realMode) {
      setStatus(
        next === "yubikey"
          ? "El desbloqueo con YubiKey se habilita en una fase posterior."
          : "El desbloqueo con passkey se habilita en una fase posterior.",
      );
      return;
    }
    setPending(next);
    setStatus(
      next === "yubikey"
        ? "Acercá la YubiKey y tocá el sensor."
        : "Escaneá el QR con el teléfono.",
    );
  }

  function handleCancelPending() {
    setPending(null);
    setStatus(null);
  }

  function handleConfirmPending() {
    setPending(null);
    setStatus(null);
    onUnlock();
  }

  return (
    <div className="lock-screen">
      <div className="lock-shell">
        <div className="lock-brand-row">
          <span className="lock-mark">
            <Vault size={28} aria-hidden="true" />
          </span>
          <div>
            <span className="lock-brand-name">Vaultix</span>
            <span className="lock-brand-sub">Bóveda local-first · KDBX 4.1</span>
          </div>
        </div>

        <form className="lock-card" onSubmit={handlePasswordSubmit}>
          <div className="lock-card-head">
            <span className="eyebrow">Bóveda bloqueada</span>
            <h1>{vaultName || (realMode ? "Abrí tu bóveda" : "Vaultix")}</h1>
            <p className="lock-copy">Elegí un método para desbloquear el archivo.</p>
          </div>

          <div className="lock-file-card">
            <span className="lock-file-icon">
              <Database size={19} aria-hidden="true" />
            </span>
            <span className="lock-file-text">
              <strong>{activeFile?.name ?? "Ninguna base seleccionada"}</strong>
              <span>{activeFile?.path ?? "Buscá un archivo .kdbx o creá uno nuevo."}</span>
            </span>
            <button
              type="button"
              className="lock-file-action"
              onClick={() => setShowFileLibrary(true)}
              aria-label="Buscar archivo"
              title="Buscar archivo"
            >
              <Search size={16} />
            </button>
            <button
              type="button"
              className="lock-file-action"
              onClick={() => setShowCreateFile(true)}
              aria-label="Crear archivo"
              title="Crear archivo"
            >
              <FilePlus2 size={16} />
            </button>
          </div>

          <div className="lock-methods" role="tablist" aria-label="Método de desbloqueo">
            <button
              type="button"
              role="tab"
              aria-selected={method === "password"}
              className={`lock-method ${method === "password" ? "active" : ""}`}
              onClick={() => handleMethodChange("password")}
            >
              <LockKeyhole size={15} aria-hidden="true" />
              Contraseña
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={method === "yubikey"}
              className={`lock-method ${method === "yubikey" ? "active" : ""}`}
              onClick={() => handleMethodChange("yubikey")}
            >
              <Usb size={15} aria-hidden="true" />
              YubiKey
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={method === "passkey"}
              className={`lock-method ${method === "passkey" ? "active" : ""}`}
              onClick={() => handleMethodChange("passkey")}
            >
              <Smartphone size={15} aria-hidden="true" />
              Passkey
            </button>
          </div>

          {method === "password" ? (
            <div className="lock-panel" role="tabpanel">
              <label className="lock-field" htmlFor="master-password">
                <span>Contraseña maestra</span>
                <div className="lock-input-wrap">
                  <LockKeyhole size={17} aria-hidden="true" />
                  <input
                    id="master-password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="••••••••••••"
                    autoComplete="current-password"
                    ref={passwordInputRef}
                  />
                  <button
                    type="button"
                    className="lock-eye"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </label>

              <div className="lock-keyfile-row">
                <button
                  type="button"
                  className="lock-link"
                  onClick={() => void handleKeyfilePick()}
                >
                  <FileKey2 size={14} aria-hidden="true" />
                  {keyfile ? `Keyfile: ${keyfile}` : "Usar archivo llave"}
                </button>
                {keyfile ? (
                  <button
                    type="button"
                    className="lock-link subtle"
                    onClick={() => {
                      setKeyfile(null);
                      setKeyfileFormat("raw");
                    }}
                  >
                    Quitar
                  </button>
                ) : null}
                {keyfile && realMode ? (
                  <label className="lock-keyfile-format">
                    <span>Formato</span>
                    <select
                      value={keyfileFormat}
                      onChange={(event) => setKeyfileFormat(event.target.value as "raw" | "hex")}
                    >
                      <option value="raw">Binario</option>
                      <option value="hex">Hexadecimal</option>
                    </select>
                  </label>
                ) : null}
              </div>

              <button type="submit" className="primary-button lock-submit" disabled={busy}>
                {busy ? (
                  <>
                    <Loader2 size={17} className="spin" aria-hidden="true" />
                    Desbloqueando…
                  </>
                ) : (
                  <>
                    Desbloquear
                    <ArrowRight size={17} aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          ) : null}

          {method === "yubikey" ? (
            <div className="lock-panel" role="tabpanel">
              <div className="lock-method-hero">
                <span className="method-icon">
                  <Usb size={22} aria-hidden="true" />
                </span>
                <div>
                  <strong>YubiKey</strong>
                  <span>HMAC-SHA1 · Slot 2 · challenge-response</span>
                </div>
              </div>

              {pending === "yubikey" ? (
                <div className="pending-panel">
                  <Loader2 size={18} className="spin" aria-hidden="true" />
                  <div>
                    <strong>Esperando la YubiKey…</strong>
                    <span>Acercá la llave y tocá el sensor.</span>
                  </div>
                </div>
              ) : (
                <p className="lock-panel-copy">
                  Usá la YubiKey configurada para este archivo. El challenge se deriva del seed del KDF.
                </p>
              )}

              {pending === "yubikey" ? (
                <div className="lock-inline-actions">
                  <button type="button" className="ghost-button" onClick={handleCancelPending}>
                    Cancelar
                  </button>
                  <button type="button" className="primary-button lock-submit" onClick={handleConfirmPending}>
                    Simular toque
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="primary-button lock-submit"
                  onClick={() => handleStartPending("yubikey")}
                >
                  <Usb size={16} aria-hidden="true" />
                  Desbloquear con YubiKey
                </button>
              )}
            </div>
          ) : null}

          {method === "passkey" ? (
            <div className="lock-panel" role="tabpanel">
              {pending === "passkey" ? (
                <div className="passkey-waiting">
                  <PasskeyQr />
                  <div className="passkey-waiting-text">
                    <strong>Escaneá el QR con tu teléfono</strong>
                    <span>
                      Abrí la passkey de Vaultix y aprobá el inicio de sesión. El resultado PRF se usa solo en memoria.
                    </span>
                    <div className="lock-inline-actions">
                      <button type="button" className="ghost-button" onClick={handleCancelPending}>
                        Cancelar
                      </button>
                      <button type="button" className="primary-button" onClick={handleConfirmPending}>
                        Simular aprobación
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div className="lock-method-hero">
                    <span className="method-icon">
                      <Smartphone size={22} aria-hidden="true" />
                    </span>
                    <div>
                      <strong>Passkey del teléfono</strong>
                      <span>WebAuthn híbrido · PRF · sin app companion</span>
                    </div>
                  </div>
                  <p className="lock-panel-copy">
                    El teléfono firma el challenge y devuelve una salida PRF para desenvolver la credencial del vault. Necesita Bluetooth o internet.
                  </p>
                  <button
                    type="button"
                    className="primary-button lock-submit"
                    onClick={() => handleStartPending("passkey")}
                  >
                    <QrCode size={16} aria-hidden="true" />
                    Usar passkey del teléfono
                  </button>
                </>
              )}
            </div>
          ) : null}

          {status ? (
            <p className="lock-status" role="status">
              {status}
            </p>
          ) : null}

          <p className="lock-hint">
            {realMode
              ? "Bóvedas KDBX 4.1 reales cifradas con Argon2id. Los métodos de hardware y passkey llegan en fases posteriores."
              : "Prototipo Fase 0: los métodos de hardware y passkey están simulados en la UI."}
          </p>

          <div className="lock-badges">
            <span className="pill pill-neutral">
              <ShieldCheck size={13} aria-hidden="true" />
              KDBX 4.1
            </span>
            <span className="pill pill-neutral">AES-256</span>
            <span className="pill pill-neutral">Argon2id</span>
          </div>
        </form>

        <input
          ref={fileInputRef}
          type="file"
          accept=".kdbx,application/x-keepass2"
          className="sr-only"
          onChange={handleFileInput}
          aria-label="Elegir archivo KDBX"
        />
        <input
          ref={keyfileInputRef}
          type="file"
          className="sr-only"
          onChange={handleKeyfileInput}
          aria-label="Elegir archivo llave"
        />
      </div>

      {showFileLibrary ? (
        <FileLibraryModal
          files={files}
          activeFileId={activeFile?.id ?? ""}
          onSelect={selectFile}
          onBrowse={() => void handleBrowse()}
          onCreate={() => {
            setShowFileLibrary(false);
            setShowCreateFile(true);
          }}
          onClose={() => setShowFileLibrary(false)}
        />
      ) : null}

      {showCreateFile ? (
        <CreateFileModal
          onClose={() => setShowCreateFile(false)}
          onCreate={handleCreateFile}
          realMode={realMode}
        />
      ) : null}
    </div>
  );
}
