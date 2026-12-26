import { describe, expect, it } from "vitest";
import { buildWifiQrPayload, escapeWifiValue, wifiSecurityToQr } from "./wifiQr";

describe("buildWifiQrPayload", () => {
  it("construye el payload estándar con contraseña", () => {
    expect(
      buildWifiQrPayload({ ssid: "MiRed", security: "WPA2", password: "secreto123" }),
    ).toBe("WIFI:T:WPA2;S:MiRed;P:secreto123;;");
  });

  it("omite la contraseña en redes abiertas", () => {
    expect(buildWifiQrPayload({ ssid: "CaféLibre", security: "Abierta" })).toBe(
      "WIFI:T:nopass;S:CaféLibre;;",
    );
  });

  it("marca la red oculta", () => {
    expect(buildWifiQrPayload({ ssid: "Oculto", security: "WPA3", password: "x", hidden: "true" })).toBe(
      "WIFI:T:WPA3;S:Oculto;P:x;H:true;;",
    );
  });

  it("escapa los caracteres reservados del formato", () => {
    expect(escapeWifiValue('a\\b;c,d:e"f')).toBe("a\\\\b\\;c\\,d\\:e\\\"f");
    expect(buildWifiQrPayload({ ssid: "Mi;Red:1", security: "WPA", password: "p;w" })).toBe(
      "WIFI:T:WPA;S:Mi\\;Red\\:1;P:p\\;w;;",
    );
  });

  it("devuelve null sin SSID y usa WPA2 por defecto", () => {
    expect(buildWifiQrPayload({ password: "x" })).toBeNull();
    expect(buildWifiQrPayload({ ssid: "Red" })).toBe("WIFI:T:WPA2;S:Red;;");
    expect(wifiSecurityToQr(undefined)).toBe("WPA2");
    expect(wifiSecurityToQr("Desconocida")).toBe("WPA2");
  });
});