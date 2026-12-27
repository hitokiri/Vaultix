import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_GENERATOR_OPTIONS,
  GENERATOR_LENGTH_MAX,
  GENERATOR_LENGTH_MIN,
  GENERATOR_OPTIONS_KEY,
  generatePassword,
  readGeneratorOptions,
  writeGeneratorOptions,
  type GeneratorOptions,
} from "./passwordGenerator";

afterEach(() => {
  window.localStorage.clear();
});

describe("readGeneratorOptions / writeGeneratorOptions", () => {
  it("devuelve los valores por defecto cuando no hay nada guardado", () => {
    expect(readGeneratorOptions()).toEqual(DEFAULT_GENERATOR_OPTIONS);
  });

  it("hace round-trip de las opciones guardadas", () => {
    const options: GeneratorOptions = {
      length: 40,
      upper: false,
      lower: true,
      digits: true,
      symbols: false,
      avoidAmbiguous: false,
    };
    writeGeneratorOptions(options);
    expect(readGeneratorOptions()).toEqual(options);
  });

  it("cae a los defaults con datos inválidos", () => {
    window.localStorage.setItem(GENERATOR_OPTIONS_KEY, "no-es-json");
    expect(readGeneratorOptions()).toEqual(DEFAULT_GENERATOR_OPTIONS);
    window.localStorage.setItem(GENERATOR_OPTIONS_KEY, "[1,2,3]");
    expect(readGeneratorOptions()).toEqual(DEFAULT_GENERATOR_OPTIONS);
    window.localStorage.setItem(GENERATOR_OPTIONS_KEY, '"texto"');
    expect(readGeneratorOptions()).toEqual(DEFAULT_GENERATOR_OPTIONS);
  });

  it("mezcla opciones parciales y acota la longitud", () => {
    window.localStorage.setItem(GENERATOR_OPTIONS_KEY, JSON.stringify({ length: 999, symbols: false }));
    const options = readGeneratorOptions();
    expect(options.length).toBe(GENERATOR_LENGTH_MAX);
    expect(options.symbols).toBe(false);
    expect(options.upper).toBe(DEFAULT_GENERATOR_OPTIONS.upper);
  });
});

describe("generatePassword", () => {
  it("respeta la longitud pedida y la acota a los extremos", () => {
    for (const length of [GENERATOR_LENGTH_MIN, 16, 32, GENERATOR_LENGTH_MAX]) {
      expect(generatePassword({ ...DEFAULT_GENERATOR_OPTIONS, length })).toHaveLength(length);
    }
    expect(generatePassword({ ...DEFAULT_GENERATOR_OPTIONS, length: 2 })).toHaveLength(GENERATOR_LENGTH_MIN);
    expect(generatePassword({ ...DEFAULT_GENERATOR_OPTIONS, length: 500 })).toHaveLength(GENERATOR_LENGTH_MAX);
  });

  it("usa solo dígitos cuando las demás clases están desactivadas", () => {
    const options = { ...DEFAULT_GENERATOR_OPTIONS, upper: false, lower: false, digits: true, symbols: false };
    for (let i = 0; i < 20; i += 1) {
      expect(generatePassword(options)).toMatch(/^[0-9]+$/);
    }
  });

  it("evita los caracteres ambiguos cuando la opción está activa", () => {
    const ambiguous = "0O1lI|'\"`";
    for (let i = 0; i < 50; i += 1) {
      const password = generatePassword(DEFAULT_GENERATOR_OPTIONS);
      for (const char of ambiguous) {
        expect(password).not.toContain(char);
      }
    }
  });

  it("incluye al menos un carácter de cada clase activada", () => {
    const options = { ...DEFAULT_GENERATOR_OPTIONS, length: GENERATOR_LENGTH_MIN, avoidAmbiguous: false };
    for (let i = 0; i < 100; i += 1) {
      const password = generatePassword(options);
      expect(password).toMatch(/[A-Z]/);
      expect(password).toMatch(/[a-z]/);
      expect(password).toMatch(/[0-9]/);
      expect(password).toMatch(/[!@#$%^&*()_+\-=]/);
    }
  });

  it("cae a minúsculas cuando no queda ninguna clase activada", () => {
    const options = { ...DEFAULT_GENERATOR_OPTIONS, upper: false, lower: false, digits: false, symbols: false };
    for (let i = 0; i < 20; i += 1) {
      expect(generatePassword(options)).toMatch(/^[a-z]+$/);
    }
  });
});