import { useEffect, useRef, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { useI18n } from "../lib/i18n";
import {
  GENERATOR_LENGTH_MAX,
  GENERATOR_LENGTH_MIN,
  type GeneratorOptions,
} from "../lib/passwordGenerator";

interface GeneratorSettingsProps {
  options: GeneratorOptions;
  onChange: (patch: Partial<GeneratorOptions>) => void;
}

export function GeneratorSettings({ options, onChange }: GeneratorSettingsProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLSpanElement>(null);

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
    <span className="generator-settings" ref={containerRef}>
      <button
        type="button"
        className="icon-button"
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={t("Ajustes del generador")}
        title={t("Ajustes del generador")}
      >
        <SlidersHorizontal size={15} />
      </button>
      {open ? (
        <div className="generator-popover" aria-label={t("Ajustes del generador")}>
          <strong>{t("Generador de contraseñas")}</strong>
          <label className="generator-length">
            <span>{t("Longitud: {length}", { length: options.length })}</span>
            <input
              type="range"
              min={GENERATOR_LENGTH_MIN}
              max={GENERATOR_LENGTH_MAX}
              value={options.length}
              onChange={(event) => onChange({ length: Number(event.target.value) })}
            />
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={options.upper}
              onChange={(event) => onChange({ upper: event.target.checked })}
            />
            <span>{t("Mayúsculas")}</span>
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={options.lower}
              onChange={(event) => onChange({ lower: event.target.checked })}
            />
            <span>{t("Minúsculas")}</span>
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={options.digits}
              onChange={(event) => onChange({ digits: event.target.checked })}
            />
            <span>{t("Números")}</span>
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={options.symbols}
              onChange={(event) => onChange({ symbols: event.target.checked })}
            />
            <span>{t("Símbolos")}</span>
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={options.avoidAmbiguous}
              onChange={(event) => onChange({ avoidAmbiguous: event.target.checked })}
            />
            <span>{t("Evitar caracteres ambiguos")}</span>
          </label>
        </div>
      ) : null}
    </span>
  );
}