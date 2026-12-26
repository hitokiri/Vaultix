import { useEffect, useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import type { Template } from "../types";
import { useI18n } from "../lib/i18n";
import { Icon } from "./Icon";

interface NewEntryModalProps {
  templates: Template[];
  onClose: () => void;
  onCreate: (templateId: string, title: string) => void;
}

export function NewEntryModal({ templates, onClose, onCreate }: NewEntryModalProps) {
  const { t } = useI18n();
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "login");
  const [title, setTitle] = useState("");
  const selected = templates.find((template) => template.id === templateId) ?? templates[0];

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = title.trim();
    onCreate(templateId, trimmed || (selected ? t(selected.name) : ""));
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="new-entry-title">
        <div className="modal-header">
          <div>
            <span className="eyebrow">{t("Nueva entrada")}</span>
            <h2 id="new-entry-title">{t("Elegí una plantilla")}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label={t("Cerrar")}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={submit}>
          <div className="template-picker">
            {templates.map((template) => (
              <button
                type="button"
                key={template.id}
                className={`template-option ${templateId === template.id ? "selected" : ""}`}
                onClick={() => setTemplateId(template.id)}
                aria-pressed={templateId === template.id}
              >
                <span className="template-option-icon">
                  <Icon name={template.icon} size={18} />
                </span>
                <span className="template-option-text">
                  <strong>{t(template.name)}</strong>
                  <span>{t(template.description)}</span>
                </span>
              </button>
            ))}
          </div>

          <div className="modal-body">
            <label className="edit-field field-full" htmlFor="new-entry-name">
              <span className="edit-label">{t("Título")}</span>
              <input
                id="new-entry-name"
                className="text-input"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder={selected ? t(selected.name) : t("Nueva entrada")}
                autoComplete="off"
                autoFocus
              />
            </label>
            {selected ? (
              <p className="modal-hint">
                {t("Se creará con la plantilla {name} ({count} campos base). Después podés agregar campos personalizados.", {
                  name: t(selected.name),
                  count: selected.sections.flatMap((section) => section.fields).length,
                })}
              </p>
            ) : null}
          </div>

          <div className="modal-actions">
            <button type="button" className="ghost-button" onClick={onClose}>
              {t("Cancelar")}
            </button>
            <button type="submit" className="primary-button">
              <Plus size={16} aria-hidden="true" />
              {t("Crear entrada")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}