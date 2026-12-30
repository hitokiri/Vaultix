import { Check, Copy, ExternalLink, Eye, EyeOff, FileText } from "lucide-react";
import type { FieldDef } from "../types";
import {
  formatCardNumber,
  formatDate,
  formatMonthYear,
  maskSecret,
  maskTotp,
  mockTotpCode,
} from "../lib/format";
import { useI18n } from "../lib/i18n";
import { STRENGTH_CLASS, passwordStrength } from "../lib/strength";

interface FieldValueProps {
  field: FieldDef;
  value: string;
  revealed: boolean;
  copied: boolean;
  strengthColor?: boolean;
  onToggleReveal: () => void;
  onCopy: (label: string, value: string) => void;
}

const SECRET_KINDS = new Set(["password", "secret", "cvv", "pin", "privateKey", "totp"]);

function isSecretField(field: FieldDef): boolean {
  return Boolean(field.sensitive) || SECRET_KINDS.has(field.kind);
}

export function copyValue(field: FieldDef, value: string): string {
  if (field.kind === "totp") return mockTotpCode(value);
  if (field.kind === "cardNumber") return value.replace(/\D/g, "");
  return value;
}

function renderValue(
  field: FieldDef,
  value: string,
  revealed: boolean,
  secret: boolean,
  strengthColor: boolean,
) {
  const { t } = useI18n();
  if (!value) return <span className="field-empty">{t("Sin valor")}</span>;

  if (secret && !revealed) {
    if (field.kind === "cardNumber") return <span className="mono">{formatCardNumber(value, false)}</span>;
    if (field.kind === "totp") return <span className="mono">{maskTotp()}</span>;
    if (field.kind === "multiline" || field.kind === "address") {
      return <span className="mono">{maskSecret(value.slice(0, 20))}</span>;
    }
    return <span className="mono">{maskSecret(value)}</span>;
  }

  switch (field.kind) {
    case "cardNumber":
      return <span className="mono">{formatCardNumber(value, true)}</span>;
    case "totp":
      return (
        <span className="totp-value">
          <span className="mono">{mockTotpCode(value)}</span>
          <span className="totp-ring" aria-label={t("Código temporal")}>30s</span>
        </span>
      );
    case "password":
    case "secret":
    case "cvv":
    case "pin":
      return (
        <span className={`mono ${strengthColor ? STRENGTH_CLASS[passwordStrength(value)] : ""}`}>
          {value}
        </span>
      );
    case "privateKey":
      return <pre className="key-preview">{value}</pre>;
    case "date":
      return formatDate(value);
    case "monthYear":
      return formatMonthYear(value);
    case "url":
      return (
        <a className="field-link" href={value} target="_blank" rel="noreferrer">
          <span>{value}</span>
          <ExternalLink size={14} aria-hidden="true" />
        </a>
      );
    case "email":
      return (
        <a className="field-link" href={`mailto:${value}`}>
          {value}
        </a>
      );
    case "phone":
      return (
        <a className="field-link" href={`tel:${value.replace(/\s/g, "")}`}>
          {value}
        </a>
      );
    case "multiline":
    case "address":
      return <span className="field-multiline">{value}</span>;
    case "boolean":
      return <span className={`pill ${value === "true" ? "pill-ok" : "pill-neutral"}`}>{value === "true" ? t("Sí") : t("No")}</span>;
    case "select":
      return <span className="pill pill-accent">{value}</span>;
    case "file":
      return (
        <span className="file-value">
          <FileText size={16} aria-hidden="true" />
          <span>{value}</span>
        </span>
      );
    default:
      return <span>{value}</span>;
  }
}

export function FieldValue({
  field,
  value,
  revealed,
  copied,
  strengthColor = false,
  onToggleReveal,
  onCopy,
}: FieldValueProps) {
  const { t } = useI18n();
  const secret = isSecretField(field);
  const canCopy = Boolean(value) && (field.copyable || secret);
  const label = t(field.label);

  return (
    <div className={`field-value ${field.fullWidth ? "field-full" : ""} ${secret ? "field-secret" : ""}`}>
      <div className="field-label-row">
        <span className="field-label" title={field.help ? t(field.help) : undefined}>
          {label}
          {field.generator ? <span className="field-tag">{t("generable")}</span> : null}
        </span>
        <span className="field-actions">
          {secret && value ? (
            <button
              type="button"
              className="icon-button"
              onClick={onToggleReveal}
              aria-label={revealed ? t("Ocultar {label}", { label }) : t("Revelar {label}", { label })}
              title={revealed ? t("Ocultar") : t("Revelar")}
            >
              {revealed ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          ) : null}
          {canCopy ? (
            <button
              type="button"
              className="icon-button"
              onClick={() => onCopy(field.label, copyValue(field, value))}
              aria-label={t("Copiar {label}", { label })}
              title={t("Copiar")}
            >
              {copied ? <Check size={15} /> : <Copy size={15} />}
            </button>
          ) : null}
        </span>
      </div>
      <div className="field-content">
        {renderValue(field, value, revealed, secret, strengthColor)}
      </div>
    </div>
  );
}