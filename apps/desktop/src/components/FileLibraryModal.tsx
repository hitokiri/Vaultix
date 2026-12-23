import { useEffect, useMemo, useState } from "react";
import { Check, Database, FilePlus2, Search, Upload, X } from "lucide-react";
import type { VaultFile } from "../data/files";

interface FileLibraryModalProps {
  files: VaultFile[];
  activeFileId: string;
  onSelect: (file: VaultFile) => void;
  onBrowse: () => void;
  onCreate: () => void;
  onClose: () => void;
}

export function FileLibraryModal({
  files,
  activeFileId,
  onSelect,
  onBrowse,
  onCreate,
  onClose,
}: FileLibraryModalProps) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const filteredFiles = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return files;
    return files.filter((file) =>
      `${file.name} ${file.path}`.toLowerCase().includes(normalized),
    );
  }, [files, query]);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal file-modal" role="dialog" aria-modal="true" aria-labelledby="file-library-title">
        <div className="modal-header">
          <div>
            <span className="eyebrow">Biblioteca de archivos</span>
            <h2 id="file-library-title">Bases KDBX</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>

        <div className="file-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar por nombre o ubicación…"
            aria-label="Buscar archivos"
            autoFocus
          />
        </div>

        <div className="file-list">
          {filteredFiles.length ? (
            filteredFiles.map((file) => (
              <button
                key={file.id}
                type="button"
                className={`file-row ${file.id === activeFileId ? "selected" : ""}`}
                onClick={() => onSelect(file)}
              >
                <span className="file-row-icon">
                  <Database size={18} aria-hidden="true" />
                </span>
                <span className="file-row-text">
                  <strong>{file.name}</strong>
                  <span>{file.path}</span>
                </span>
                <span className="file-row-meta">
                  <span>{file.size}</span>
                  <span>{file.modifiedAt}</span>
                </span>
                {file.id === activeFileId ? <Check size={16} className="file-row-check" aria-hidden="true" /> : null}
              </button>
            ))
          ) : (
            <p className="file-empty">No hay archivos que coincidan con “{query}”.</p>
          )}
        </div>

        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={onBrowse}>
            <Upload size={15} aria-hidden="true" />
            Elegir archivo del equipo
          </button>
          <button type="button" className="primary-button" onClick={onCreate}>
            <FilePlus2 size={15} aria-hidden="true" />
            Crear archivo
          </button>
        </div>
      </div>
    </div>
  );
}
