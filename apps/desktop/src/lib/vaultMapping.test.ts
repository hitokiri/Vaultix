import { describe, expect, it } from "vitest";
import { BUILTIN_TEMPLATES, getTemplate } from "../data/templates";
import type { Template, VaultEntry } from "../types";
import type { RpcEntry, RpcField } from "./tauri";
import { entryToWrites, mapRpcEntry, mapRpcEntries } from "./vaultMapping";

function field(key: string, value: string, protectedField = false): RpcField {
  return { key, value, protected: protectedField };
}

function rpcEntry(overrides: Partial<RpcEntry> = {}): RpcEntry {
  return {
    id: "entry-1",
    title: "GitHub",
    tags: [],
    favorite: false,
    templateId: null,
    updatedAt: "2026-12-25T10:00:00+00:00",
    fields: [],
    ...overrides,
  };
}

describe("mapRpcEntry", () => {
  it("mapea los campos estándar de KeePass a claves del frontend", () => {
    const entry = mapRpcEntry(
      rpcEntry({
        fields: [
          field("UserName", "hiko@example.com"),
          field("Password", "hunter2", true),
          field("URL", "https://github.com"),
          field("Notes", "cuenta principal"),
        ],
      }),
    );

    expect(entry.title).toBe("GitHub");
    expect(entry.fields).toEqual({
      username: "hiko@example.com",
      password: "hunter2",
      url: "https://github.com",
      notes: "cuenta principal",
    });
    expect(entry.extraFields).toEqual([]);
  });

  it("manda los campos desconocidos a extraFields según si están protegidos", () => {
    const entry = mapRpcEntry(
      rpcEntry({
        fields: [field("custom.plain", "visible"), field("custom.secret", "oculto", true)],
      }),
    );

    expect(entry.fields).toEqual({
      "custom.plain": "visible",
      "custom.secret": "oculto",
    });
    expect(entry.extraFields).toEqual([
      {
        key: "custom.plain",
        label: "Custom.plain",
        kind: "text",
        sensitive: false,
        section: "Campos personalizados",
      },
      {
        key: "custom.secret",
        label: "Custom.secret",
        kind: "secret",
        sensitive: true,
        section: "Campos personalizados",
      },
    ]);
  });

  it("conserva el templateId cuando es una plantilla integrada e ignora los desconocidos", () => {
    expect(mapRpcEntry(rpcEntry({ templateId: "passkey" })).templateId).toBe("passkey");
    expect(mapRpcEntry(rpcEntry({ templateId: "plantilla-fantasma" })).templateId).toBe("login");
  });

  it("infiere la plantilla a partir de los campos presentes", () => {
    expect(mapRpcEntry(rpcEntry({ fields: [field("UserName", "ana"), field("Password", "x", true)] })).templateId).toBe(
      "login",
    );
    expect(
      mapRpcEntry(
        rpcEntry({
          fields: [
            field("KPEX_PASSKEY_RELYING_PARTY", "github.com"),
            field("KPEX_PASSKEY_CREDENTIAL_ID", "abc123", true),
          ],
        }),
      ).templateId,
    ).toBe("passkey");
    expect(mapRpcEntry(rpcEntry({ fields: [field("content", "secreto", true)] })).templateId).toBe("secure-note");
    expect(mapRpcEntry(rpcEntry({ fields: [field("cardNumber", "4111", true)] })).templateId).toBe("credit-card");
    expect(mapRpcEntry(rpcEntry({ fields: [field("ssid", "MiRed"), field("password", "x", true)] })).templateId).toBe(
      "wifi",
    );
    expect(mapRpcEntry(rpcEntry({ fields: [field("bssid", "00:11:22")] })).templateId).toBe("wifi");
    expect(
      mapRpcEntry(rpcEntry({ fields: [field("host", "ana.dev"), field("privateKey", "KEY", true)] })).templateId,
    ).toBe("ssh-key");
    expect(mapRpcEntry(rpcEntry({ fields: [field("codes", "abc-123", true)] })).templateId).toBe("recovery-codes");
    expect(
      mapRpcEntry(rpcEntry({ fields: [field("engine", "PostgreSQL"), field("host", "db.local")] })).templateId,
    ).toBe("database");
    expect(mapRpcEntry(rpcEntry({ fields: [field("licenseKey", "XX-99", true)] })).templateId).toBe(
      "software-license",
    );
  });

  it("re-infiere la plantilla cuando un registro existente trae campos característicos ajenos", () => {
    const entry = mapRpcEntry(
      rpcEntry({
        templateId: "login",
        fields: [field("UserName", "ana"), field("SSID", "MiRed"), field("BSSID", "00:11:22")],
      }),
    );

    expect(entry.templateId).toBe("wifi");
    expect(entry.fields.ssid).toBe("MiRed");
    expect(entry.fields.bssid).toBe("00:11:22");
    expect(entry.extraFields.map((field) => field.key)).toEqual(["username"]);
  });

  it("clasifica como personalizados los campos que la plantilla no conoce", () => {
    const entry = mapRpcEntry(
      rpcEntry({
        templateId: "login",
        fields: [field("UserName", "ana"), field("saldo", "1234", true)],
      }),
    );

    expect(entry.fields).toEqual({ username: "ana", saldo: "1234" });
    expect(entry.extraFields).toEqual([
      { key: "saldo", label: "Saldo", kind: "secret", sensitive: true, section: "Campos personalizados" },
    ]);
  });

  it("respeta los templateId de plantillas personalizadas recibidas", () => {
    const custom: Template = {
      ...getTemplate(BUILTIN_TEMPLATES, "custom"),
      id: "inversion",
      name: "Cuenta de inversión",
      sections: [{ title: "Datos", fields: [{ key: "saldo", label: "Saldo", kind: "text" }] }],
    };
    const entry = mapRpcEntry(
      rpcEntry({ templateId: "inversion", fields: [field("saldo", "9")] }),
      [...BUILTIN_TEMPLATES, custom],
    );

    expect(entry.templateId).toBe("inversion");
    expect(entry.extraFields).toEqual([]);
  });

  it("transporta favoritos, etiquetas, fecha de actualización y vencimiento", () => {
    const entries = mapRpcEntries([
      rpcEntry({
        id: "a",
        tags: ["dev", "trabajo"],
        favorite: true,
        updatedAt: "2026-12-24T08:00:00+00:00",
        fields: [field("expiresAt", "2027-01-31")],
      }),
      rpcEntry({ id: "b", updatedAt: null }),
    ]);

    expect(entries).toHaveLength(2);
    expect(entries[0].favorite).toBe(true);
    expect(entries[0].tags).toEqual(["dev", "trabajo"]);
    expect(entries[0].updatedAt).toBe("2026-12-24T08:00:00+00:00");
    expect(entries[0].expiresAt).toBe("2027-01-31");
    expect(entries[1].updatedAt).toBe("");
    expect(entries[1].expiresAt).toBeUndefined();
  });
});

