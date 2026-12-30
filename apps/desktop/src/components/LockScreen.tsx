import { useEffect, useRef, useState, type FormEvent } from "react";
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
} from "lucide-react";
import logoUrl from "@assets/logo.svg";
import { type VaultFile } from "../data/files";
import {
  fileTrash,
  keychainAvailable,
  keychainDelete,
  keychainRead,
  keychainStore,
  pickKdbxFile,
  pickKeyfile,
  pickSaveLocation,
  recentList,
  recentToFile,
} from "../lib/tauri";
import { useI18n } from "../lib/i18n";
import { readKeyfileFormats, writeKeyfileFormat } from "../lib/keyfileFormats";
import { CreateFileModal } from "./CreateFileModal";
import { FileLibraryModal } from "./FileLibraryModal";

interface RealUnlockOptions {
  path: string;
  password: string;
  keyfile?: string | null;
  keyfileFormat?: "raw" | "hex" | "auto" | null;
  create?: boolean;
}

interface LockScreenProps {
  vaultName: string;
  appVersion?: string;
  onUnlock: () => void;
  onRealUnlock?: (options: RealUnlockOptions) => Promise<string | null>;
  onPasskeyUnlock?: (path: string) => Promise<string | null>;
  autoUnlockLast?: boolean;
}

type UnlockMethod = "password" | "yubikey" | "passkey";

function baseName(path: string): string {
  return path.split("/").pop() ?? path;
}

