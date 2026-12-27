import { useEffect, useState, type FormEvent } from "react";
import { KeyRound, X } from "lucide-react";
import { useI18n, type Language } from "../lib/i18n";
import { useTheme, type Theme } from "../lib/theme";
import { vaultKdfInfo, vaultTransformKdf } from "../lib/tauri";
import type { KdfInfo } from "../lib/tauri";
import { formatShortcut, isMacPlatform } from "../lib/settings";
import type { DoubleClickAction, FontSize, Settings } from "../lib/settings";

type TabId = "general" | "shortcuts" | "entries" | "ui";
type ShortcutId = "focusSearch" | "lockVault";

const TABS: { id: TabId; label: string }[] = [
  { id: "general", label: "General" },
  { id: "shortcuts", label: "Atajos" },
  { id: "entries", label: "Gestión de entradas" },
  { id: "ui", label: "Interfaz" },
];

const SHORTCUT_ROWS: { id: ShortcutId; label: string; hint: string }[] = [
  { id: "focusSearch", label: "Buscar en el vault", hint: "Enfoca la barra de búsqueda." },
  { id: "lockVault", label: "Bloquear la bóveda", hint: "Cierra la sesión y bloquea la bóveda." },
];

interface SettingsModalProps {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  onClose: () => void;
}

