import { describe, expect, it } from "vitest";
import { withConditionalAccessHint } from "./azureErrors";

describe("withConditionalAccessHint", () => {
  it("anexa la pista cuando Azure bloquea por Acceso Condicional", () => {
    const message = "ERROR: AADSTS53003: Access has been blocked by Conditional Access policies.";
    const result = withConditionalAccessHint(message, "PISTA");
    expect(result).toBe(`${message} PISTA`);
  });

  it("deja el mensaje igual cuando no es Acceso Condicional", () => {
    const message = "ERROR: Something else";
    expect(withConditionalAccessHint(message, "PISTA")).toBe(message);
  });
});