import { useEffect, useRef } from "react";
import { FolderPlus, Pencil, Copy, Trash2 } from "lucide-react";
import { useI18n } from "../lib/i18n";

interface GroupContextMenuProps {
  x: number;
  y: number;
  isRecycleBin: boolean;
  onNewSub: () => void;
  onRename: () => void;
  onClone: () => void;
  onDelete: () => void;
  onEmptyRecycleBin: () => void;
  onClose: () => void;
}

const MENU_WIDTH = 216;
const MENU_HEIGHT = 220;

export function GroupContextMenu({
  x,
  y,
  isRecycleBin,
  onNewSub,
  onRename,
  onClone,
  onDelete,
  onEmptyRecycleBin,
  onClose,
}: GroupContextMenuProps) {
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

  const left = Math.max(8, Math.min(x, window.innerWidth - MENU_WIDTH - 8));
  const top = Math.max(8, Math.min(y, window.innerHeight - MENU_HEIGHT - 8));

  return (
    <div ref={menuRef} className="entry-context-menu" role="menu" style={{ left, top }}>
      <button
        type="button"
        role="menuitem"
        className="entry-context-item"
        onClick={() => {
          onNewSub();
          onClose();
        }}
      >
        <FolderPlus size={15} aria-hidden="true" />
        {t("Nueva subcarpeta…")}
      </button>
      <button
        type="button"
        role="menuitem"
        className="entry-context-item"
        onClick={() => {
          onRename();
          onClose();
        }}
      >
        <Pencil size={15} aria-hidden="true" />
        {t("Renombrar…")}
      </button>
      <button
        type="button"
        role="menuitem"
        className="entry-context-item"
        onClick={() => {
          onClone();
          onClose();
        }}
      >
        <Copy size={15} aria-hidden="true" />
        {t("Clonar…")}
      </button>
      {isRecycleBin ? (
        <button
          type="button"
          role="menuitem"
          className="entry-context-item"
          onClick={() => {
            onEmptyRecycleBin();
            onClose();
          }}
        >
          <Trash2 size={15} aria-hidden="true" />
          {t("Vaciar papelera")}
        </button>
      ) : null}
      {!isRecycleBin ? (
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
          {t("Eliminar carpeta…")}
        </button>
      ) : null}
    </div>
  );
}