export function SettingsModal({ settings, onChange, onClose }: SettingsModalProps) {
  const { t, lang, setLanguage } = useI18n();
  const { theme, setTheme } = useTheme();
  const [tab, setTab] = useState<TabId>("general");
  const [kdf, setKdf] = useState<KdfInfo | null>(null);
  const [kdfLoaded, setKdfLoaded] = useState(false);
  const [recording, setRecording] = useState<ShortcutId | null>(null);
  const [kdfForm, setKdfForm] = useState(false);
  const [kdfIterations, setKdfIterations] = useState("");
  const [kdfMemory, setKdfMemory] = useState("");
  const [kdfParallelism, setKdfParallelism] = useState("");
  const [kdfBusy, setKdfBusy] = useState(false);
  const [kdfError, setKdfError] = useState<string | null>(null);
  const [kdfDone, setKdfDone] = useState(false);
  const isMac = isMacPlatform();

  useEffect(() => {
    let cancelled = false;
    vaultKdfInfo()
      .then((info) => {
        if (!cancelled) {
          setKdf(info);
          setKdfLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setKdf(null);
          setKdfLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (recording) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const key = event.key === " " ? "space" : event.key.toLowerCase();
        if (key === "escape") {
          setRecording(null);
          return;
        }
        if (["control", "shift", "alt", "meta", "capslock"].includes(key)) return;
        const mac = isMacPlatform();
        const wantsMod = mac ? event.metaKey : event.ctrlKey;
        const otherMod = mac ? event.ctrlKey : event.metaKey;
        if (!wantsMod || otherMod) return;
        const parts = ["mod"];
        if (event.shiftKey) parts.push("shift");
        if (event.altKey) parts.push("alt");
        parts.push(key);
        onChange({ shortcuts: { ...settings.shortcuts, [recording]: parts.join("+") } });
        setRecording(null);
        return;
      }
      if (event.key === "Escape") onClose();
    }
    if (recording) {
      window.addEventListener("keydown", onKeyDown, true);
    } else {
      window.addEventListener("keydown", onKeyDown);
    }
    return () => window.removeEventListener("keydown", onKeyDown, Boolean(recording));
  }, [recording, onClose, onChange, settings.shortcuts]);

  function kdfFacts() {
    if (!kdfLoaded) return <span className="kdf-fact">{t("Cargando…")}</span>;
    if (!kdf) return <span className="kdf-fact">{t("Desconocido")}</span>;
    return (
      <>
        <span className="kdf-fact kdf-algo">{kdf.algorithm}</span>
        {kdf.iterations !== null ? (
          <span className="kdf-fact">{t("{n} iteraciones", { n: kdf.iterations.toLocaleString() })}</span>
        ) : null}
        {kdf.memoryBytes !== null ? (
          <span className="kdf-fact">
            {t("{n} MiB de memoria", { n: Math.round(kdf.memoryBytes / (1024 * 1024)) })}
          </span>
        ) : null}
        {kdf.parallelism !== null ? (
          <span className="kdf-fact">{t("paralelismo {n}", { n: kdf.parallelism })}</span>
        ) : null}
      </>
    );
  }

  function openKdfForm() {
    setKdfIterations(kdf && kdf.iterations !== null ? String(kdf.iterations) : "");
    setKdfMemory(
      kdf && kdf.memoryBytes !== null ? String(Math.round(kdf.memoryBytes / (1024 * 1024))) : "",
    );
    setKdfParallelism(kdf && kdf.parallelism !== null ? String(kdf.parallelism) : "");
    setKdfError(null);
    setKdfDone(false);
    setKdfForm(true);
  }

  async function submitKdfForm(event: FormEvent) {
    event.preventDefault();
    const iterations = Number(kdfIterations);
    const memoryMib = Number(kdfMemory);
    const parallelism = Number(kdfParallelism);
    if (
      !Number.isInteger(iterations) ||
      !Number.isInteger(memoryMib) ||
      !Number.isInteger(parallelism)
    ) {
      setKdfError(t("Ingresá números enteros válidos."));
      return;
    }
    setKdfBusy(true);
    setKdfError(null);
    try {
      const info = await vaultTransformKdf(iterations, memoryMib, parallelism);
      setKdf(info);
      setKdfLoaded(true);
      setKdfForm(false);
      setKdfDone(true);
    } catch (error) {
      setKdfError(error instanceof Error ? error.message : String(error));
    } finally {
      setKdfBusy(false);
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
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div className="modal-header">
          <div>
            <span className="eyebrow">Vaultix</span>
            <h2 id="settings-title">{t("Ajustes")}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label={t("Cerrar")}>
            <X size={18} />
          </button>
        </div>

        <div className="settings-tabs" role="tablist" aria-label={t("Ajustes")}>
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`settings-tab-${item.id}`}
              className={`settings-tab ${tab === item.id ? "active" : ""}`}
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
            >
              {t(item.label)}
            </button>
          ))}
        </div>

        <div
          className="modal-body"
          role="tabpanel"
          id={`settings-panel-${tab}`}
          aria-labelledby={`settings-tab-${tab}`}
        >
          {tab === "general" ? (
            <>
              <div className="settings-row">
                <div className="settings-row-text">
                  <strong>{t("Idioma")}</strong>
                </div>
                <div className="settings-row-control">
                  <select
                    className="text-input settings-select"
                    value={lang}
                    onChange={(event) => setLanguage(event.target.value as Language)}
                    aria-label={t("Idioma")}
                  >
                    <option value="es">{t("Español")}</option>
                    <option value="en">{t("Inglés")}</option>
                  </select>
                </div>
              </div>

              <div className="settings-row">
                <div className="settings-row-text">
                  <strong>{t("Tema")}</strong>
                </div>
                <div className="settings-row-control">
                  <select
                    className="text-input settings-select"
                    value={theme}
                    onChange={(event) => setTheme(event.target.value as Theme)}
                    aria-label={t("Tema")}
                  >
                    <option value="light">{t("Claro")}</option>
                    <option value="dark">{t("Oscuro")}</option>
                  </select>
                </div>
              </div>

              <div className="settings-row">
                <div className="settings-row-text">
                  <strong>{t("Protección de la bóveda (KDF)")}</strong>
                  <span className="modal-hint">
                    {t(
                      "Parámetros con los que se cifra esta bóveda; se pueden cambiar re-cifrando la bóveda.",
                    )}
                  </span>
                </div>
                <div className="kdf-facts">{kdfFacts()}</div>
              </div>

              {kdfDone && !kdfForm ? (
                <span className="settings-ok">
                  {t("Llave re-derivada con los nuevos parámetros.")}
                </span>
              ) : null}

              {!kdfForm ? (
                <button type="button" className="ghost-button small kdf-trigger" onClick={openKdfForm}>
                  <KeyRound size={14} aria-hidden="true" />
                  {t("Re-derivar llave…")}
                </button>
              ) : (
                <form className="kdf-form" onSubmit={(event) => void submitKdfForm(event)}>
                  <div className="kdf-form-grid">
                    <label className="edit-field">
                      <span className="edit-label">{t("Iteraciones")}</span>
                      <input
                        className="text-input"
                        type="number"
                        min={1}
                        max={1000000}
                        required
                        value={kdfIterations}
                        onChange={(event) => setKdfIterations(event.target.value)}
                      />
                    </label>
                    <label className="edit-field">
                      <span className="edit-label">{t("Memoria (MiB)")}</span>
                      <input
                        className="text-input"
                        type="number"
                        min={1}
                        max={4096}
                        required
                        value={kdfMemory}
                        onChange={(event) => setKdfMemory(event.target.value)}
                      />
                    </label>
                    <label className="edit-field">
                      <span className="edit-label">{t("Paralelismo")}</span>
                      <input
                        className="text-input"
                        type="number"
                        min={1}
                        max={64}
                        required
                        value={kdfParallelism}
                        onChange={(event) => setKdfParallelism(event.target.value)}
                      />
                    </label>
                  </div>
                  <p className="modal-hint">
                    {t(
                      "Se re-cifra la bóveda con los nuevos parámetros y se guarda una copia de seguridad del archivo antes de escribir. KeePassXC y las apps móviles leen los parámetros del header al abrir, así que siguen siendo compatibles; solo cambia cuánto tardan en desbloquear.",
                    )}
                  </p>
                  {kdfError ? <span className="settings-error">{kdfError}</span> : null}
                  <div className="kdf-form-actions">
                    <button
                      type="button"
                      className="ghost-button"
                      onClick={() => {
                        setKdfForm(false);
                        setKdfError(null);
                      }}
                      disabled={kdfBusy}
                    >
                      {t("Cancelar")}
                    </button>
                    <button type="submit" className="primary-button" disabled={kdfBusy}>
                      {kdfBusy ? t("Re-cifrando…") : t("Re-cifrar")}
                    </button>
                  </div>
                </form>
              )}
            </>
          ) : null}

          {tab === "shortcuts" ? (
            <>
              {SHORTCUT_ROWS.map((item) => {
                const combo = settings.shortcuts[item.id];
                const isRecording = recording === item.id;
                return (
                  <div className="settings-row" key={item.id}>
                    <div className="settings-row-text">
                      <strong>{t(item.label)}</strong>
                      <span className="modal-hint">{t(item.hint)}</span>
                    </div>
                    <div className="settings-row-control">
                      <button
                        type="button"
                        className={`ghost-button small shortcut-button ${isRecording ? "recording" : ""}`}
                        onClick={() => setRecording(isRecording ? null : item.id)}
                      >
                        {isRecording
                          ? t("Presioná la combinación…")
                          : combo
                            ? formatShortcut(combo, isMac)
                            : t("Desactivado")}
                      </button>
                      {combo ? (
                        <button
                          type="button"
                          className="icon-button"
                          onClick={() => {
                            onChange({ shortcuts: { ...settings.shortcuts, [item.id]: "" } });
                            setRecording(null);
                          }}
                          aria-label={t("Desactivar atajo")}
                          title={t("Desactivar atajo")}
                        >
                          <X size={14} />
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
              <p className="modal-hint">
                {t(
                  "Los atajos requieren Ctrl o ⌘ como modificadora. Pulsá Esc para cancelar la grabación.",
                )}
              </p>
            </>
          ) : null}

          {tab === "entries" ? (
            <>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={settings.confirmDelete}
                  onChange={(event) => onChange({ confirmDelete: event.target.checked })}
                />
                <span>{t("Pedir confirmación antes de eliminar una entrada")}</span>
              </label>

              <div className="settings-row">
                <div className="settings-row-text">
                  <strong>{t("Acción al hacer doble clic en una entrada")}</strong>
                </div>
                <div className="settings-row-control">
                  <select
                    className="text-input settings-select"
                    value={settings.doubleClickAction}
                    onChange={(event) => onChange({ doubleClickAction: event.target.value as DoubleClickAction })}
                    aria-label={t("Acción al hacer doble clic en una entrada")}
                  >
                    <option value="none">{t("Ninguna")}</option>
                    <option value="copyUrl">{t("Copiar la URL")}</option>
                    <option value="openUrl">{t("Abrir en el navegador")}</option>
                  </select>
                </div>
              </div>
            </>
          ) : null}

          {tab === "ui" ? (
            <div className="settings-row">
              <div className="settings-row-text">
                <strong>{t("Tamaño de fuente")}</strong>
                <span className="modal-hint">{t("Escala toda la interfaz.")}</span>
              </div>
              <div className="settings-row-control">
                <select
                  className="text-input settings-select"
                  value={settings.fontSize}
                  onChange={(event) => onChange({ fontSize: event.target.value as FontSize })}
                  aria-label={t("Tamaño de fuente")}
                >
                  <option value="small">{t("Pequeña")}</option>
                  <option value="medium">{t("Mediana")}</option>
                  <option value="large">{t("Grande")}</option>
                </select>
              </div>
            </div>
          ) : null}
        </div>

        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={onClose}>
            {t("Listo")}
          </button>
        </div>
      </div>
    </div>
  );
}