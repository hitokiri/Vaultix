import { useEffect, useMemo, useState, type ChangeEvent } from "react";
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
import { getTemplateFields } from "../data/templates";
import { fieldKindLabel, maskSecret } from "../lib/format";
import { generateSecret, slugify, uniqueKey } from "../lib/id";

interface EntryEditProps {
  entry: VaultEntry;
  template: Template;
  onSave: (entry: VaultEntry) => void;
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
  revealed: boolean;
  onToggleReveal: () => void;
  onChange: (value: string) => void;
  onGenerate?: () => void;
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
  revealed,
  onToggleReveal,
  onChange,
  onGenerate,
  custom,
  onRemove,
  onMoveUp,
  onMoveDown,
  canMoveUp,
  canMoveDown,
}: FieldInputProps) {
  const secret = Boolean(field.sensitive) || SECRET_KINDS.has(field.kind);
  const masked = secret && !revealed && Boolean(value);
  const inputId = `field-${field.key}`;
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
          {field.label}
          {custom ? <span className="field-tag">personalizado</span> : null}
          {secret ? (
            <span className="field-lock" title="Campo sensible">
              <Lock size={12} aria-hidden="true" />
            </span>
          ) : null}
        </label>
        <div className="edit-field-tools">
          {onGenerate ? (
            <button
              type="button"
              className="icon-button generate"
              onClick={onGenerate}
              aria-label={`Generar ${field.label}`}
              title="Generar valor"
            >
              <Sparkles size={15} />
            </button>
          ) : null}
          {secret ? (
            <button
              type="button"
              className="icon-button"
              onClick={onToggleReveal}
              aria-label={revealed ? `Ocultar ${field.label}` : `Revelar ${field.label}`}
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
                aria-label={`Subir ${field.label}`}
                title="Subir"
              >
                <ArrowUp size={15} />
              </button>
              <button
                type="button"
                className="icon-button"
                onClick={onMoveDown}
                disabled={!canMoveDown}
                aria-label={`Bajar ${field.label}`}
                title="Bajar"
              >
                <ArrowDown size={15} />
              </button>
              <button
                type="button"
                className="icon-button danger"
                onClick={onRemove}
                aria-label={`Eliminar ${field.label}`}
                title="Eliminar campo"
              >
                <Trash2 size={15} />
              </button>
            </>
          ) : null}
        </div>
      </div>
      {field.kind === "select" ? (
        <select {...commonProps} className="text-input">
          <option value="">Seleccionar…</option>
          {(field.options ?? []).map((option) => (
            <option value={option} key={option}>
              {option}
            </option>
          ))}
        </select>
      ) : field.kind === "boolean" ? (
        <select {...commonProps} className="text-input">
          <option value="false">No</option>
          <option value="true">Sí</option>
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
          placeholder={masked ? undefined : field.placeholder}
        />
      ) : (
        <input
          {...commonProps}
          type={secret && !revealed ? "password" : inputTypeFor(field.kind)}
          className="text-input"
          placeholder={field.placeholder}
        />
      )}
      {field.help ? <span className="edit-help">{field.help}</span> : null}
    </div>
  );
}

