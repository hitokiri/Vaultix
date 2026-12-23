import { CheckCircle2, Info } from "lucide-react";

interface ToastProps {
  message: string;
  tone?: "success" | "info";
}

export function Toast({ message, tone = "success" }: ToastProps) {
  return (
    <div className={`toast toast-${tone}`} role="status" aria-live="polite">
      {tone === "success" ? <CheckCircle2 size={17} aria-hidden="true" /> : <Info size={17} aria-hidden="true" />}
      <span>{message}</span>
    </div>
  );
}
