import { describe, expect, it } from "vitest";
import { expiringWithin, getExpiryInfo } from "./format";

const NOW = new Date(Date.UTC(2026, 11, 29, 12, 0, 0));

function iso(daysFromNow: number): string {
  const date = new Date(NOW.getTime() + daysFromNow * 86_400_000);
  return date.toISOString().slice(0, 10);
}

describe("expiringWithin", () => {
  it("desactiva el aviso cuando los días son cero o negativos", () => {
    expect(expiringWithin(iso(1), 0, NOW)).toBe(false);
    expect(expiringWithin(iso(1), -3, NOW)).toBe(false);
  });

  it("incluye entradas que vencen dentro del plazo", () => {
    expect(expiringWithin(iso(0), 3, NOW)).toBe(true);
    expect(expiringWithin(iso(3), 3, NOW)).toBe(true);
  });

  it("excluye entradas fuera del plazo o ya vencidas", () => {
    expect(expiringWithin(iso(4), 3, NOW)).toBe(false);
    expect(expiringWithin(iso(-1), 3, NOW)).toBe(false);
  });

  it("ignora entradas sin fecha o con fecha inválida", () => {
    expect(expiringWithin(undefined, 3, NOW)).toBe(false);
    expect(expiringWithin("no-es-fecha", 3, NOW)).toBe(false);
  });

  it("getExpiryInfo sigue marcando warn a 30 días", () => {
    expect(getExpiryInfo(iso(10), NOW).tone).toBe("warn");
    expect(getExpiryInfo(iso(40), NOW).tone).toBe("ok");
  });
});