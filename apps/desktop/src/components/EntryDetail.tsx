import { useEffect, useState } from "react";
import { Pencil, Star, Clock } from "lucide-react";
import type { Template, VaultEntry } from "../types";
import { CATEGORIES } from "../data/templates";
import { formatRelativeDate, getExpiryInfo } from "../lib/format";
import { Icon } from "./Icon";
import { EntryHero, HERO_KEYS } from "./EntryHero";
import { FieldValue } from "./FieldValue";
import { EntryEdit } from "./EntryEdit";
import { WifiPanel } from "./WifiPanel";

interface EntryDetailProps {
  entry: VaultEntry;
  template: Template;
  copiedKey: string | null;
  onCopy: (label: string, value: string) => void;
  onSave: (entry: VaultEntry) => void;
  onDelete: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onConnectWifi?: (entry: VaultEntry) => Promise<string | null>;
}

export function EntryDetail({
  entry,
  template,
  copiedKey,
  onCopy,
  onSave,
  onDelete,
  onToggleFavorite,
  onConnectWifi,
}: EntryDetailProps) {
  const [editing, setEditing] = useState(false);
  const [revealed, setRevealed] = useState<Set<string>>(new Set());

  useEffect(() => {
    setEditing(false);
    setRevealed(new Set());
  }, [entry.id]);

  function toggleReveal(key: string) {
    setRevealed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  if (editing) {
    return (
      <EntryEdit
        entry={entry}
        template={template}
        onSave={(updated) => {
          onSave(updated);
          setEditing(false);
        }}
        onCancel={() => setEditing(false)}
        onDelete={() => onDelete(entry.id)}
      />
    );
  }

  const heroKeys = HERO_KEYS[template.layout] ?? [];
  const category = CATEGORIES.find((item) => item.id === template.category);
  const expiry = entry.expiresAt ? getExpiryInfo(entry.expiresAt) : null;

  const sections = template.sections
    .map((section) => ({
      title: section.title,
      fields: section.fields.filter((field) => !heroKeys.includes(field.key)),
    }))
    .filter((section) => section.fields.length > 0);

  const hasHero = heroKeys.length > 0;

  return (
    <div className="entry-detail">
      <div className="detail-topbar">
        <div className="detail-type">
          <span className="detail-type-icon">
            <Icon name={template.icon} size={17} />
          </span>
          <span>{template.name}</span>
          {category ? <span className="detail-category">· {category.label}</span> : null}
        </div>
        <div className="detail-topbar-actions">
          <button
            type="button"
            className={`icon-button ${entry.favorite ? "star-active" : ""}`}
            onClick={() => onToggleFavorite(entry.id)}
            aria-label={entry.favorite ? "Quitar de favoritos" : "Agregar a favoritos"}
            title={entry.favorite ? "Quitar de favoritos" : "Agregar a favoritos"}
          >
            <Star size={18} fill={entry.favorite ? "currentColor" : "none"} />
          </button>
          <button type="button" className="ghost-button" onClick={() => setEditing(true)}>
            <Pencil size={15} aria-hidden="true" />
            Editar
          </button>
        </div>
      </div>

      <header className="detail-header">
        <h1>{entry.title}</h1>
        <div className="detail-meta">
          {entry.tags.map((tag) => (
            <span className="tag" key={tag}>
              #{tag}
            </span>
          ))}
          <span className="detail-updated">
            <Clock size={13} aria-hidden="true" />
            Actualizado {formatRelativeDate(entry.updatedAt)}
          </span>
          {expiry && template.layout !== "certificate" ? (
            <span className={`pill pill-${expiry.tone}`}>
              {expiry.tone === "danger" ? "Vencido" : expiry.tone === "warn" ? "Vence pronto" : "Vigente"}
            </span>
          ) : null}
        </div>
      </header>

      <div className="detail-scroll">
        {hasHero ? (
          <EntryHero
            entry={entry}
            template={template}
            revealed={revealed}
            onToggleReveal={toggleReveal}
            onCopy={onCopy}
            copiedKey={copiedKey}
          />
        ) : null}

        {template.id === "wifi" ? <WifiPanel entry={entry} onConnectWifi={onConnectWifi} /> : null}

        {sections.map((section) => (
          <section className="detail-section" key={section.title}>
            <h2 className="section-title">{section.title}</h2>
            <div className="field-grid">
              {section.fields.map((field) => (
                <FieldValue
                  key={field.key}
                  field={field}
                  value={entry.fields[field.key] ?? ""}
                  revealed={revealed.has(field.key)}
                  copied={copiedKey === field.label}
                  onToggleReveal={() => toggleReveal(field.key)}
                  onCopy={onCopy}
                />
              ))}
            </div>
          </section>
        ))}

        {entry.extraFields.length ? (
          <section className="detail-section custom-section">
            <div className="section-heading-row">
              <h2 className="section-title">Campos personalizados</h2>
              <span className="section-count">{entry.extraFields.length}</span>
            </div>
            <div className="field-grid">
              {entry.extraFields.map((field) => (
                <FieldValue
                  key={field.key}
                  field={field}
                  value={entry.fields[field.key] ?? ""}
                  revealed={revealed.has(field.key)}
                  copied={copiedKey === field.label}
                  onToggleReveal={() => toggleReveal(field.key)}
                  onCopy={onCopy}
                />
              ))}
            </div>
          </section>
        ) : null}

        {!sections.length && !entry.extraFields.length && !hasHero ? (
          <p className="empty-hint">Esta entrada no tiene campos todavía. Editá para agregar información.</p>
        ) : null}
      </div>
    </div>
  );
}
