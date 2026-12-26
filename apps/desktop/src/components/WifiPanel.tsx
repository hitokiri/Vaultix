import { Download, Loader2, Wifi } from "lucide-react";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import type { VaultEntry } from "../types";
import { useI18n } from "../lib/i18n";
import { buildWifiQrPayload } from "../lib/wifiQr";

interface WifiPanelProps {
  entry: VaultEntry;
  onConnectWifi?: (entry: VaultEntry) => Promise<string | null>;
}

export function WifiPanel({ entry, onConnectWifi }: WifiPanelProps) {
  const { t } = useI18n();
  const payload = buildWifiQrPayload(entry.fields);
  const [svg, setSvg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!payload) {
      setSvg(null);
      return;
    }
    QRCode.toString(payload, { type: "svg", margin: 1, width: 180, errorCorrectionLevel: "M" })
      .then((result) => {
        if (!cancelled) setSvg(result);
      })
      .catch(() => {
        if (!cancelled) setSvg(null);
      });
    return () => {
      cancelled = true;
    };
  }, [payload]);

  async function handleConnect() {
    if (!onConnectWifi || busy) return;
    setBusy(true);
    setError(null);
    const message = await onConnectWifi(entry);
    setBusy(false);
    if (message) setError(message);
  }

  function handleDownload() {
    if (!svg) return;
    const blob = new Blob([svg], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${entry.title || "wifi"}-qr.svg`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="detail-section wifi-section">
      <h2 className="section-title">{t("Compartir y conectar")}</h2>
      {payload ? (
        <div className="wifi-panel">
          <div
            className="wifi-qr"
            role="img"
            aria-label={t("Código QR para configurar la red {ssid}", { ssid: entry.fields.ssid })}
            dangerouslySetInnerHTML={{ __html: svg ?? "" }}
          />
          <div className="wifi-panel-info">
            <p className="wifi-panel-copy">
              {t("Escaneá este QR desde el teléfono para agregar la red automáticamente.")}
            </p>
            <div className="wifi-panel-actions">
              {onConnectWifi ? (
                <button type="button" className="primary-button small" onClick={() => void handleConnect()} disabled={busy}>
                  {busy ? <Loader2 size={15} className="spin" aria-hidden="true" /> : <Wifi size={15} aria-hidden="true" />}
                  {t("Conectar este equipo")}
                </button>
              ) : null}
              <button type="button" className="ghost-button small" onClick={handleDownload} disabled={!svg}>
                <Download size={15} aria-hidden="true" />
                {t("Descargar QR")}
              </button>
            </div>
            {error ? (
              <p className="form-error" role="alert">
                {error}
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="empty-hint">{t("Agregá el SSID de la red para generar el QR de configuración.")}</p>
      )}
    </section>
  );
}