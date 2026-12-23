import { useEffect, useMemo, useRef, useState } from "react";
import { Cloud, Lock, RefreshCw, Search, X } from "lucide-react";
import type { CategoryId, Template, VaultData, VaultEntry } from "./types";
import { CATEGORIES, getAllFields, getTemplate } from "./data/templates";
import { MOCK_VAULT, createEntry } from "./data/mockVault";
import { Sidebar } from "./components/Sidebar";
import { EntryList } from "./components/EntryList";
import { EntryDetail } from "./components/EntryDetail";
import { NewEntryModal } from "./components/NewEntryModal";
import { TemplateModal } from "./components/TemplateModal";
import { LockScreen } from "./components/LockScreen";
import { Toast } from "./components/Toast";

type CategoryFilter = CategoryId | "all" | "favorites";
type ToastState = { id: number; message: string; tone: "success" | "info" };

const SECRET_SEARCH_KINDS = new Set(["password", "secret", "cvv", "pin", "privateKey", "totp"]);

export default function App() {
  const [vault, setVault] = useState<VaultData>(MOCK_VAULT);
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>("all");
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(MOCK_VAULT.entries[0]?.id ?? null);
  const [locked, setLocked] = useState(false);
  const [showNewEntry, setShowNewEntry] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState("Sincronizado · LAN");
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!copiedKey) return;
    const timer = window.setTimeout(() => setCopiedKey(null), 1500);
    return () => window.clearTimeout(timer);
  }, [copiedKey]);

  useEffect(() => {
    if (locked) return;
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "Escape" && document.activeElement === searchRef.current) {
        setSearch("");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [locked]);

  const filteredEntries = useMemo(() => {
    let result = vault.entries;

    if (selectedCategory === "favorites") {
      result = result.filter((entry) => entry.favorite);
    } else if (selectedCategory !== "all") {
      const templateIds = new Set(
        vault.templates.filter((template) => template.category === selectedCategory).map((template) => template.id),
      );
      result = result.filter((entry) => templateIds.has(entry.templateId));
    }

    if (selectedTag) {
      result = result.filter((entry) => entry.tags.includes(selectedTag));
    }

    const query = search.trim().toLowerCase();
    if (query) {
      result = result.filter((entry) => {
        if (entry.title.toLowerCase().includes(query)) return true;
        if (entry.tags.some((tag) => tag.toLowerCase().includes(query))) return true;
        const template = getTemplate(vault.templates, entry.templateId);
        const fields = getAllFields(entry, template);
        return fields.some((field) => {
          if (field.sensitive || SECRET_SEARCH_KINDS.has(field.kind)) return false;
          const value = entry.fields[field.key] ?? "";
          return value.toLowerCase().includes(query);
        });
      });
    }

    return [...result].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [vault.entries, vault.templates, selectedCategory, selectedTag, search]);

  const selectedEntry = filteredEntries.find((entry) => entry.id === selectedId) ?? filteredEntries[0] ?? null;
  const selectedTemplate = selectedEntry ? getTemplate(vault.templates, selectedEntry.templateId) : null;

  const heading = selectedTag
    ? `#${selectedTag}`
    : selectedCategory === "all"
      ? "Todos los secretos"
      : selectedCategory === "favorites"
        ? "Favoritos"
        : CATEGORIES.find((category) => category.id === selectedCategory)?.label ?? "Entradas";

  function showToast(message: string, tone: "success" | "info" = "success") {
    setToast({ id: Date.now(), message, tone });
  }

  function handleSelectCategory(category: CategoryFilter) {
    setSelectedCategory(category);
    setSelectedTag(null);
  }

  function handleSelectTag(tag: string | null) {
    setSelectedTag(tag);
    setSelectedCategory("all");
  }

  function handleToggleFavorite(id: string) {
    const target = vault.entries.find((entry) => entry.id === id);
    if (!target) return;
    setVault((current) => ({
      ...current,
      entries: current.entries.map((entry) =>
        entry.id === id ? { ...entry, favorite: !entry.favorite } : entry,
      ),
    }));
    showToast(target.favorite ? "Quitado de favoritos" : "Agregado a favoritos");
  }

  function handleSaveEntry(updated: VaultEntry) {
    setVault((current) => ({
      ...current,
      entries: current.entries.map((entry) => (entry.id === updated.id ? updated : entry)),
    }));
    setSelectedId(updated.id);
    showToast("Cambios guardados");
  }

  function handleDeleteEntry(id: string) {
    const target = vault.entries.find((entry) => entry.id === id);
    if (!target) return;
    if (!window.confirm(`¿Eliminar “${target.title}”? Esta acción no se puede deshacer en el prototipo.`)) return;
    const remaining = vault.entries.filter((entry) => entry.id !== id);
    setVault((current) => ({ ...current, entries: current.entries.filter((entry) => entry.id !== id) }));
    if (selectedId === id) {
      setSelectedId(remaining[0]?.id ?? null);
    }
    showToast("Entrada eliminada");
  }

  function handleCreateEntry(templateId: string, title: string) {
    const id = `entry-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const entry = createEntry(templateId, title, id);
    setVault((current) => ({ ...current, entries: [entry, ...current.entries] }));
    setSelectedCategory("all");
    setSelectedTag(null);
    setSearch("");
    setSelectedId(id);
    setShowNewEntry(false);
    showToast("Entrada creada");
  }

  function handleCreateTemplate(template: Template) {
    setVault((current) => ({ ...current, templates: [...current.templates, template] }));
    showToast(`Plantilla “${template.name}” creada`);
  }

  function handleCopy(label: string, value: string) {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(value).catch(() => undefined);
    }
    setCopiedKey(label);
    showToast(`${label} copiado`);
  }

  function handleSync() {
    if (syncing) return;
    setSyncing(true);
    setSyncStatus("Sincronizando…");
    window.setTimeout(() => {
      setSyncing(false);
      setSyncStatus("Sincronizado · LAN");
      showToast("Vault sincronizado (simulado)", "info");
    }, 900);
  }

  if (locked) {
    return <LockScreen vaultName={vault.name} onUnlock={() => setLocked(false)} />;
  }

  return (
    <div className="app-shell">
      <Sidebar
        categories={CATEGORIES}
        templates={vault.templates}
        entries={vault.entries}
        selectedCategory={selectedCategory}
        selectedTag={selectedTag}
        onSelectCategory={handleSelectCategory}
        onSelectTag={handleSelectTag}
        onOpenTemplates={() => setShowTemplates(true)}
      />

      <div className="workspace">
        <header className="topbar">
          <div className="search-box">
            <Search size={17} aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por título, etiqueta o campo…"
              aria-label="Buscar en el vault"
            />
            {search ? (
              <button type="button" className="search-clear" onClick={() => setSearch("")} aria-label="Limpiar búsqueda">
                <X size={15} />
              </button>
            ) : (
              <kbd className="search-kbd">⌘K</kbd>
            )}
          </div>

          <div className="topbar-actions">
            <span className="sync-status">
              <Cloud size={15} aria-hidden="true" />
              {syncStatus}
            </span>
            <button type="button" className="ghost-button small" onClick={handleSync} disabled={syncing}>
              <RefreshCw size={15} className={syncing ? "spin" : undefined} aria-hidden="true" />
              Sincronizar
            </button>
            <button type="button" className="ghost-button small" onClick={() => setLocked(true)}>
              <Lock size={15} aria-hidden="true" />
              Bloquear
            </button>
          </div>
        </header>

        <div className="workspace-body">
          <EntryList
            heading={heading}
            entries={filteredEntries}
            templates={vault.templates}
            selectedId={selectedEntry?.id ?? null}
            onSelect={setSelectedId}
            onToggleFavorite={handleToggleFavorite}
            onNewEntry={() => setShowNewEntry(true)}
          />

          <main className="detail-panel">
            {selectedEntry && selectedTemplate ? (
              <EntryDetail
                entry={selectedEntry}
                template={selectedTemplate}
                copiedKey={copiedKey}
                onCopy={handleCopy}
                onSave={handleSaveEntry}
                onDelete={handleDeleteEntry}
                onToggleFavorite={handleToggleFavorite}
              />
            ) : (
              <div className="empty-detail">
                <span className="empty-detail-icon">
                  <Search size={26} aria-hidden="true" />
                </span>
                <strong>Nada seleccionado</strong>
                <p>Elegí una entrada de la lista o creá una nueva.</p>
                <button type="button" className="primary-button small" onClick={() => setShowNewEntry(true)}>
                  Nueva entrada
                </button>
              </div>
            )}
          </main>
        </div>
      </div>

      {showNewEntry ? (
        <NewEntryModal
          templates={vault.templates}
          onClose={() => setShowNewEntry(false)}
          onCreate={handleCreateEntry}
        />
      ) : null}

      {showTemplates ? (
        <TemplateModal
          templates={vault.templates}
          categories={CATEGORIES}
          onClose={() => setShowTemplates(false)}
          onCreate={handleCreateTemplate}
        />
      ) : null}

      {toast ? <Toast key={toast.id} message={toast.message} tone={toast.tone} /> : null}
    </div>
  );
}