export function EntryEdit({ entry, template, onSave, onCancel, onDelete }: EntryEditProps) {
  const [draft, setDraft] = useState<VaultEntry>(() => cloneEntry(entry));
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [showAdd, setShowAdd] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newKind, setNewKind] = useState<FieldKind>("text");
  const [newSensitive, setNewSensitive] = useState(false);
  const [newValue, setNewValue] = useState("");
  const [addError, setAddError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(cloneEntry(entry));
    setRevealed(new Set());
    setShowAdd(false);
  }, [entry.id]);

  const templateFields = useMemo(() => getTemplateFields(template), [template]);

  function setValue(key: string, value: string) {
    setDraft((current) => ({ ...current, fields: { ...current.fields, [key]: value } }));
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
      setAddError("El campo necesita un nombre.");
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
    setDraft((current) => ({
      ...current,
      fields: { ...current.fields, [key]: newValue },
      extraFields: [...current.extraFields, field],
    }));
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

  function save() {
    onSave({ ...draft, updatedAt: new Date().toISOString() });
  }

  return (
    <div className="entry-edit">
      <div className="edit-banner">
        <div>
          <span className="eyebrow">Edición</span>
          <strong>Los campos se generan desde la plantilla “{template.name}”</strong>
        </div>
        <span className="edit-banner-note">Los campos personalizados también se muestran en la vista principal.</span>
      </div>

      <div className="edit-form">
        <div className="edit-field field-full">
          <label htmlFor="entry-title" className="edit-label">
            Título
          </label>
          <input
            id="entry-title"
            className="text-input"
            value={draft.title}
            onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
            autoComplete="off"
          />
        </div>

        {template.sections.map((section) => (
          <section className="edit-section" key={section.title}>
            <h3 className="section-title">{section.title}</h3>
            <div className="edit-grid">
              {section.fields.map((field) => (
                <FieldInput
                  key={field.key}
                  field={field}
                  value={draft.fields[field.key] ?? ""}
                  revealed={revealed.has(field.key)}
                  onToggleReveal={() => toggleReveal(field.key)}
                  onChange={(value) => setValue(field.key, value)}
                  onGenerate={field.generator ? () => setValue(field.key, generateSecret()) : undefined}
                />
              ))}
            </div>
          </section>
        ))}

        <section className="edit-section">
          <div className="section-heading-row">
            <h3 className="section-title">Campos personalizados</h3>
            <button type="button" className="ghost-button small" onClick={() => setShowAdd((current) => !current)}>
              {showAdd ? <X size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
              {showAdd ? "Cerrar" : "Agregar campo"}
            </button>
          </div>

          {draft.extraFields.length ? (
            <div className="edit-grid">
              {draft.extraFields.map((field, index) => (
                <FieldInput
                  key={field.key}
                  field={field}
                  value={draft.fields[field.key] ?? ""}
                  revealed={revealed.has(field.key)}
                  onToggleReveal={() => toggleReveal(field.key)}
                  onChange={(value) => setValue(field.key, value)}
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
            <p className="empty-hint">Todavía no hay campos personalizados. Agregá uno para verlo en detalle, edición y lista.</p>
          )}

          {showAdd ? (
            <div className="add-field-panel">
              <div className="add-field-grid">
                <div className="edit-field">
                  <label htmlFor="new-field-label" className="edit-label">
                    Nombre del campo
                  </label>
                  <input
                    id="new-field-label"
                    className="text-input"
                    value={newLabel}
                    onChange={(event) => setNewLabel(event.target.value)}
                    placeholder="Ej. Email de recuperación"
                    autoComplete="off"
                  />
                </div>
                <div className="edit-field">
                  <label htmlFor="new-field-kind" className="edit-label">
                    Tipo
                  </label>
                  <select
                    id="new-field-kind"
                    className="text-input"
                    value={newKind}
                    onChange={(event) => setNewKind(event.target.value as FieldKind)}
                  >
                    {CUSTOM_FIELD_KINDS.map((kind) => (
                      <option value={kind} key={kind}>
                        {fieldKindLabel(kind)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="edit-field">
                  <label htmlFor="new-field-value" className="edit-label">
                    Valor
                  </label>
                  <input
                    id="new-field-value"
                    className="text-input"
                    value={newValue}
                    onChange={(event) => setNewValue(event.target.value)}
                    placeholder="Opcional"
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
                  <span>Marcar como sensible</span>
                </label>
              </div>
              {addError ? <p className="form-error">{addError}</p> : null}
              <div className="add-field-actions">
                <button type="button" className="primary-button small" onClick={addCustomField}>
                  <Plus size={15} aria-hidden="true" />
                  Agregar campo
                </button>
                <button type="button" className="ghost-button small" onClick={() => setShowAdd(false)}>
                  Cancelar
                </button>
              </div>
            </div>
          ) : null}
        </section>
      </div>

      <div className="edit-actions">
        <button type="button" className="danger-button" onClick={onDelete}>
          <Trash2 size={15} aria-hidden="true" />
          Eliminar entrada
        </button>
        <div className="edit-actions-right">
          <button type="button" className="ghost-button" onClick={onCancel}>
            Cancelar
          </button>
          <button type="button" className="primary-button" onClick={save}>
            <Save size={16} aria-hidden="true" />
            Guardar cambios
          </button>
        </div>
      </div>
    </div>
  );
}
