import { useEffect, useState } from "react";
import { Pencil, Star, Clock, RotateCcw } from "lucide-react";
import type {
  AzurePullOutcome,
  AzureUploadOutcome,
  Template,
  VaultEntry,
  FieldDef,
} from "../types";
import type { RpcGroup } from "../lib/tauri";
import { CATEGORIES } from "../data/templates";
import { formatRelativeDate, getExpiryInfo } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { Icon } from "./Icon";
import { EntryHero, HERO_KEYS } from "./EntryHero";
import { FieldValue } from "./FieldValue";
import { EntryEdit } from "./EntryEdit";
import { WifiPanel } from "./WifiPanel";

interface EntryDetailProps {
  entry: VaultEntry;
  template: Template;
  templates: Template[];
  groups: RpcGroup[];
  recycleBinId: string | null;
  onRestore: (entry: VaultEntry) => void | Promise<void>;
  suggestions?: Record<string, string[]>;
  copiedKey: string | null;
  onCopy: (label: string, value: string) => void;
  onSave: (entry: VaultEntry) => void;
  onDelete: (id: string, permanent: boolean) => void | Promise<void>;
  onDeleteRecycle: (id: string) => void | Promise<void>;
  onToggleFavorite: (id: string) => void;
  onConnectWifi?: (entry: VaultEntry) => Promise<string | null>;
  onAzureUpload?: (
    entry: VaultEntry,
    subscription: string | null,
  ) => Promise<AzureUploadOutcome>;
  onAzurePull?: (entry: VaultEntry, subscription: string | null) => Promise<AzurePullOutcome>;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  hideTotp?: boolean;
  hideNotes?: boolean;
  strengthColor?: boolean;
}

export function EntryDetail({
  entry,
  template,
  templates,
  groups,
  recycleBinId,
  onRestore,
  suggestions,
  copiedKey,
  onCopy,
  onSave,
  onDelete,
  onDeleteRecycle,
  onToggleFavorite,
  onConnectWifi,
  onAzureUpload,
  onAzurePull,
  editing,
  onEditingChange,
  hideTotp = false,
  hideNotes = false,
  strengthColor = false,
}: EntryDetailProps) {
  const { t } = useI18n();
  const [revealed, setRevealed] = useState<Set<string>>(new Set());

  useEffect(() => {
    onEditingChange(false);
    setRevealed(new Set());
  }, [entry.id, onEditingChange]);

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
        templates={templates}
        groups={groups}
        recycleBinId={recycleBinId}
        suggestions={suggestions}
        onSave={async (updated) => {
          await onSave(updated);
          onEditingChange(false);
        }}
        onCancel={() => onEditingChange(false)}
        onDelete={() => onDelete(entry.id, true)}
        onDeleteRecycle={() => onDeleteRecycle(entry.id)}
        onAzureUpload={onAzureUpload}
        onAzurePull={onAzurePull}
        onCopy={onCopy}
        copiedKey={copiedKey}
      />
    );
  }

  const heroKeys = HERO_KEYS[template.layout] ?? [];
  const category = CATEGORIES.find((item) => item.id === template.category);
  const expiry = entry.expiresAt ? getExpiryInfo(entry.expiresAt) : null;

  const hidden = (field: FieldDef) =>
    (hideTotp && field.kind === "totp") || (hideNotes && field.key === "notes");

  const sections = template.sections
    .map((section) => ({
      title: section.title,
      fields: section.fields.filter((field) => !heroKeys.includes(field.key) && !hidden(field)),
    }))
    .filter((section) => section.fields.length > 0);

  const extraFields = entry.extraFields.filter((field) => !hidden(field));

  const hasHero = heroKeys.length > 0;

  return (
    <div className="entry-detail">
      <div className="detail-topbar">
        <div className="detail-type">
          <span className="detail-type-icon">
            <Icon name={template.icon} size={17} />
          </span>
          <span>{t(template.name)}</span>
          {category ? <span className="detail-category">· {t(category.label)}</span> : null}
        </div>
        <div className="detail-topbar-actions">
          {entry.groupId && entry.groupId === recycleBinId ? (
            <button type="button" className="ghost-button" onClick={() => onRestore(entry)}>
              <RotateCcw size={15} aria-hidden="true" />
              {t("Restaurar")}
            </button>
          ) : null}
          <button
            type="button"
            className={`icon-button ${entry.favorite ? "star-active" : ""}`}
            onClick={() => onToggleFavorite(entry.id)}
            aria-label={entry.favorite ? t("Quitar de favoritos") : t("Agregar a favoritos")}
            title={entry.favorite ? t("Quitar de favoritos") : t("Agregar a favoritos")}
          >
            <Star size={18} fill={entry.favorite ? "currentColor" : "none"} />
          </button>
          <button type="button" className="ghost-button" onClick={() => onEditingChange(true)}>
            <Pencil size={15} aria-hidden="true" />
            {t("Editar")}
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
            {t("Actualizado {date}", { date: formatRelativeDate(entry.updatedAt) })}
          </span>
          {expiry && template.layout !== "certificate" ? (
            <span className={`pill pill-${expiry.tone}`}>
              {t(expiry.label)}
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
            <h2 className="section-title">{t(section.title)}</h2>
            <div className="field-grid">
              {section.fields.map((field) => (
                <FieldValue
                  key={field.key}
                  field={field}
                  value={entry.fields[field.key] ?? ""}
                  revealed={revealed.has(field.key)}
                  copied={copiedKey === field.label}
                  strengthColor={strengthColor}
                  onToggleReveal={() => toggleReveal(field.key)}
                  onCopy={onCopy}
                />
              ))}
            </div>
          </section>
        ))}

        {extraFields.length ? (
          <section className="detail-section custom-section">
            <div className="section-heading-row">
              <h2 className="section-title">{t("Campos personalizados")}</h2>
              <span className="section-count">{extraFields.length}</span>
            </div>
            <div className="field-grid">
              {extraFields.map((field) => (
                <FieldValue
                  key={field.key}
                  field={field}
                  value={entry.fields[field.key] ?? ""}
                  revealed={revealed.has(field.key)}
                  copied={copiedKey === field.label}
                  strengthColor={strengthColor}
                  onToggleReveal={() => toggleReveal(field.key)}
                  onCopy={onCopy}
                />
              ))}
            </div>
          </section>
        ) : null}

        {!sections.length && !extraFields.length && !hasHero ? (
          <p className="empty-hint">{t("Esta entrada no tiene campos todavía. Editá para agregar información.")}</p>
        ) : null}
      </div>
    </div>
  );
}