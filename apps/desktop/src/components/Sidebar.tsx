import { useMemo } from "react";
import { Layers, ShieldCheck, Star, Vault } from "lucide-react";
import type { Category, CategoryId, Template, VaultEntry } from "../types";
import { Icon } from "./Icon";

type CategoryFilter = CategoryId | "all" | "favorites";

interface SidebarProps {
  categories: Category[];
  templates: Template[];
  entries: VaultEntry[];
  selectedCategory: CategoryFilter;
  selectedTag: string | null;
  onSelectCategory: (category: CategoryFilter) => void;
  onSelectTag: (tag: string | null) => void;
  onOpenTemplates: () => void;
}

export function Sidebar({
  categories,
  templates,
  entries,
  selectedCategory,
  selectedTag,
  onSelectCategory,
  onSelectTag,
  onOpenTemplates,
}: SidebarProps) {
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of entries) {
      const template = templates.find((item) => item.id === entry.templateId);
      if (!template) continue;
      counts.set(template.category, (counts.get(template.category) ?? 0) + 1);
    }
    return counts;
  }, [entries, templates]);

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of entries) {
      for (const tag of entry.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [entries]);

  const favoritesCount = entries.filter((entry) => entry.favorite).length;

  function categoryActive(category: CategoryFilter): boolean {
    return !selectedTag && selectedCategory === category;
  }

  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brand-mark">
          <Vault size={20} aria-hidden="true" />
        </span>
        <div>
          <strong className="brand-name">Vaultix</strong>
          <span className="brand-sub">Bóveda personal</span>
        </div>
      </div>

      <nav className="sidebar-nav" aria-label="Navegación del vault">
        <div className="nav-group">
          <button
            type="button"
            className={`nav-item ${categoryActive("all") ? "active" : ""}`}
            onClick={() => onSelectCategory("all")}
          >
            <ShieldCheck size={17} aria-hidden="true" />
            <span className="nav-label">Todos</span>
            <span className="nav-count">{entries.length}</span>
          </button>
          <button
            type="button"
            className={`nav-item ${categoryActive("favorites") ? "active" : ""}`}
            onClick={() => onSelectCategory("favorites")}
          >
            <Star size={17} aria-hidden="true" />
            <span className="nav-label">Favoritos</span>
            <span className="nav-count">{favoritesCount}</span>
          </button>
        </div>

        <div className="nav-group">
          <span className="nav-heading">Categorías</span>
          {categories.map((category) => (
            <button
              type="button"
              key={category.id}
              className={`nav-item ${categoryActive(category.id) ? "active" : ""}`}
              onClick={() => onSelectCategory(category.id)}
            >
              <Icon name={category.icon} size={17} />
              <span className="nav-label">{category.label}</span>
              <span className="nav-count">{categoryCounts.get(category.id) ?? 0}</span>
            </button>
          ))}
        </div>

        {tagCounts.length ? (
          <div className="nav-group">
            <span className="nav-heading">Etiquetas</span>
            <div className="tag-cloud">
              {tagCounts.map(([tag, count]) => (
                <button
                  type="button"
                  key={tag}
                  className={`tag-filter ${selectedTag === tag ? "active" : ""}`}
                  onClick={() => onSelectTag(selectedTag === tag ? null : tag)}
                >
                  #{tag}
                  <span>{count}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </nav>

      <div className="sidebar-footer">
        <button type="button" className="sidebar-action" onClick={onOpenTemplates}>
          <Layers size={16} aria-hidden="true" />
          Plantillas
          <span className="nav-count">{templates.length}</span>
        </button>
        <p className="sidebar-note">Fase 0 · datos mock · KDBX 4.1</p>
      </div>
    </aside>
  );
}
