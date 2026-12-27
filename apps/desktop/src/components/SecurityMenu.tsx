import { useEffect, useRef, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { useI18n } from "../lib/i18n";
import { IDLE_LOCK_OPTIONS } from "../lib/idleLock";

interface SecurityMenuProps {
  minutes: number;
  onChange: (minutes: number) => void;
}

export function SecurityMenu({ minutes, onChange }: SecurityMenuProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="security-menu" ref={containerRef}>
      <button
        type="button"
        className="icon-button"
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={t("Seguridad")}
        title={t("Seguridad")}
      >
        <ShieldCheck size={16} aria-hidden="true" />
      </button>
      {open ? (
        <div className="security-popover" aria-label={t("Seguridad")}>
          <strong>{t("Seguridad")}</strong>
          <label className="security-setting">
            <span>{t("Bloqueo por inactividad")}</span>
            <select
              className="text-input"
              value={minutes}
              onChange={(event) => onChange(Number(event.target.value))}
            >
              {IDLE_LOCK_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option === 0 ? t("Desactivado") : t("{minutes} minutos", { minutes: option })}
                </option>
              ))}
            </select>
          </label>
          <p className="security-hint">
            {t("El vault se bloquea automáticamente tras el tiempo de inactividad elegido.")}
          </p>
        </div>
      ) : null}
    </div>
  );
}