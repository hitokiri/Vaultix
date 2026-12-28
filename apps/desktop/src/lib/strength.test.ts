import { describe, expect, it } from "vitest";
import { STRENGTH_CLASS, passwordStrength } from "./strength";

describe("passwordStrength", () => {
  it("clasifica contraseñas débiles", () => {
    expect(passwordStrength("")).toBe("weak");
    expect(passwordStrength("corta")).toBe("weak");
    expect(passwordStrength("solo minusculas")).toBe("weak");
  });

  it("clasifica contraseñas intermedias", () => {
    expect(passwordStrength("Contraseña1")).toBe("fair");
  });

  it("clasifica contraseñas fuertes y excelentes", () => {
    expect(passwordStrength("Tr0b!vair#2024x")).toBe("strong");
    expect(passwordStrength("Tr0b!vair#2024xYz98qLm")).toBe("excellent");
  });

  it("expone una clase CSS por nivel", () => {
    expect(STRENGTH_CLASS.weak).toBe("strength-weak");
    expect(STRENGTH_CLASS.fair).toBe("strength-fair");
    expect(STRENGTH_CLASS.strong).toBe("strength-strong");
    expect(STRENGTH_CLASS.excellent).toBe("strength-excellent");
  });
});