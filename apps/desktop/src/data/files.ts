export interface VaultFile {
  id: string;
  name: string;
  path: string;
  size: string;
  modifiedAt: string;
}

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


