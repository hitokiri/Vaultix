import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  Check,
  Eye,
  EyeOff,
  Fingerprint,
  ShieldCheck,
  Wifi,
} from "lucide-react";
import type { Template, VaultEntry } from "../types";
import {
  formatCardNumber,
  formatDate,
  formatMonthYear,
  getExpiryInfo,
  maskSecret,
} from "../lib/format";
import { useI18n } from "../lib/i18n";

export const HERO_KEYS: Record<string, string[]> = {
  card: ["cardholder", "cardNumber", "expiry", "issuer"],
  certificate: ["subject", "issuer", "expiresAt", "fingerprint"],
  passkey: ["relyingParty", "username", "credentialId", "transports"],
  note: ["content"],
};

interface HeroProps {
  entry: VaultEntry;
  template: Template;
  revealed: Set<string>;
  onToggleReveal: (key: string) => void;
  onCopy: (label: string, value: string) => void;
  copiedKey: string | null;
}

function value(entry: VaultEntry, key: string): string {
  return entry.fields[key] ?? "";
}

function CreditCardHero({ entry, revealed, onToggleReveal }: HeroProps) {
  const { t } = useI18n();
  const cardNumber = value(entry, "cardNumber");
  const isRevealed = revealed.has("cardNumber");
  const expiry = value(entry, "expiry");

  return (
    <div className="credit-card-visual" aria-label={t("Vista de tarjeta")}>
      <div className="credit-card-top">
        <div>
          <span className="credit-card-kicker">{t("Tarjeta")}</span>
          <strong className="credit-card-issuer">{value(entry, "issuer") || t("Emisor")}</strong>
        </div>
        <div className="credit-card-top-right">
          <Wifi size={20} className="credit-card-contactless" aria-hidden="true" />
          <button
            type="button"
            className="credit-card-reveal"
            onClick={() => onToggleReveal("cardNumber")}
            aria-label={isRevealed ? t("Ocultar número de tarjeta") : t("Revelar número de tarjeta")}
          >
            {isRevealed ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </div>
      <div className="credit-card-chip" aria-hidden="true" />
      <div className="credit-card-number mono">{formatCardNumber(cardNumber, isRevealed)}</div>
      <div className="credit-card-bottom">
        <div>
          <span className="credit-card-label">{t("Titular")}</span>
          <span className="credit-card-value">{value(entry, "cardholder") || "—"}</span>
        </div>
        <div>
          <span className="credit-card-label">{t("Vencimiento")}</span>
          <span className="credit-card-value mono">{formatMonthYear(expiry)}</span>
        </div>
      </div>
    </div>
  );
}

function CertificateHero({ entry, template }: HeroProps) {
  const { t } = useI18n();
  const expiresAt = value(entry, "expiresAt");
  const info = getExpiryInfo(expiresAt);
  const StatusIcon = info.tone === "ok" ? CheckCircle2 : info.tone === "warn" ? Clock : AlertTriangle;

  return (
    <div className={`certificate-hero tone-${info.tone}`}>
      <div className="certificate-hero-icon">
        <ShieldCheck size={30} aria-hidden="true" />
      </div>
      <div className="certificate-hero-body">
        <div className="certificate-hero-top">
          <span className={`pill pill-${info.tone}`}>
            <StatusIcon size={13} aria-hidden="true" />
            {t(info.label)}
          </span>
          <span className="certificate-hero-type">{t(template.name)}</span>
        </div>
        <strong className="certificate-subject">{value(entry, "subject") || t("Certificado")}</strong>
        <span className="certificate-issuer">{t("Emitido por {issuer}", { issuer: value(entry, "issuer") || "—" })}</span>
        <div className="certificate-meta">
          <span>{t("Vence {date}", { date: formatDate(expiresAt) })}</span>
          {info.days !== null ? (
            <span>
              {info.days >= 0
                ? t("en {days} días", { days: info.days })
                : t("hace {days} días", { days: Math.abs(info.days) })}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function PasskeyHero({ entry, revealed, onToggleReveal, onCopy, copiedKey }: HeroProps) {
  const { t } = useI18n();
  const credentialId = value(entry, "credentialId");
  const isRevealed = revealed.has("credentialId");
  const transports = value(entry, "transports")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  return (
    <div className="passkey-hero">
      <div className="passkey-hero-icon">
        <Fingerprint size={34} aria-hidden="true" />
      </div>
      <div className="passkey-hero-body">
        <div className="passkey-hero-top">
          <span className="pill pill-accent">{t("Passkey")}</span>
          <span className="passkey-hero-note">WebAuthn · KDBX</span>
        </div>
        <strong className="passkey-rp">{value(entry, "relyingParty") || t("Relying party")}</strong>
        <span className="passkey-user">{value(entry, "username") || t("Sin usuario")}</span>
        <div className="passkey-credential-row">
          <span className="passkey-credential-label">Credential ID</span>
          <code className="passkey-credential-value">{isRevealed ? credentialId : maskSecret(credentialId)}</code>
          <button
            type="button"
            className="icon-button"
            onClick={() => onToggleReveal("credentialId")}
            aria-label={isRevealed ? t("Ocultar credential ID") : t("Revelar credential ID")}
          >
            {isRevealed ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => onCopy("Credential ID", credentialId)}
            aria-label={t("Copiar credential ID")}
          >
            {copiedKey === "Credential ID" ? <Check size={15} /> : <Copy size={15} />}
          </button>
        </div>
        {transports.length ? (
          <div className="passkey-transports">
            {transports.map((transport) => (
              <span className="pill pill-neutral" key={transport}>
                {transport}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function NoteHero({ entry, revealed, onToggleReveal }: HeroProps) {
  const { t } = useI18n();
  const content = value(entry, "content");
  const isRevealed = revealed.has("content");

  return (
    <div className="note-hero">
      <div className="note-hero-top">
        <span className="note-hero-label">{t("Nota cifrada")}</span>
        <button
          type="button"
          className="ghost-button small"
          onClick={() => onToggleReveal("content")}
        >
          {isRevealed ? <EyeOff size={15} /> : <Eye size={15} />}
          {isRevealed ? t("Ocultar") : t("Revelar")}
        </button>
      </div>
      <pre className="note-hero-content">{isRevealed ? content : maskSecret(content.slice(0, 28))}</pre>
    </div>
  );
}

export function EntryHero(props: HeroProps) {
  const { template } = props;
  switch (template.layout) {
    case "card":
      return <CreditCardHero {...props} />;
    case "certificate":
      return <CertificateHero {...props} />;
    case "passkey":
      return <PasskeyHero {...props} />;
    case "note":
      return <NoteHero {...props} />;
    default:
      return null;
  }
}