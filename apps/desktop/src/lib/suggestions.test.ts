import { describe, expect, it } from "vitest";
import { buildSuggestions } from "./suggestions";
import { BUILTIN_TEMPLATES } from "../data/templates";
import type { VaultEntry } from "../types";

function loginEntry(
  id: string,
  fields: Record<string, string>,
  extraFields: VaultEntry["extraFields"] = [],
): VaultEntry {
  return {
    id,
    templateId: "login",
    title: id,
    tags: [],
    favorite: false,
    fields,
    extraFields,
    updatedAt: "2026-12-26T10:00:00.000Z",
  };
}

describe("buildSuggestions", () => {
  it("reúne y ordena los usernames de todas las entradas, sin duplicados", () => {
    const suggestions = buildSuggestions(
      [
        loginEntry("a", { username: "hiko@example.com", password: "secreto" }),
        loginEntry("b", { username: "otro@ejemplo.com", password: "x" }),
        loginEntry("c", { username: "hiko@example.com" }),
      ],
      BUILTIN_TEMPLATES,
    );

    expect(suggestions.username).toEqual(["hiko@example.com", "otro@ejemplo.com"]);
  });

  it("excluye campos sensibles y valores vacíos", () => {
    const suggestions = buildSuggestions(
      [loginEntry("a", { username: "", password: "secreto", url: "https://a.com", totp: "SEED" })],
      BUILTIN_TEMPLATES,
    );

    expect(suggestions.username).toBeUndefined();
    expect(suggestions.password).toBeUndefined();
    expect(suggestions.totp).toBeUndefined();
    expect(suggestions.url).toBeUndefined();
  });

  it("incluye campos personalizados no sensibles y omite los sensibles", () => {
    const custom = { key: "telefono-de-respaldo", label: "Teléfono de respaldo", kind: "text" as const };
    const customSecret = { key: "pin-de-respaldo", label: "PIN de respaldo", kind: "pin" as const, sensitive: true };
    const suggestions = buildSuggestions(
      [
        loginEntry(
          "a",
          { "telefono-de-respaldo": "555-0100", "pin-de-respaldo": "1234" },
          [custom, customSecret],
        ),
        loginEntry("b", { "telefono-de-respaldo": "555-0200" }, [custom]),
      ],
      BUILTIN_TEMPLATES,
    );

    expect(suggestions["telefono-de-respaldo"]).toEqual(["555-0100", "555-0200"]);
    expect(suggestions["pin-de-respaldo"]).toBeUndefined();
  });

  it("ignora claves que no existen en la plantilla ni en los campos personalizados", () => {
    const suggestions = buildSuggestions([loginEntry("a", { fantasma: "valor" })], BUILTIN_TEMPLATES);

    expect(suggestions.fantasma).toBeUndefined();
  });
});