function vaultEntry(overrides: Partial<VaultEntry> = {}): VaultEntry {
  return {
    id: "entry-1",
    templateId: "login",
    title: "GitHub",
    tags: [],
    favorite: false,
    fields: {},
    extraFields: [],
    updatedAt: "2026-12-25T10:00:00+00:00",
    ...overrides,
  };
}

describe("entryToWrites", () => {
  it("mapea las claves estándar a claves KDBX y protege las sensibles", () => {
    const writes = entryToWrites(
      vaultEntry({
        fields: {
          username: "hiko@example.com",
          password: "hunter2",
          url: "https://github.com",
          totp: "JBSWY3DPEE======",
        },
        tags: ["dev"],
        favorite: true,
      }),
      getTemplate(BUILTIN_TEMPLATES, "login"),
    );

    expect(writes).toEqual({
      title: "GitHub",
      templateId: "login",
      favorite: true,
      tags: ["dev"],
      group: null,
      fields: [
        { key: "UserName", value: "hiko@example.com", protected: false },
        { key: "Password", value: "hunter2", protected: true },
        { key: "URL", value: "https://github.com", protected: false },
        { key: "TOTP Seed", value: "JBSWY3DPEE======", protected: true },
        {
          key: "otp",
          value: "otpauth://totp/GitHub:hiko%40example.com?secret=JBSWY3DPEE%3D%3D%3D%3D%3D%3D",
          protected: true,
        },
      ],
    });
  });

  it("mapea la carpeta de la entrada al grupo KDBX", () => {
    const writes = entryToWrites(
      vaultEntry({ groupId: "g1" }),
      getTemplate(BUILTIN_TEMPLATES, "login"),
    );
    expect(writes.group).toBe("g1");
  });

  it("conserva una URI otpauth existente como valor del campo otp", () => {
    const uri = "otpauth://totp/GitHub:hiko@example.com?secret=JBSWY3DPEHPK3PXP";
    const writes = entryToWrites(vaultEntry({ fields: { totp: uri } }), getTemplate(BUILTIN_TEMPLATES, "login"));

    expect(writes.fields).toContainEqual({ key: "otp", value: uri, protected: true });
  });

  it("al leer prioriza TOTP Seed sobre otp cuando ambos existen", () => {
    const entry = mapRpcEntry(
      rpcEntry({
        fields: [field("TOTP Seed", "JBSWY3DPEHPK3PXP", true), field("otp", "otpauth://totp/legacy?secret=LEGACY", true)],
      }),
    );

    expect(entry.fields.totp).toBe("JBSWY3DPEHPK3PXP");
  });

  it("al leer una entrada de KeePassXC con solo otp la expone como totp", () => {
    const entry = mapRpcEntry(
      rpcEntry({ fields: [field("otp", "otpauth://totp/GitHub:hiko@example.com?secret=JBSWY3DPEHPK3PXP", true)] }),
    );

    expect(entry.fields.totp).toBe("otpauth://totp/GitHub:hiko@example.com?secret=JBSWY3DPEHPK3PXP");
  });

  it("escribe username como KPEX_PASSKEY_USERNAME en plantillas passkey", () => {
    const writes = entryToWrites(
      vaultEntry({
        templateId: "passkey",
        fields: { username: "hiko", credentialId: "abc", privateKey: "-----BEGIN KEY-----" },
      }),
      getTemplate(BUILTIN_TEMPLATES, "passkey"),
    );

    expect(writes.fields).toEqual([
      { key: "KPEX_PASSKEY_USERNAME", value: "hiko", protected: false },
      { key: "KPEX_PASSKEY_CREDENTIAL_ID", value: "abc", protected: true },
      { key: "KPEX_PASSKEY_PRIVATE_KEY_PEM", value: "-----BEGIN KEY-----", protected: true },
    ]);
  });

  it("conserva claves desconocidas tal cual y protege según la definición del campo", () => {
    const writes = entryToWrites(
      vaultEntry({
        fields: { "custom.plain": "v", recoveryPin: "1234" },
        extraFields: [
          { key: "recoveryPin", label: "PIN de recuperación", kind: "secret", sensitive: true },
        ],
      }),
      getTemplate(BUILTIN_TEMPLATES, "login"),
    );

    expect(writes.fields).toEqual([
      { key: "custom.plain", value: "v", protected: false },
      { key: "recoveryPin", value: "1234", protected: true },
    ]);
  });

  it("las entradas sobreviven un ida y vuelta por el backend", () => {
    const entry = vaultEntry({
      fields: { username: "ana", password: "x", url: "https://ana.dev" },
    });
    const writes = entryToWrites(entry, getTemplate(BUILTIN_TEMPLATES, "login"));
    const back = mapRpcEntry({
      id: entry.id,
      title: writes.title,
      tags: writes.tags,
      favorite: writes.favorite,
      templateId: writes.templateId,
      updatedAt: entry.updatedAt,
      fields: writes.fields,
    });

    expect(back.fields).toEqual(entry.fields);
    expect(back.templateId).toBe("login");
    expect(back.favorite).toBe(entry.favorite);
    expect(back.tags).toEqual(entry.tags);
  });
});