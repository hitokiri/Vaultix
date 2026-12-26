import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, Layers, Plus, Trash2, X } from "lucide-react";
import type { Category, CategoryId, FieldDef, FieldKind, Template, TemplateLayout } from "../types";
import { fieldKindLabel } from "../lib/format";
import { slugify, uniqueKey } from "../lib/id";
import { useI18n } from "../lib/i18n";
import { Icon } from "./Icon";

interface TemplateModalProps {
  templates: Template[];
  categories: Category[];
  onClose: () => void;
  onCreate: (template: Template) => void;
}

interface DraftField {
  id: string;
  label: string;
  kind: FieldKind;
  sensitive: boolean;
}

const TEMPLATE_FIELD_KINDS: FieldKind[] = [
  "text",
  "secret",
  "url",
  "email",
  "username",
  "password",
  "date",
  "monthYear",
  "number",
  "multiline",
  "boolean",
  "phone",
  "address",
  "cardNumber",
  "cvv",
  "pin",
  "privateKey",
  "totp",
  "file",
];

const LAYOUTS: { value: TemplateLayout; label: string }[] = [
  { value: "form", label: "Formulario" },
  { value: "card", label: "Tarjeta" },
  { value: "certificate", label: "Certificado" },
  { value: "passkey", label: "Passkey" },
  { value: "note", label: "Nota" },
];

const SECRET_KINDS = new Set<FieldKind>(["password", "secret", "cvv", "pin", "privateKey", "totp"]);

function newDraftField(): DraftField {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    label: "",
    kind: "text",
    sensitive: false,
  };
}