export function LockScreen({ vaultName, appVersion, onUnlock, onRealUnlock, onPasskeyUnlock, autoUnlockLast }: LockScreenProps) {
  const { t } = useI18n();
  const [files, setFiles] = useState<VaultFile[]>([]);
  const [activeFile, setActiveFile] = useState<VaultFile | null>(null);
  const [method, setMethod] = useState<UnlockMethod>("password");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [keyfile, setKeyfile] = useState<string | null>(null);
  const [keyfileFormat, setKeyfileFormat] = useState<"raw" | "hex" | "auto">("auto");
  const [showFileLibrary, setShowFileLibrary] = useState(false);
  const [showCreateFile, setShowCreateFile] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [keychainReady, setKeychainReady] = useState(false);
  const [rememberPassword, setRememberPassword] = useState(false);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const autoUnlockDone = useRef(false);

  useEffect(() => {
    passwordInputRef.current?.focus();
  }, []);

  useEffect(() => {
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
  }, []);

  async function refreshRecents(): Promise<void> {
    const recents = await recentList();
    const mapped = recents.map(recentToFile);
    setFiles(mapped);
    setActiveFile((current) =>
      current && mapped.some((file) => file.path === current.path)
        ? current
        : (mapped[0] ?? null),
    );
  }

  async function handleTrashFile(file: VaultFile): Promise<void> {
    if (
      !window.confirm(
        t("¿Mover “{name}” a la papelera? Podrás restaurarlo desde ahí.", { name: file.name }),
      )
    ) {
      return;
    }
    try {
      await fileTrash(file.path);
      await refreshRecents();
      setStatus(t("Archivo movido a la papelera"));
    } catch (error) {
      setStatus(typeof error === "string" ? error : t("No se pudo mover el archivo a la papelera"));
    }
  }

  useEffect(() => {
    let cancelled = false;
    keychainAvailable()
      .then((available) => {
        if (!cancelled) setKeychainReady(available);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!activeFile || !keychainReady) return;
    let cancelled = false;
    keychainRead(activeFile.path)
      .then((saved) => {
        if (cancelled) return;
        setRememberPassword(saved !== null);
        if (saved !== null) {
          setPassword(saved);
          if (autoUnlockLast && !autoUnlockDone.current) {
            autoUnlockDone.current = true;
            void unlockWith(saved);
          }
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeFile, keychainReady]);

  function selectFile(file: VaultFile) {
    setActiveFile(file);
    setShowFileLibrary(false);
    setStatus(t("Base seleccionada: {name}", { name: file.name }));
  }

  async function handleBrowse() {
    const path = await pickKdbxFile();
    if (!path) return;
    selectFile({ id: path, name: baseName(path), path, size: "—", modifiedAt: "Ahora" });
  }

  async function handleKeyfilePick() {
    const path = await pickKeyfile();
    if (!path) return;
    setKeyfile(path);
    const savedFormat = readKeyfileFormats()[path];
    setKeyfileFormat(savedFormat === "raw" || savedFormat === "hex" ? savedFormat : "auto");
    setStatus(t("Archivo llave cargado: {name}", { name: baseName(path) }));
  }

  async function handleCreateFile(name: string, password: string, remember: boolean) {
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
    if (remember) {
      await keychainStore(path, password).catch(() => undefined);
    }
    onUnlock();
  }

  function handleMethodChange(next: UnlockMethod) {
    setMethod(next);
    setStatus(null);
  }

  async function handlePasswordSubmit(event: FormEvent) {
    event.preventDefault();
    await unlockWith(password);
  }

  async function unlockWith(candidate: string) {
    if (!activeFile) {
      setStatus(t("Elegí una base KDBX primero."));
      return;
    }
    if (!onRealUnlock) return;
    setBusy(true);
    setStatus(null);
    const error = await onRealUnlock({ path: activeFile.path, password: candidate, keyfile, keyfileFormat });
    setBusy(false);
    if (error) {
      setStatus(error);
      return;
    }
    if (keyfile) writeKeyfileFormat(activeFile.path, keyfileFormat);
    if (rememberPassword) {
      await keychainStore(activeFile.path, candidate).catch(() => undefined);
    } else if (keychainReady) {
      await keychainDelete(activeFile.path).catch(() => undefined);
    }
    onUnlock();
  }

  async function handlePasskeyUnlock() {
    if (!activeFile) {
      setStatus(t("Elegí una base KDBX primero."));
      return;
    }
    if (!onPasskeyUnlock) {
      setStatus(t("El desbloqueo con passkey se habilita en una fase posterior."));
      return;
    }
    setBusy(true);
    setStatus(null);
    const error = await onPasskeyUnlock(activeFile.path);
    setBusy(false);
    if (error) {
      setStatus(error);
      return;
    }
    onUnlock();
  }

  return (
    <div className="lock-screen">
      <div className="lock-shell">
        <div className="lock-brand-row">
          <img src={logoUrl} alt="" className="lock-mark" />
          <div>
            <span className="lock-brand-name">Vaultix</span>
            <span className="lock-brand-sub">
              {t("Bóveda local-first · KDBX 4.1")}
              {appVersion ? <span className="pill pill-neutral">v{appVersion}</span> : null}
            </span>
          </div>
        </div>

        <form className="lock-card" onSubmit={handlePasswordSubmit}>
          <div className="lock-card-head">
            <span className="eyebrow">{t("Bóveda bloqueada")}</span>
            <h1>{vaultName || t("Abrí tu bóveda")}</h1>
            <p className="lock-copy">{t("Elegí un método para desbloquear el archivo.")}</p>
          </div>

          <div className="lock-file-card">
            <span className="lock-file-icon">
              <Database size={19} aria-hidden="true" />
            </span>
            <span className="lock-file-text">
              <strong>{activeFile?.name ?? t("Ninguna base seleccionada")}</strong>
              <span>{activeFile?.path ?? t("Buscá un archivo .kdbx o creá uno nuevo.")}</span>
            </span>
            <button
              type="button"
              className="lock-file-action"
              onClick={() => setShowFileLibrary(true)}
              aria-label={t("Buscar archivo")}
              title={t("Buscar archivo")}
            >
              <Search size={16} />
            </button>
            <button
              type="button"
              className="lock-file-action"
              onClick={() => setShowCreateFile(true)}
              aria-label={t("Crear archivo")}
              title={t("Crear archivo")}
            >
              <FilePlus2 size={16} />
            </button>
          </div>

          <div className="lock-methods" role="tablist" aria-label={t("Método de desbloqueo")}>
            <button
              type="button"
              role="tab"
              aria-selected={method === "password"}
              className={`lock-method ${method === "password" ? "active" : ""}`}
              onClick={() => handleMethodChange("password")}
            >
              <LockKeyhole size={15} aria-hidden="true" />
              {t("Contraseña")}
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
                <span>{t("Contraseña maestra")}</span>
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
                    aria-label={showPassword ? t("Ocultar contraseña") : t("Mostrar contraseña")}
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
                  {keyfile ? t("Keyfile: {path}", { path: keyfile }) : t("Usar archivo llave")}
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
                    {t("Quitar")}
                  </button>
                ) : null}
                {keyfile ? (
                  <label className="lock-keyfile-format">
                    <span>{t("Formato")}</span>
                    <select
                      value={keyfileFormat}
                      onChange={(event) => setKeyfileFormat(event.target.value as "raw" | "hex" | "auto")}
                    >
                      <option value="auto">{t("Auto-detectar")}</option>
                      <option value="raw">{t("Binario")}</option>
                      <option value="hex">{t("Hexadecimal")}</option>
                    </select>
                  </label>
                ) : null}
              </div>

              {keychainReady ? (
                <label className="checkbox-row lock-remember">
                  <input
                    type="checkbox"
                    checked={rememberPassword}
                    onChange={(event) => setRememberPassword(event.target.checked)}
                  />
                  <span>{t("Recordar contraseña en el keychain del sistema")}</span>
                </label>
              ) : null}

              <button type="submit" className="primary-button lock-submit" disabled={busy}>
                {busy ? (
                  <>
                    <Loader2 size={17} className="spin" aria-hidden="true" />
                    {t("Desbloqueando…")}
                  </>
                ) : (
                  <>
                    {t("Desbloquear")}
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
                  <span>WebAuthn · PRF (hmac-secret)</span>
                </div>
              </div>

              <p className="lock-panel-copy">
                {t(
                  "Conectá tu YubiKey o cualquier llave de hardware con PRF (YubiKey 5 con firmware 5.4 o superior); el navegador la ofrece en el picker. Reutiliza la ceremonia WebAuthn/PRF de las passkeys: si la llave no está registrada todavía, desbloqueá con contraseña y registrala en Ajustes → Seguridad.",
                )}
              </p>

              <button
                type="button"
                className="primary-button lock-submit"
                onClick={() => void handlePasskeyUnlock()}
              >
                <Usb size={16} aria-hidden="true" />
                {t("Desbloquear con YubiKey")}
              </button>
            </div>
          ) : null}

          {method === "passkey" ? (
            <div className="lock-panel" role="tabpanel">
              <div className="lock-method-hero">
                <span className="method-icon">
                  <Smartphone size={22} aria-hidden="true" />
                </span>
                <div>
                  <strong>{t("Passkey del teléfono")}</strong>
                  <span>{t("WebAuthn híbrido · PRF · sin app companion")}</span>
                </div>
              </div>
              <p className="lock-panel-copy">
                {t("El teléfono firma el challenge y devuelve una salida PRF para desenvolver la credencial del vault. Necesita Bluetooth o internet.")}
              </p>
              <button
                type="button"
                className="primary-button lock-submit"
                disabled={busy}
                onClick={() => void handlePasskeyUnlock()}
              >
                {busy ? (
                  <Loader2 size={17} className="spin" aria-hidden="true" />
                ) : (
                  <QrCode size={16} aria-hidden="true" />
                )}
                {busy ? t("Esperando el passkey…") : t("Usar passkey del teléfono")}
              </button>
            </div>
          ) : null}

          {status ? (
            <p className="lock-status" role="status">
              {status}
            </p>
          ) : null}

          <p className="lock-hint">
            {t("Bóvedas KDBX 4.1 reales cifradas con Argon2id. Los métodos de hardware y passkey llegan en fases posteriores.")}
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
      </div>

      {showFileLibrary ? (
        <FileLibraryModal
          files={files}
          activeFileId={activeFile?.id ?? ""}
          onSelect={selectFile}
          onTrash={(file) => void handleTrashFile(file)}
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
          keychainReady={keychainReady}
          onClose={() => setShowCreateFile(false)}
          onCreate={handleCreateFile}
        />
      ) : null}
    </div>
  );
}