import { useEffect, useRef } from "react";
import { Copy, KeyRound, Pencil, Star, Trash2 } from "lucide-react";
import type { Template, VaultEntry } from "../types";
import { getAllFields, getTemplate } from "../data/templates";
import { useI18n } from "../lib/i18n";

interface EntryContextMenuProps {
  x: number;
  y: number;
  entry: VaultEntry;
  templates: Template[];
  onCopy: (label: string, value: string) => void;
  onToggleFavorite: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
}

const MENU_WIDTH = 216;
const MENU_HEIGHT = 240;

export function EntryContextMenu({
  x,
  y,
  entry,
  templates,
  onCopy,
  onToggleFavorite,
  onEdit,
  onDelete,
  onClose,
}: EntryContextMenuProps) {
  const { t } = useI18n();
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) onClose();
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  const template = getTemplate(templates, entry.templateId);
  const fields = getAllFields(entry, template);
  const usernameField = fields.find((field) => field.kind === "username");
  const passwordField =
    fields.find((field) => field.kind === "password") ??
    fields.find((field) => field.kind === "secret");
  const usernameValue = usernameField ? entry.fields[usernameField.key] ?? "" : "";
  const passwordValue = passwordField ? entry.fields[passwordField.key] ?? "" : "";

  const left = Math.max(8, Math.min(x, window.innerWidth - MENU_WIDTH - 8));
  const top = Math.max(8, Math.min(y, window.innerHeight - MENU_HEIGHT - 8));

  return (
    <div ref={menuRef} className="entry-context-menu" role="menu" style={{ left, top }}>
      {usernameField && usernameValue ? (
        <button
          type="button"
          role="menuitem"
          className="entry-context-item"
          onClick={() => {
            onCopy(usernameField.label, usernameValue);
            onClose();
          }}
        >
          <Copy size={15} aria-hidden="true" />
          {t("Copiar el usuario")}
        </button>
      ) : null}
      {passwordField && passwordValue ? (
        <button
          type="button"
          role="menuitem"
          className="entry-context-item"
          onClick={() => {
            onCopy(passwordField.label, passwordValue);
            onClose();
          }}
        >
          <KeyRound size={15} aria-hidden="true" />
          {t("Copiar la contraseña")}
        </button>
      ) : null}
      <button
        type="button"
        role="menuitem"
        className="entry-context-item"
        onClick={() => {
          onToggleFavorite();
          onClose();
        }}
      >
        <Star size={15} fill={entry.favorite ? "currentColor" : "none"} aria-hidden="true" />
        {entry.favorite ? t("Quitar de favoritos") : t("Agregar a favoritos")}
      </button>
      <button
        type="button"
        role="menuitem"
        className="entry-context-item"
        onClick={() => {
          onEdit();
          onClose();
        }}
      >
        <Pencil size={15} aria-hidden="true" />
        {t("Editar")}
      </button>
      <button
        type="button"
        role="menuitem"
        className="entry-context-item danger"
        onClick={() => {
          onDelete();
          onClose();
        }}
      >
        <Trash2 size={15} aria-hidden="true" />
        {t("Eliminar")}
      </button>
    </div>
  );
}