export function TemplateModal({ templates, categories, onClose, onCreate }: TemplateModalProps) {
  const { t } = useI18n();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<CategoryId>("access");
  const [layout, setLayout] = useState<TemplateLayout>("form");
  const [draftFields, setDraftFields] = useState<DraftField[]>([newDraftField()]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  function updateDraftField(id: string, patch: Partial<DraftField>) {
    setDraftFields((current) => current.map((field) => (field.id === id ? { ...field, ...patch } : field)));
  }

  function removeDraftField(id: string) {
    setDraftFields((current) => current.filter((field) => field.id !== id));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError(t("La plantilla necesita un nombre."));
      return;
    }
    const validFields = draftFields.filter((field) => field.label.trim());
    if (!validFields.length) {
      setError(t("Agregá al menos un campo con nombre."));
      return;
    }
    const usedKeys = new Set<string>();
    const fields: FieldDef[] = validFields.map((field) => {
      const key = uniqueKey(slugify(field.label), usedKeys);
      usedKeys.add(key);
      const sensitive = field.sensitive || SECRET_KINDS.has(field.kind);
      return {
        key,
        label: field.label.trim(),
        kind: field.kind,
        sensitive,
        copyable: true,
        fullWidth: field.kind === "multiline" || field.kind === "privateKey" || field.kind === "address",
        section: t("Campos"),
      };
    });
    const template: Template = {
      id: `custom-${slugify(trimmedName)}-${Date.now().toString(36)}`,
      name: trimmedName,
      description: description.trim() || t("Plantilla personalizada."),
      icon: "Shapes",
      category,
      layout,
      summaryFields: fields.slice(0, 2).map((field) => field.key),
      sections: [{ title: t("Campos"), fields }],
    };
    onCreate(template);
    setCreating(false);
    setName("");
    setDescription("");
    setCategory("access");
    setLayout("form");
    setDraftFields([newDraftField()]);
    setError(null);
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="modal modal-wide" role="dialog" aria-modal="true" aria-labelledby="templates-title">
        <div className="modal-header">
          <div className="modal-title-row">
            {creating ? (
              <button type="button" className="icon-button" onClick={() => setCreating(false)} aria-label={t("Volver a plantillas")}>
                <ArrowLeft size={18} />
              </button>
            ) : null}
            <div>
              <span className="eyebrow">{creating ? t("Diseñador") : t("Biblioteca")}</span>
              <h2 id="templates-title">{creating ? t("Nueva plantilla") : t("Plantillas")}</h2>
            </div>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label={t("Cerrar")}>
            <X size={18} />
          </button>
        </div>

        {creating ? (
          <form onSubmit={submit}>
            <div className="modal-body template-form">
              <div className="template-form-grid">
                <label className="edit-field" htmlFor="template-name">
                  <span className="edit-label">{t("Nombre")}</span>
                  <input
                    id="template-name"
                    className="text-input"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder={t("Ej. Cuenta de inversión")}
                    autoComplete="off"
                    autoFocus
                  />
                </label>
                <label className="edit-field" htmlFor="template-category">
                  <span className="edit-label">{t("Categoría")}</span>
                  <select
                    id="template-category"
                    className="text-input"
                    value={category}
                    onChange={(event) => setCategory(event.target.value as CategoryId)}
                  >
                    {categories.map((item) => (
                      <option value={item.id} key={item.id}>
                        {t(item.label)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="edit-field" htmlFor="template-layout">
                  <span className="edit-label">{t("Vista")}</span>
                  <select
                    id="template-layout"
                    className="text-input"
                    value={layout}
                    onChange={(event) => setLayout(event.target.value as TemplateLayout)}
                  >
                    {LAYOUTS.map((item) => (
                      <option value={item.value} key={item.value}>
                        {t(item.label)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="edit-field" htmlFor="template-description">
                  <span className="edit-label">{t("Descripción")}</span>
                  <input
                    id="template-description"
                    className="text-input"
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    placeholder={t("Qué datos guarda esta plantilla")}
                    autoComplete="off"
                  />
                </label>
              </div>

              <div className="section-heading-row">
                <h3 className="section-title">{t("Campos")}</h3>
                <button
                  type="button"
                  className="ghost-button small"
                  onClick={() => setDraftFields((current) => [...current, newDraftField()])}
                >
                  <Plus size={15} aria-hidden="true" />
                  {t("Agregar campo")}
                </button>
              </div>

              <div className="draft-fields">
                {draftFields.map((field, index) => {
                  const sensitive = field.sensitive || SECRET_KINDS.has(field.kind);
                  return (
                    <div className="draft-field-row" key={field.id}>
                      <span className="draft-field-index">{index + 1}</span>
                      <input
                        className="text-input"
                        value={field.label}
                        onChange={(event) => updateDraftField(field.id, { label: event.target.value })}
                        placeholder={t("Nombre del campo")}
                        aria-label={t("Nombre del campo {n}", { n: index + 1 })}
                        autoComplete="off"
                      />
                      <select
                        className="text-input"
                        value={field.kind}
                        onChange={(event) => updateDraftField(field.id, { kind: event.target.value as FieldKind })}
                        aria-label={t("Tipo del campo {n}", { n: index + 1 })}
                      >
                        {TEMPLATE_FIELD_KINDS.map((kind) => (
                          <option value={kind} key={kind}>
                            {t(fieldKindLabel(kind))}
                          </option>
                        ))}
                      </select>
                      <label className="checkbox-row compact">
                        <input
                          type="checkbox"
                          checked={sensitive}
                          disabled={SECRET_KINDS.has(field.kind)}
                          onChange={(event) => updateDraftField(field.id, { sensitive: event.target.checked })}
                        />
                        <span>{t("Sensible")}</span>
                      </label>
                      <button
                        type="button"
                        className="icon-button danger"
                        onClick={() => removeDraftField(field.id)}
                        aria-label={t("Eliminar campo {n}", { n: index + 1 })}
                        disabled={draftFields.length === 1}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  );
                })}
              </div>

              {error ? <p className="form-error">{error}</p> : null}
              <p className="modal-hint">
                {t("La vista principal, la edición y la lista se generan automáticamente a partir de estos campos.")}
              </p>
            </div>

            <div className="modal-actions">
              <button type="button" className="ghost-button" onClick={() => setCreating(false)}>
                {t("Cancelar")}
              </button>
              <button type="submit" className="primary-button">
                <Plus size={16} aria-hidden="true" />
                {t("Crear plantilla")}
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="modal-body">
              <div className="template-grid">
                {templates.map((template) => {
                  const category = categories.find((item) => item.id === template.category);
                  const fieldCount = template.sections.flatMap((section) => section.fields).length;
                  return (
                    <article className="template-card" key={template.id}>
                      <div className="template-card-top">
                        <span className="template-option-icon">
                          <Icon name={template.icon} size={19} />
                        </span>
                        <span className="pill pill-neutral">{category ? t(category.label) : template.category}</span>
                      </div>
                      <strong>{t(template.name)}</strong>
                      <p>{t(template.description)}</p>
                      <span className="template-card-meta">
                        {t("{n} campos · vista {layout}", {
                          n: fieldCount,
                          layout: t(LAYOUTS.find((item) => item.value === template.layout)?.label ?? template.layout),
                        })}
                      </span>
                    </article>
                  );
                })}
              </div>
            </div>
            <div className="modal-actions">
              <span className="modal-footer-note">
                <Layers size={15} aria-hidden="true" />
                {t("{n} plantillas disponibles", { n: templates.length })}
              </span>
              <button type="button" className="primary-button" onClick={() => setCreating(true)}>
                <Plus size={16} aria-hidden="true" />
                {t("Nueva plantilla")}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}