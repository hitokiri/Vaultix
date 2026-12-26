/** Constructores del payload `WIFI:` para QR de configuración de redes. */

const SECURITY_TO_QR: Record<string, string> = {
  WPA3: "WPA3",
  WPA2: "WPA2",
  WPA: "WPA",
  Abierta: "nopass",
};

/** Escapa los caracteres reservados del formato WIFI: (\ ; , : "). */
export function escapeWifiValue(value: string): string {
  return value.replace(/([\\;,:"])/g, "\\$1");
}

export function wifiSecurityToQr(security: string | undefined): string {
  return SECURITY_TO_QR[security ?? ""] ?? "WPA2";
}

/**
 * Devuelve el payload `WIFI:T:...;S:...;P:...;H:...;;` listo para el QR,
 * o `null` si no hay SSID (sin red no hay QR).
 */
export function buildWifiQrPayload(fields: Record<string, string>): string | null {
  const ssid = fields.ssid?.trim();
  if (!ssid) return null;

  const type = wifiSecurityToQr(fields.security);
  let payload = `WIFI:T:${type};S:${escapeWifiValue(ssid)};`;
  if (type !== "nopass" && fields.password) {
    payload += `P:${escapeWifiValue(fields.password)};`;
  }
  if (fields.hidden === "true") {
    payload += "H:true;";
  }
  return `${payload};`;
}