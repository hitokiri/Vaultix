import { useEffect, useMemo, useState, type ChangeEvent, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Lock,
  Plus,
  Save,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { FieldDef, FieldKind, Template, VaultEntry } from "../types";
import { getTemplate, getTemplateFields } from "../data/templates";
import { fieldKindLabel, maskSecret } from "../lib/format";
import { slugify, uniqueKey } from "../lib/id";
import {
  generatePassword,
  readGeneratorOptions,
  writeGeneratorOptions,
  type GeneratorOptions,
} from "../lib/passwordGenerator";
import { GeneratorSettings } from "./GeneratorSettings";
import { useI18n } from "../lib/i18n";
import { detectTemplateId } from "../lib/vaultMapping";

interface EntryEditProps {
  entry: VaultEntry;
  templates: Template[];
  suggestions?: Record<string, string[]>;
  onSave: (entry: VaultEntry) => void | Promise<void>;
  onCancel: () => void;
  onDelete: () => void;
}

const CUSTOM_FIELD_KINDS: FieldKind[] = [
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
];

const SECRET_KINDS = new Set<FieldKind>(["password", "secret", "cvv", "pin", "privateKey", "totp"]);

const GENERATABLE_CUSTOM_KINDS = new Set<FieldKind>(["password", "secret"]);

function cloneEntry(entry: VaultEntry): VaultEntry {
  return {
    ...entry,
    tags: [...entry.tags],
    fields: { ...entry.fields },
    extraFields: entry.extraFields.map((field) => ({ ...field })),
  };
}

function inputTypeFor(kind: FieldKind): string {
  switch (kind) {
    case "email":
      return "email";
    case "url":
      return "url";
    case "phone":
      return "tel";
    case "number":
      return "number";
    case "date":
      return "date";
    case "monthYear":
      return "month";
    default:
      return "text";
  }
}

function isTextarea(kind: FieldKind): boolean {
  return kind === "multiline" || kind === "privateKey" || kind === "address";
}

interface FieldInputProps {
  field: FieldDef;
  value: string;
  suggest?: string[];
  revealed: boolean;
  onToggleReveal: () => void;
  onChange: (value: string) => void;
  onGenerate?: () => void;
  generatorSettings?: ReactNode;
  custom?: boolean;
  onRemove?: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
}

function FieldInput({
  field,
  value,
  suggest,
  revealed,
  onToggleReveal,
  onChange,
  onGenerate,
  generatorSettings,
  custom,
  onRemove,
  onMoveUp,
  onMoveDown,
  canMoveUp,
  canMoveDown,
}: FieldInputProps) {
  const { t } = useI18n();
  const secret = Boolean(field.sensitive) || SECRET_KINDS.has(field.kind);
  const masked = secret && !revealed && Boolean(value);
  const inputId = `field-${field.key}`;
  const label = t(field.label);
  const handleChange = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    onChange(event.target.value);
  const commonProps = {
    id: inputId,
    value,
    onChange: handleChange,
    autoComplete: "off",
    spellCheck: false,
  };

  return (
    <div className={`edit-field ${field.fullWidth ? "field-full" : ""}`}>
      <div className="edit-label-row">
        <label htmlFor={inputId} className="edit-label">
          {label}
          {custom ? <span className="field-tag">{t("personalizado")}</span> : null}
          {secret ? (
            <span className="field-lock" title={t("Campo sensible")}>
              <Lock size={12} aria-hidden="true" />
            </span>
          ) : null}
        </label>
        <div className="edit-field-tools">
          {onGenerate ? (
            <>
              <button
                type="button"
                className="icon-button generate"
                onClick={onGenerate}
                aria-label={t("Generar {label}", { label })}
                title={t("Generar valor")}
              >
                <Sparkles size={15} />
              </button>
              {generatorSettings}
            </>
          ) : null}
          {secret ? (
            <button
              type="button"
              className="icon-button"
              onClick={onToggleReveal}
              aria-label={revealed ? t("Ocultar {label}", { label }) : t("Revelar {label}", { label })}
            >
              {revealed ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          ) : null}
          {custom ? (
            <>
              <button
                type="button"
                className="icon-button"
                onClick={onMoveUp}
                disabled={!canMoveUp}
                aria-label={t("Subir {label}", { label })}
                title={t("Subir")}
              >
                <ArrowUp size={15} />
              </button>
              <button
                type="button"
                className="icon-button"
                onClick={onMoveDown}
                disabled={!canMoveDown}
                aria-label={t("Bajar {label}", { label })}
                title={t("Bajar")}
              >
                <ArrowDown size={15} />
              </button>
              <button
                type="button"
                className="icon-button danger"
                onClick={onRemove}
                aria-label={t("Eliminar {label}", { label })}
                title={t("Eliminar campo")}
              >
                <Trash2 size={15} />
              </button>
            </>
          ) : null}
        </div>
      </div>
      {field.kind === "select" ? (
        <select {...commonProps} className="text-input">
          <option value="">{t("Seleccionar…")}</option>
          {(field.options ?? []).map((option) => (
            <option value={option} key={option}>
              {option}
            </option>
          ))}
        </select>
      ) : field.kind === "boolean" ? (
        <select {...commonProps} className="text-input">
          <option value="false">{t("No")}</option>
          <option value="true">{t("Sí")}</option>
        </select>
      ) : isTextarea(field.kind) ? (
        <textarea
          id={inputId}
          value={masked ? maskSecret(value.slice(0, 80)) : value}
          onChange={masked ? undefined : handleChange}
          readOnly={masked}
          autoComplete="off"
          spellCheck={false}
          className={`text-input text-area ${field.kind === "privateKey" ? "mono" : ""} ${masked ? "is-masked" : ""}`}
          rows={field.kind === "privateKey" ? 5 : 3}
          placeholder={masked ? undefined : field.placeholder ? t(field.placeholder) : undefined}
        />
      ) : (
        <>
          <input
            {...commonProps}
            type={secret && !revealed ? "password" : inputTypeFor(field.kind)}
            className="text-input"
            placeholder={field.placeholder ? t(field.placeholder) : undefined}
            list={suggest?.length ? `${inputId}-suggest` : undefined}
          />
          {suggest?.length ? (
            <datalist id={`${inputId}-suggest`}>
              {suggest.map((option) => (
                <option value={option} key={option} />
              ))}
            </datalist>
          ) : null}
        </>
      )}
      {field.help ? <span className="edit-help">{t(field.help)}</span> : null}
    </div>
  );
}

export function EntryEdit({ entry, templates, suggestions, onSave, onCancel, onDelete }: EntryEditProps) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<VaultEntry>(() => cloneEntry(entry));
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [showAdd, setShowAdd] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newKind, setNewKind] = useState<FieldKind>("text");
  const [newSensitive, setNewSensitive] = useState(false);
  const [newValue, setNewValue] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [generatorOptions, setGeneratorOptions] = useState<GeneratorOptions>(readGeneratorOptions);

  useEffect(() => {
    setDraft(cloneEntry(entry));
    setRevealed(new Set());
    setShowAdd(false);
  }, [entry.id]);

  const activeTemplate = useMemo(() => getTemplate(templates, draft.templateId), [templates, draft.templateId]);
  const templateFields = useMemo(() => getTemplateFields(activeTemplate), [activeTemplate]);

  function setValue(key: string, value: string) {
    setDraft((current) => ({ ...current, fields: { ...current.fields, [key]: value } }));
  }

  function updateGeneratorOptions(patch: Partial<GeneratorOptions>) {
    setGeneratorOptions((current) => {
      const next = { ...current, ...patch };
      writeGeneratorOptions(next);
      return next;
    });
  }

  function toggleReveal(key: string) {
    setRevealed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function addCustomField() {
    const label = newLabel.trim();
    if (!label) {
      setAddError(t("El campo necesita un nombre."));
      return;
    }
    const existing = new Set<string>([
      ...templateFields.map((field) => field.key),
      ...draft.extraFields.map((field) => field.key),
    ]);
    const key = uniqueKey(slugify(label), existing);
    const field: FieldDef = {
      key,
      label,
      kind: newKind,
      sensitive: newSensitive || SECRET_KINDS.has(newKind),
      section: "Campos personalizados",
      copyable: true,
      fullWidth: newKind === "multiline" || newKind === "privateKey" || newKind === "address",
    };
    const detected = detectTemplateId({ [key]: "1" });
    setDraft((current) => {
      let templateId = current.templateId;
      let extraFields = [...current.extraFields, field];
      if (detected && detected !== templateId) {
        const newKeys = new Set(getTemplateFields(getTemplate(templates, detected)).map((item) => item.key));
        extraFields = extraFields.filter((item) => !newKeys.has(item.key));
        templateId = detected;
      }
      return {
        ...current,
        templateId,
        fields: { ...current.fields, [key]: newValue },
        extraFields,
      };
    });
    setNewLabel("");
    setNewKind("text");
    setNewSensitive(false);
    setNewValue("");
    setAddError(null);
    setShowAdd(false);
  }

  function removeCustomField(key: string) {
    setDraft((current) => {
      const fields = { ...current.fields };
      delete fields[key];
      return {
        ...current,
        fields,
        extraFields: current.extraFields.filter((field) => field.key !== key),
      };
    });
  }

  function moveCustomField(key: string, direction: -1 | 1) {
    setDraft((current) => {
      const index = current.extraFields.findIndex((field) => field.key === key);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.extraFields.length) return current;
      const extraFields = [...current.extraFields];
      const [item] = extraFields.splice(index, 1);
      extraFields.splice(target, 0, item);
      return { ...current, extraFields };
    });
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      await onSave({ ...draft, updatedAt: new Date().toISOString() });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="entry-edit">
      <div className="edit-banner">
        <div>
          <span className="eyebrow">{t("Edición")}</span>
          <strong>
            {t("Los campos se generan desde la plantilla “{name}”", { name: t(activeTemplate.name) })}
          </strong>
        </div>
        <span className="edit-banner-note">{t("Los campos personalizados también se muestran en la vista principal.")}</span>
      </div>

      <div className="edit-form">
        <div className="edit-field field-full">
          <label htmlFor="entry-title" className="edit-label">
            {t("Título")}
          </label>
          <input
            id="entry-title"
            className="text-input"
            value={draft.title}
            onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
            autoComplete="off"
          />
        </div>

        <div className="edit-field field-full">
          <label htmlFor="entry-template" className="edit-label">
            {t("Plantilla")}
          </label>
          <select
            id="entry-template"
            className="text-input"
            value={draft.templateId}
            onChange={(event) => setDraft((current) => ({ ...current, templateId: event.target.value }))}
          >
            {templates.map((option) => (
              <option value={option.id} key={option.id}>
                {t(option.name)}
              </option>
            ))}
          </select>
        </div>

        {activeTemplate.sections.map((section) => (
          <section className="edit-section" key={section.title}>
            <h3 className="section-title">{t(section.title)}</h3>
            <div className="edit-grid">
              {section.fields.map((field) => (
                <FieldInput
                  key={field.key}
                  field={field}
                  value={draft.fields[field.key] ?? ""}
                  suggest={suggestions?.[field.key]}
                  revealed={revealed.has(field.key)}
                  onToggleReveal={() => toggleReveal(field.key)}
                  onChange={(value) => setValue(field.key, value)}
                  onGenerate={field.generator ? () => setValue(field.key, generatePassword(generatorOptions)) : undefined}
                  generatorSettings={
                    field.generator ? (
                      <GeneratorSettings options={generatorOptions} onChange={updateGeneratorOptions} />
                    ) : undefined
                  }
                />
              ))}
            </div>
          </section>
        ))}

        <section className="edit-section">
          <div className="section-heading-row">
            <h3 className="section-title">{t("Campos personalizados")}</h3>
            <button type="button" className="ghost-button small" onClick={() => setShowAdd((current) => !current)}>
              {showAdd ? <X size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
              {showAdd ? t("Cerrar") : t("Agregar campo")}
            </button>
          </div>

          {draft.extraFields.length ? (
            <div className="edit-grid">
              {draft.extraFields.map((field, index) => (
                <FieldInput
                  key={field.key}
                  field={field}
                  value={draft.fields[field.key] ?? ""}
                  suggest={suggestions?.[field.key]}
                  revealed={revealed.has(field.key)}
                  onToggleReveal={() => toggleReveal(field.key)}
                  onChange={(value) => setValue(field.key, value)}
                  onGenerate={
                    GENERATABLE_CUSTOM_KINDS.has(field.kind)
                      ? () => setValue(field.key, generatePassword(generatorOptions))
                      : undefined
                  }
                  generatorSettings={
                    GENERATABLE_CUSTOM_KINDS.has(field.kind) ? (
                      <GeneratorSettings options={generatorOptions} onChange={updateGeneratorOptions} />
                    ) : undefined
                  }
                  custom
                  onRemove={() => removeCustomField(field.key)}
                  onMoveUp={() => moveCustomField(field.key, -1)}
                  onMoveDown={() => moveCustomField(field.key, 1)}
                  canMoveUp={index > 0}
                  canMoveDown={index < draft.extraFields.length - 1}
                />
              ))}
            </div>
          ) : (
            <p className="empty-hint">
              {t("Todavía no hay campos personalizados. Agregá uno para verlo en detalle, edición y lista.")}
            </p>
          )}

          {showAdd ? (
            <div className="add-field-panel">
              <div className="add-field-grid">
                <div className="edit-field">
                  <label htmlFor="new-field-label" className="edit-label">
                    {t("Nombre del campo")}
                  </label>
                  <input
                    id="new-field-label"
                    className="text-input"
                    value={newLabel}
                    onChange={(event) => setNewLabel(event.target.value)}
                    placeholder={t("Ej. Email de recuperación")}
                    autoComplete="off"
                  />
                </div>
                <div className="edit-field">
                  <label htmlFor="new-field-kind" className="edit-label">
                    {t("Tipo")}
                  </label>
                  <select
                    id="new-field-kind"
                    className="text-input"
                    value={newKind}
                    onChange={(event) => setNewKind(event.target.value as FieldKind)}
                  >
                    {CUSTOM_FIELD_KINDS.map((kind) => (
                      <option value={kind} key={kind}>
                        {t(fieldKindLabel(kind))}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="edit-field">
                  <label htmlFor="new-field-value" className="edit-label">
                    {t("Valor")}
                  </label>
                  <input
                    id="new-field-value"
                    className="text-input"
                    value={newValue}
                    onChange={(event) => setNewValue(event.target.value)}
                    placeholder={t("Opcional")}
                    autoComplete="off"
                  />
                </div>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={newSensitive || SECRET_KINDS.has(newKind)}
                    disabled={SECRET_KINDS.has(newKind)}
                    onChange={(event) => setNewSensitive(event.target.checked)}
                  />
                  <span>{t("Marcar como sensible")}</span>
                </label>
              </div>
              {addError ? <p className="form-error">{addError}</p> : null}
              <div className="add-field-actions">
                <button type="button" className="primary-button small" onClick={addCustomField}>
                  <Plus size={15} aria-hidden="true" />
                  {t("Agregar campo")}
                </button>
                <button type="button" className="ghost-button small" onClick={() => setShowAdd(false)}>
                  {t("Cancelar")}
                </button>
              </div>
            </div>
          ) : null}
        </section>
      </div>

      <div className="edit-actions">
        <button type="button" className="danger-button" onClick={onDelete}>
          <Trash2 size={15} aria-hidden="true" />
          {t("Eliminar entrada")}
        </button>
        <div className="edit-actions-right">
          <button type="button" className="ghost-button" onClick={onCancel}>
            {t("Cancelar")}
          </button>
          <button type="button" className="primary-button" onClick={save} disabled={saving}>
            <Save size={16} aria-hidden="true" />
            {t(saving ? "Guardando cambios" : "Guardar cambios")}
          </button>
        </div>
      </div>
    </div>
  );
}