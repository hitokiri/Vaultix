import { useState, type MouseEvent as ReactMouseEvent } from "react";
import { AlertTriangle, Clock, Plus, Search, Star, Trash2 } from "lucide-react";
import type { Template, VaultEntry } from "../types";
import {
  formatCardNumber,
  formatDate,
  formatMonthYear,
  getExpiryInfo,
} from "../lib/format";
import { getAllFields } from "../data/templates";
import { ENTRY_DRAG_TYPE } from "../lib/drag";
import { useI18n } from "../lib/i18n";
import { Icon } from "./Icon";

interface EntryListProps {
  heading: string;
  entries: VaultEntry[];
  templates: Template[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onNewEntry?: () => void;
  onEmptyRecycleBin?: () => void;
  onEntryDoubleClick?: (entry: VaultEntry) => void;
  onEntryContextMenu?: (event: ReactMouseEvent, entry: VaultEntry) => void;
}

const SECRET_SUMMARY_KINDS = new Set(["password", "secret", "cvv", "pin", "privateKey", "totp"]);

function summarizeValue(kind: string, value: string, sensitive: boolean | undefined, t: (key: string) => string): string {
  if (!value) return "";
  if (kind === "cardNumber") return formatCardNumber(value, false);
  if (sensitive || SECRET_SUMMARY_KINDS.has(kind)) {
    if (kind === "multiline") return "••••••••";
    return "••••••••";
  }
  switch (kind) {
    case "url":
      return value.replace(/^https?:\/\//, "").split("/")[0];
    case "date":
      return formatDate(value);
    case "monthYear":
      return formatMonthYear(value);
    case "boolean":
      return value === "true" ? t("Sí") : t("No");
    case "multiline":
    case "address":
      return value.split("\n")[0].slice(0, 44);
    default:
      return value;
  }
}

function getSummary(entry: VaultEntry, template: Template, t: (key: string) => string): string {
  const fields = getAllFields(entry, template);
  const parts: string[] = [];
  for (const key of template.summaryFields) {
    const def = fields.find((field) => field.key === key);
    const raw = entry.fields[key] ?? "";
    if (!def || !raw) continue;
    const value = summarizeValue(def.kind, raw, def.sensitive, t);
    if (value) parts.push(value);
    if (parts.length === 2) break;
  }
  return parts.join(" · ");
}

export function EntryList({
  heading,
  entries,
  templates,
  selectedId,
  onSelect,
  onToggleFavorite,
  onNewEntry,
  onEmptyRecycleBin,
  onEntryDoubleClick,
  onEntryContextMenu,
}: EntryListProps) {
  const { t } = useI18n();
  const [draggingId, setDraggingId] = useState<string | null>(null);

  return (
    <section className="entry-list-panel" aria-label={t("Lista de entradas")}>
      <div className="list-header">
        <div>
          <h2 className="list-heading">{t(heading)}</h2>
          <span className="list-count">
            {entries.length} {entries.length === 1 ? t("entrada") : t("entradas")}
          </span>
        </div>
        {onEmptyRecycleBin ? (
          <button type="button" className="ghost-button" onClick={onEmptyRecycleBin}>
            <Trash2 size={16} aria-hidden="true" />
            {t("Vaciar papelera")}
          </button>
        ) : null}
        {onNewEntry ? (
          <button type="button" className="primary-button small" onClick={onNewEntry}>
            <Plus size={16} aria-hidden="true" />
            {t("Nueva")}
          </button>
        ) : null}
      </div>

      {entries.length ? (
        <ul className="entry-list">
          {entries.map((entry) => {
            const template = templates.find((item) => item.id === entry.templateId) ?? templates[templates.length - 1];
            const expiry = entry.expiresAt ? getExpiryInfo(entry.expiresAt) : null;
            const selected = selectedId === entry.id;
            const summary = getSummary(entry, template, t) || t("Sin datos");

            return (
              <li
                className={`entry-item ${selected ? "selected" : ""}`}
                key={entry.id}
                onContextMenu={(event) => {
                  event.preventDefault();
                  onEntryContextMenu?.(event, entry);
                }}
              >
                <button
                  type="button"
                  className={`entry-main ${draggingId === entry.id ? "dragging" : ""}`}
                  draggable
                  onDragStart={(event) => {
                    setDraggingId(entry.id);
                    event.dataTransfer.setData(ENTRY_DRAG_TYPE, entry.id);
                    event.dataTransfer.effectAllowed = "move";
                  }}
                  onDragEnd={() => setDraggingId(null)}
                  onClick={() => onSelect(entry.id)}
                  onDoubleClick={() => onEntryDoubleClick?.(entry)}
                  aria-current={selected ? "true" : undefined}
                >
                  <span className="entry-icon">
                    <Icon name={template.icon} size={18} />
                  </span>
                  <span className="entry-body">
                    <span className="entry-title-row">
                      <span className="entry-title">{entry.title}</span>
                      {expiry && (expiry.tone === "danger" || expiry.tone === "warn") ? (
                        <span className={`entry-expiry pill pill-${expiry.tone}`}>
                          {expiry.tone === "danger" ? <AlertTriangle size={11} aria-hidden="true" /> : <Clock size={11} aria-hidden="true" />}
                          {t(expiry.label)}
                        </span>
                      ) : null}
                    </span>
                    <span className="entry-summary">{summary}</span>
                    {entry.tags.length ? (
                      <span className="entry-tags">
                        {entry.tags.map((tag) => (
                          <span key={tag}>#{tag}</span>
                        ))}
                      </span>
                    ) : null}
                  </span>
                </button>
                <button
                  type="button"
                  className={`entry-star ${entry.favorite ? "active" : ""}`}
                  onClick={() => onToggleFavorite(entry.id)}
                  aria-label={entry.favorite ? t("Quitar {title} de favoritos", { title: entry.title }) : t("Agregar {title} a favoritos", { title: entry.title })}
                  title={entry.favorite ? t("Quitar de favoritos") : t("Agregar a favoritos")}
                >
                  <Star size={15} fill={entry.favorite ? "currentColor" : "none"} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="empty-list">
          <span className="empty-list-icon">
            <Search size={24} aria-hidden="true" />
          </span>
          <strong>{t("Sin resultados")}</strong>
          <p>{t("Probá con otra búsqueda o cambiá el filtro.")}</p>
        </div>
      )}
    </section>
  );
}