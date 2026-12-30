import {
  BadgeCheck,
  BookUser,
  Braces,
  Car,
  Cloud,
  CreditCard,
  Database,
  Fingerprint,
  IdCard,
  KeyRound,
  KeySquare,
  Landmark,
  LifeBuoy,
  NotebookPen,
  ShieldCheck,
  Shapes,
  Terminal,
  WalletCards,
  Wifi,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  BadgeCheck,
  BookUser,
  Braces,
  Car,
  Cloud,
  CreditCard,
  Database,
  Fingerprint,
  IdCard,
  KeyRound,
  KeySquare,
  Landmark,
  LifeBuoy,
  NotebookPen,
  ShieldCheck,
  Shapes,
  Terminal,
  WalletCards,
  Wifi,
};

export function Icon({ name, size = 18, strokeWidth = 1.8, className }: { name: string; size?: number; strokeWidth?: number; className?: string }) {
  const Component = ICONS[name] ?? KeyRound;
  return <Component size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
}
