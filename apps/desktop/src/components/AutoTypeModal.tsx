import { useMemo, useState } from "react";
import { KeyRound, Search, X } from "lucide-react";
import { useI18n } from "../lib/i18n";
import type { VaultEntry } from "../types";

interface AutoTypeModalProps {
  entries: VaultEntry[];
  onClose: () => void;
  onPick: (entryId: string) => void;
}

export function AutoTypeModal({ entries, onClose, onPick }: AutoTypeModalProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return entries;
    return entries.filter((entry) => entry.title.toLowerCase().includes(normalized));
  }, [entries, query]);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal auto-type-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="auto-type-title"
      >
        <div className="modal-header">
          <div>
            <span className="eyebrow">{t("Auto-Type")}</span>
            <h2 id="auto-type-title">{t("Elige la entrada")}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label={t("Cerrar")}>
            <X size={18} />
          </button>
        </div>

        <div className="file-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Buscar en el vault…")}
            aria-label={t("Buscar en el vault")}
            autoFocus
          />
        </div>

        <div className="file-list">
          {filtered.length ? (
            filtered.map((entry) => (
              <button type="button" key={entry.id} className="file-row" onClick={() => onPick(entry.id)}>
                <span className="file-row-icon">
                  <KeyRound size={18} aria-hidden="true" />
                </span>
                <span className="file-row-text">
                  <strong>{entry.title}</strong>
                  <span>{entry.fields.username ?? entry.fields.user ?? ""}</span>
                </span>
              </button>
            ))
          ) : (
            <p className="modal-hint">{t("Ninguna entrada coincide con la búsqueda.")}</p>
          )}
        </div>

        <p className="modal-hint">
          {t(
            "Al elegir una entrada, tras 0,7 s se escriben usuario, Tab y contraseña en la ventana enfocada. En Linux requiere sesión X11 (Wayland no soportado).",
          )}
        </p>
      </div>
    </div>
  );
}