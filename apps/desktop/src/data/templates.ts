import type { Category, FieldDef, Template, VaultEntry } from "../types";

export const CATEGORIES: Category[] = [
  { id: "access", label: "Accesos", icon: "KeyRound" },
  { id: "finance", label: "Finanzas", icon: "WalletCards" },
  { id: "identity", label: "Identidad", icon: "IdCard" },
  { id: "keys", label: "Claves y cert.", icon: "ShieldCheck" },
  { id: "notes", label: "Notas y otros", icon: "NotebookPen" },
];

const notesField: FieldDef = {
  key: "notes",
  label: "Notas",
  kind: "multiline",
  section: "Notas",
  placeholder: "Información adicional…",
  fullWidth: true,
};

export const BUILTIN_TEMPLATES: Template[] = [
  {
    id: "login",
    name: "Login",
    description: "Cuenta de usuario, contraseña, URL y 2FA.",
    icon: "KeyRound",
    category: "access",
    layout: "form",
    summaryFields: ["username", "url"],
    sections: [
      {
        title: "Credenciales",
        fields: [
          { key: "username", label: "Usuario", kind: "username", copyable: true },
          { key: "password", label: "Contraseña", kind: "password", sensitive: true, copyable: true, generator: true },
          { key: "url", label: "URL", kind: "url", copyable: true },
          { key: "totp", label: "TOTP", kind: "totp", sensitive: true, copyable: true, help: "Secreto TOTP o URI otpauth://" },
        ],
      },
      { title: "Notas", fields: [{ ...notesField, section: "Notas" }] },
    ],
  },
  {
    id: "credit-card",
    name: "Tarjeta de crédito",
    description: "Número, titular, vencimiento, CVV y PIN.",
    icon: "CreditCard",
    category: "finance",
    layout: "card",
    summaryFields: ["cardNumber", "expiry"],
    sections: [
      {
        title: "Tarjeta",
        fields: [
          { key: "cardholder", label: "Titular", kind: "text", copyable: true },
          { key: "cardNumber", label: "Número de tarjeta", kind: "cardNumber", sensitive: true, copyable: true },
          { key: "expiry", label: "Vencimiento", kind: "monthYear" },
          { key: "cvv", label: "CVV", kind: "cvv", sensitive: true, copyable: true },
          { key: "pin", label: "PIN", kind: "pin", sensitive: true, copyable: true },
          { key: "issuer", label: "Emisor", kind: "text" },
        ],
      },
      { title: "Notas", fields: [{ ...notesField, section: "Notas" }] },
    ],
  },
  {
    id: "bank-account",
    name: "Cuenta bancaria",
    description: "IBAN, SWIFT, banco y titular.",
    icon: "Landmark",
    category: "finance",
    layout: "form",
    summaryFields: ["bank", "iban"],
    sections: [
      {
        title: "Cuenta",
        fields: [
          { key: "bank", label: "Banco", kind: "text" },
          { key: "accountHolder", label: "Titular", kind: "text" },
          { key: "iban", label: "IBAN", kind: "text", sensitive: true, copyable: true },
          { key: "swift", label: "SWIFT / BIC", kind: "text", copyable: true },
          { key: "accountNumber", label: "Número de cuenta", kind: "text", sensitive: true, copyable: true },
        ],
      },
      { title: "Notas", fields: [{ ...notesField, section: "Notas" }] },
    ],
  },
  {
    id: "identity",
    name: "Identidad",
    description: "Documento de identidad, datos personales y contacto.",
    icon: "IdCard",
    category: "identity",
    layout: "form",
    summaryFields: ["documentNumber", "fullName"],
    sections: [
      {
        title: "Documento",
        fields: [
          { key: "fullName", label: "Nombre completo", kind: "text", copyable: true },
          { key: "documentType", label: "Tipo de documento", kind: "select", options: ["DNI", "Cédula", "Pasaporte", "Otro"] },
          { key: "documentNumber", label: "Número", kind: "text", sensitive: true, copyable: true },
          { key: "birthDate", label: "Fecha de nacimiento", kind: "date" },
          { key: "nationality", label: "Nacionalidad", kind: "text" },
          { key: "expiryDate", label: "Vencimiento", kind: "date" },
        ],
      },
      {
        title: "Contacto",
        fields: [
          { key: "email", label: "Email", kind: "email", copyable: true },
          { key: "phone", label: "Teléfono", kind: "phone", copyable: true },
          { key: "address", label: "Dirección", kind: "address", fullWidth: true },
        ],
      },
      { title: "Notas", fields: [{ ...notesField, section: "Notas" }] },
    ],
  },
  {
    id: "passport",
    name: "Pasaporte",
    description: "Número, nacionalidad, vigencia y MRZ.",
    icon: "BookUser",
    category: "identity",
    layout: "form",
    summaryFields: ["passportNumber", "nationality"],
    sections: [
      {
        title: "Pasaporte",
        fields: [
          { key: "fullName", label: "Nombre completo", kind: "text", copyable: true },
          { key: "passportNumber", label: "Número de pasaporte", kind: "text", sensitive: true, copyable: true },
          { key: "nationality", label: "Nacionalidad", kind: "text" },
          { key: "birthDate", label: "Fecha de nacimiento", kind: "date" },
          { key: "issueDate", label: "Emisión", kind: "date" },
          { key: "expiryDate", label: "Vencimiento", kind: "date" },
          { key: "mrz", label: "MRZ", kind: "multiline", sensitive: true, fullWidth: true },
        ],
      },
      { title: "Notas", fields: [{ ...notesField, section: "Notas" }] },
    ],
  },
  {
    id: "driver-license",
    name: "Licencia de conducir",
    description: "Número, categorías y vigencia.",
    icon: "Car",
    category: "identity",
    layout: "form",
    summaryFields: ["licenseNumber", "expiryDate"],
    sections: [
      {
        title: "Licencia",
        fields: [
          { key: "fullName", label: "Titular", kind: "text" },
          { key: "licenseNumber", label: "Número", kind: "text", sensitive: true, copyable: true },
          { key: "categories", label: "Categorías", kind: "text", placeholder: "B1, B, C…" },
          { key: "issueDate", label: "Emisión", kind: "date" },
          { key: "expiryDate", label: "Vencimiento", kind: "date" },
        ],
      },
      { title: "Notas", fields: [{ ...notesField, section: "Notas" }] },
    ],
  },
  {
    id: "api-key",
    name: "API key / token",
    description: "Clave de API, entorno y vencimiento.",
    icon: "Braces",
    category: "keys",
    layout: "form",
    summaryFields: ["service", "environment"],
    sections: [
      {
        title: "Credenciales",
        fields: [
          { key: "service", label: "Servicio", kind: "text" },
          { key: "keyId", label: "Key ID", kind: "text", copyable: true },
          { key: "secret", label: "Secret", kind: "secret", sensitive: true, copyable: true, generator: true, fullWidth: true },
          { key: "environment", label: "Entorno", kind: "select", options: ["production", "staging", "development"] },
          { key: "endpoint", label: "Endpoint", kind: "url", copyable: true },
          { key: "expiresAt", label: "Vencimiento", kind: "date" },
        ],
      },
      { title: "Notas", fields: [{ ...notesField, section: "Notas" }] },
    ],
  },
  {
    id: "azkv",
    name: "Secreto de Azure Key Vault",
    description: "Secreto importado de Azure Key Vault: valor, etiquetas, identificador y fechas de Azure.",
    icon: "Cloud",
    category: "keys",
    layout: "form",
    summaryFields: ["kvVault", "kvTags"],
    sections: [
      {
        title: "Secreto",
        fields: [
          { key: "kvValue", label: "Valor del secreto", kind: "secret", sensitive: true, copyable: true, fullWidth: true },
          { key: "kvVault", label: "Key Vault", kind: "text", copyable: true },
          { key: "kvIdentifier", label: "Identificador", kind: "url", copyable: true, fullWidth: true },
          { key: "kvContentType", label: "Content type", kind: "text" },
          { key: "kvTags", label: "Tags", kind: "multiline", fullWidth: true, help: "Pares nombre: valor de las etiquetas del secreto en Azure, una por línea." },
        ],
      },
      {
        title: "Fechas (Azure)",
        fields: [
          { key: "kvCreated", label: "Creado", kind: "text" },
          { key: "kvUpdated", label: "Actualizado", kind: "text" },
          { key: "kvActivationAt", label: "Activo desde", kind: "text" },
          { key: "kvExpiresAt", label: "Expira", kind: "text" },
        ],
      },
      { title: "Notas", fields: [{ ...notesField, section: "Notas" }] },
    ],
  },
  {
    id: "ssh-key",
    name: "Clave SSH",
    description: "Host, usuario, clave privada y passphrase.",
    icon: "Terminal",
    category: "keys",
    layout: "form",
    summaryFields: ["host", "user"],
    sections: [
      {
        title: "Conexión",
        fields: [
          { key: "host", label: "Host", kind: "text", copyable: true },
          { key: "user", label: "Usuario", kind: "username", copyable: true },
          { key: "port", label: "Puerto", kind: "number", placeholder: "22" },
          { key: "keyType", label: "Tipo de clave", kind: "select", options: ["ed25519", "rsa", "ecdsa", "sk-ssh-ed25519"] },
        ],
      },
      {
        title: "Clave",
        fields: [
          { key: "privateKey", label: "Clave privada", kind: "privateKey", sensitive: true, copyable: true, fullWidth: true },
          { key: "publicKey", label: "Clave pública", kind: "multiline", copyable: true, fullWidth: true },
          { key: "passphrase", label: "Passphrase", kind: "secret", sensitive: true, copyable: true },
        ],
      },
      { title: "Notas", fields: [{ ...notesField, section: "Notas" }] },
    ],
  },
  {
    id: "certificate",
    name: "Certificado X.509",
    description: "Certificado, clave privada, vigencia y huella.",
    icon: "BadgeCheck",
    category: "keys",
    layout: "certificate",
    summaryFields: ["subject", "expiresAt"],
    sections: [
      {
        title: "Certificado",
        fields: [
          { key: "subject", label: "Subject", kind: "text", fullWidth: true },
          { key: "issuer", label: "Issuer", kind: "text", fullWidth: true },
          { key: "serialNumber", label: "Número de serie", kind: "text", copyable: true },
          { key: "validFrom", label: "Válido desde", kind: "date" },
          { key: "expiresAt", label: "Vence", kind: "date" },
          { key: "fingerprint", label: "Huella SHA-256", kind: "text", copyable: true, fullWidth: true },
        ],
      },
      {
        title: "Archivos y clave",
        fields: [
          { key: "certificateFile", label: "Certificado", kind: "file", fullWidth: true },
          { key: "privateKey", label: "Clave privada", kind: "privateKey", sensitive: true, copyable: true, fullWidth: true },
          { key: "passphrase", label: "Passphrase", kind: "secret", sensitive: true, copyable: true },
        ],
      },
      { title: "Notas", fields: [{ ...notesField, section: "Notas" }] },
    ],
  },
  {
    id: "passkey",
    name: "Passkey",
    description: "Credencial WebAuthn guardada en el vault.",
    icon: "Fingerprint",
    category: "access",
    layout: "passkey",
    summaryFields: ["relyingParty", "username"],
    sections: [
      {
        title: "Passkey",
        fields: [
          { key: "relyingParty", label: "Relying party", kind: "text", copyable: true },
          { key: "username", label: "Usuario", kind: "username", copyable: true },
          { key: "userHandle", label: "User handle", kind: "text", sensitive: true },
          { key: "credentialId", label: "Credential ID", kind: "text", sensitive: true, copyable: true, fullWidth: true },
          { key: "publicKey", label: "Clave pública", kind: "multiline", fullWidth: true },
          { key: "privateKey", label: "Clave privada", kind: "privateKey", sensitive: true, fullWidth: true },
          { key: "signCount", label: "Sign count", kind: "number" },
          { key: "transports", label: "Transportes", kind: "text", placeholder: "internal, hybrid, usb, nfc" },
        ],
      },
      { title: "Notas", fields: [{ ...notesField, section: "Notas" }] },
    ],
  },
  {
    id: "secure-note",
    name: "Nota segura",
    description: "Texto libre cifrado.",
    icon: "NotebookPen",
    category: "notes",
    layout: "note",
    summaryFields: ["content"],
    sections: [
      {
        title: "Nota",
        fields: [{ key: "content", label: "Contenido", kind: "multiline", sensitive: true, fullWidth: true }],
      },
    ],
  },
  {
    id: "software-license",
    name: "Licencia de software",
    description: "Clave de licencia, producto y vencimiento.",
    icon: "KeySquare",
    category: "notes",
    layout: "form",
    summaryFields: ["product", "licensedTo"],
    sections: [
      {
        title: "Licencia",
        fields: [
          { key: "product", label: "Producto", kind: "text" },
          { key: "licenseKey", label: "Clave de licencia", kind: "secret", sensitive: true, copyable: true, fullWidth: true },
          { key: "licensedTo", label: "Licenciado a", kind: "text" },
          { key: "seats", label: "Puestos", kind: "number" },
          { key: "purchasedAt", label: "Compra", kind: "date" },
          { key: "expiresAt", label: "Vencimiento", kind: "date" },
        ],
      },
      { title: "Notas", fields: [{ ...notesField, section: "Notas" }] },
    ],
  },
  {
    id: "recovery-codes",
    name: "Códigos de recuperación",
    description: "Códigos de un solo uso para recuperar acceso.",
    icon: "LifeBuoy",
    category: "notes",
    layout: "form",
    summaryFields: ["service", "codes"],
    sections: [
      {
        title: "Códigos",
        fields: [
          { key: "service", label: "Servicio", kind: "text" },
          { key: "codes", label: "Códigos", kind: "multiline", sensitive: true, copyable: true, fullWidth: true },
          { key: "usedCodes", label: "Códigos usados", kind: "multiline", fullWidth: true },
        ],
      },
      { title: "Notas", fields: [{ ...notesField, section: "Notas" }] },
    ],
  },
  {
    id: "wifi",
    name: "Wi-Fi",
    description: "SSID, contraseña y seguridad.",
    icon: "Wifi",
    category: "access",
    layout: "form",
    summaryFields: ["ssid", "security"],
    sections: [
      {
        title: "Red",
        fields: [
          { key: "ssid", label: "SSID", kind: "text", copyable: true },
          { key: "security", label: "Seguridad", kind: "select", options: ["WPA3", "WPA2", "WPA", "Abierta"] },
          { key: "password", label: "Contraseña", kind: "password", sensitive: true, copyable: true, generator: true },
          { key: "hidden", label: "Red oculta", kind: "boolean" },
          { key: "bssid", label: "BSSID", kind: "text", copyable: true },
        ],
      },
      { title: "Notas", fields: [{ ...notesField, section: "Notas" }] },
    ],
  },
  {
    id: "database",
    name: "Conexión a base de datos",
    description: "Motor, host, credenciales y cadena de conexión.",
    icon: "Database",
    category: "access",
    layout: "form",
    summaryFields: ["engine", "host"],
    sections: [
      {
        title: "Conexión",
        fields: [
          { key: "engine", label: "Motor", kind: "select", options: ["PostgreSQL", "MySQL", "MariaDB", "SQL Server", "MongoDB", "Redis", "SQLite"] },
          { key: "host", label: "Host", kind: "text", copyable: true },
          { key: "port", label: "Puerto", kind: "number" },
          { key: "database", label: "Base de datos", kind: "text", copyable: true },
          { key: "username", label: "Usuario", kind: "username", copyable: true },
          { key: "password", label: "Contraseña", kind: "password", sensitive: true, copyable: true, generator: true },
          { key: "connectionString", label: "Cadena de conexión", kind: "secret", sensitive: true, copyable: true, fullWidth: true },
        ],
      },
      { title: "Notas", fields: [{ ...notesField, section: "Notas" }] },
    ],
  },
  {
    id: "custom",
    name: "Personalizado",
    description: "Entrada vacía con campos definidos por el usuario.",
    icon: "Shapes",
    category: "notes",
    layout: "form",
    summaryFields: ["notes"],
    sections: [{ title: "Notas", fields: [{ ...notesField, section: "Notas" }] }],
  },
];

export function getTemplate(templates: Template[], templateId: string): Template {
  return templates.find((template) => template.id === templateId) ?? templates[templates.length - 1];
}

export function getTemplateFields(template: Template): FieldDef[] {
  return template.sections.flatMap((section) =>
    section.fields.map((field) => ({ ...field, section: section.title })),
  );
}

export function getAllFields(entry: VaultEntry, template: Template): FieldDef[] {
  return [...getTemplateFields(template), ...entry.extraFields];
}

export function getFieldDef(entry: VaultEntry, template: Template, key: string): FieldDef | undefined {
  return getAllFields(entry, template).find((field) => field.key === key);
}
