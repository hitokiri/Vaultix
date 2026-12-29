import { useEffect } from "react";
import { Trash2 } from "lucide-react";
import { useI18n } from "../lib/i18n";

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ title, message, confirmLabel, cancelLabel, onConfirm, onCancel }: ConfirmDialogProps) {
  const { t } = useI18n();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onCancel]);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div
        className="modal confirm-modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-message"
      >
        <div className="modal-header">
          <div className="modal-title-row">
            <span className="confirm-icon">
              <Trash2 size={18} aria-hidden="true" />
            </span>
            <div>
              <span className="eyebrow">{t("Confirmación")}</span>
              <h2 id="confirm-dialog-title">{title}</h2>
            </div>
          </div>
        </div>
        <div className="modal-body">
          <p className="confirm-message" id="confirm-dialog-message">
            {message}
          </p>
        </div>
        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={onCancel} autoFocus>
            {cancelLabel}
          </button>
          <button type="button" className="danger-button danger-solid" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}