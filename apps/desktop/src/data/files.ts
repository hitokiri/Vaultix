export interface VaultFile {
  id: string;
  name: string;
  path: string;
  size: string;
  modifiedAt: string;
}

export const INITIAL_FILES: VaultFile[] = [
  {
    id: "file-personal",
    name: "personal.kdbx",
    path: "~/Vaults/personal.kdbx",
    size: "24 KB",
    modifiedAt: "Hace 2 min",
  },
  {
    id: "file-trabajo",
    name: "trabajo.kdbx",
    path: "~/Vaults/trabajo.kdbx",
    size: "18 KB",
    modifiedAt: "Ayer",
  },
  {
    id: "file-ksk",
    name: "ksk.kdbx",
    path: "/home/hiko/Documents/personal/share_sync/ksk.kdbx",
    size: "12 KB",
    modifiedAt: "Hace 3 días",
  },
];

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ensureKdbxExtension(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "vaultix.kdbx";
  return /\.kdbx$/i.test(trimmed) ? trimmed : `${trimmed}.kdbx`;
}

export function fileDisplayName(name: string): string {
  return name.replace(/\.kdbx$/i, "");
}
