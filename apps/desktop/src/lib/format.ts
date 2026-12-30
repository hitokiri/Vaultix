let currentLocale = "es-AR";

export function setFormatLocale(language: string) {
  currentLocale = language === "en" ? "en-US" : "es-AR";
}

export function formatDate(value: string): string {
  if (!value) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return new Intl.DateTimeFormat(currentLocale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  })
    .format(date)
    .replace(".", "");
}

export function formatMonthYear(value: string): string {
  if (!value) return "—";
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) return value;
  const [, year, month] = match;
  return `${month}/${year.slice(-2)}`;
}

export function formatCardNumber(value: string, reveal: boolean): string {
  const digits = value.replace(/\D/g, "");
  if (!digits) return "—";
  if (!reveal) {
    return `•••• •••• •••• ${digits.slice(-4)}`;
  }
  return digits.replace(/(.{4})/g, "$1 ").trim();
}

export function maskSecret(value: string): string {
  const length = Math.min(Math.max(value.length, 8), 20);
  return "•".repeat(length);
}

export function maskTotp(): string {
  return "••• •••";
}

export function mockTotpCode(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  const code = String(Math.abs(hash) % 1_000_000).padStart(6, "0");
  return `${code.slice(0, 3)} ${code.slice(3)}`;
}

export function getTotpRemaining(now = new Date()): number {
  return 30 - (Math.floor(now.getTime() / 1000) % 30);
}

export interface ExpiryInfo {
  label: string;
  tone: "ok" | "warn" | "danger" | "neutral";
  days: number | null;
}

export function getExpiryInfo(value: string | undefined, now = new Date()): ExpiryInfo {
  if (!value) return { label: "Sin vencimiento", tone: "neutral", days: null };
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return { label: value, tone: "neutral", days: null };
  const target = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const days = Math.round((target - today) / 86_400_000);
  if (days < 0) return { label: "Vencido", tone: "danger", days };
  if (days <= 30) return { label: "Vence pronto", tone: "warn", days };
  return { label: "Vigente", tone: "ok", days };
}

export function expiringWithin(value: string | undefined, days: number, now = new Date()): boolean {
  if (days <= 0) return false;
  const info = getExpiryInfo(value, now);
  return info.days !== null && info.days >= 0 && info.days <= days;
}

export function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(currentLocale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return "Ahora";
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `Hace ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "Ayer";
  if (diffDays < 30) return `Hace ${diffDays} días`;
  return formatRelativeDate(iso);
}

export function fieldKindLabel(kind: string): string {
  const labels: Record<string, string> = {
    text: "Texto",
    secret: "Secreto",
    url: "URL",
    email: "Email",
    username: "Usuario",
    password: "Contraseña",
    totp: "TOTP",
    date: "Fecha",
    monthYear: "Mes/año",
    number: "Número",
    cardNumber: "Tarjeta",
    cvv: "CVV",
    pin: "PIN",
    multiline: "Texto largo",
    file: "Archivo",
    select: "Selección",
    boolean: "Booleano",
    phone: "Teléfono",
    address: "Dirección",
    certificate: "Certificado",
    privateKey: "Clave privada",
    passkey: "Passkey",
  };
  return labels[kind] ?? kind;
}

// `file-encoding` lo stampa el CLI az en todo `secret set --file`; Vaultix no
// lo gestiona. Las entradas guardadas antes del fix todavía lo traen dentro de
// `kvTags`: esta función lo quita al persistir para sanearlas.
export function stripFileEncodingTags(text: string): string {
  return text
    .split("\n")
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed) {
        return true;
      }
      const separator = trimmed.indexOf(":");
      const name = (separator === -1 ? trimmed : trimmed.slice(0, separator)).trim();
      return name !== "file-encoding";
    })
    .join("\n");
}

// `file-encoding` lo stampa el CLI az en todo `secret set --file`; Vaultix no
// lo gestiona, así que nunca se muestra ni se copia a la entrada.
export function formatAzureTags(tags: Record<string, string>): string {
  return Object.entries(tags)
    .filter(([name]) => name !== "file-encoding")
    .map(([name, value]) => (value ? `${name}: ${value}` : name))
    .join("\n");
}
