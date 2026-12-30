import { Fragment, useEffect, useMemo, useState } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import { Folder, Layers, Plus, ShieldCheck, Star, Trash2 } from "lucide-react";
import logoUrl from "@assets/logo.svg";
import type { Category, CategoryId, Template, VaultEntry } from "../types";
import type { RpcGroup } from "../lib/tauri";
import { ENTRY_DRAG_TYPE } from "../lib/drag";
import { useI18n } from "../lib/i18n";
import { Icon } from "./Icon";

type CategoryFilter = CategoryId | "all" | "favorites";

interface SidebarProps {
  categories: Category[];
  templates: Template[];
  entries: VaultEntry[];
  groups: RpcGroup[];
  recycleBinId: string | null;
  recycleBinName: string;
  recycleBinCount: number;
  selectedGroupId: string | null;
  onSelectGroup: (id: string | null) => void;
  groupEditor: {
    mode: "create" | "rename";
    id: string | null;
    parent: string | null;
    name: string;
  } | null;
  onGroupEditorSubmit: (name: string) => void;
  onGroupEditorCancel: () => void;
  onNewFolder: () => void;
  onGroupContextMenu: (event: ReactMouseEvent, groupId: string) => void;
  onMoveEntry: (entryId: string, groupId: string | null) => void;
  onTagContextMenu: (event: ReactMouseEvent, tag: string) => void;
  tagEditor: { from: string } | null;
  onTagEditorSubmit: (name: string) => void;
  onTagEditorCancel: () => void;
  selectedCategory: CategoryFilter;
  selectedTag: string | null;
  onSelectCategory: (category: CategoryFilter) => void;
  onSelectTag: (tag: string | null) => void;
  onOpenTemplates: () => void;
  appVersion: string;
  checkingUpdate: boolean;
  onCheckForUpdates: () => void;
}

function focusOnMount(node: HTMLInputElement | null) {
  node?.focus();
}

export function Sidebar({
  categories,
  templates,
  entries,
  groups,
  recycleBinId,
  recycleBinName,
  recycleBinCount,
  selectedGroupId,
  onSelectGroup,
  groupEditor,
  onGroupEditorSubmit,
  onGroupEditorCancel,
  onNewFolder,
  onGroupContextMenu,
  onMoveEntry,
  onTagContextMenu,
  tagEditor,
  onTagEditorSubmit,
  onTagEditorCancel,
  selectedCategory,
  selectedTag,
  onSelectCategory,
  onSelectTag,
  onOpenTemplates,
  appVersion,
  checkingUpdate,
  onCheckForUpdates,
}: SidebarProps) {
  const { t } = useI18n();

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

  const [newGroupName, setNewGroupName] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  useEffect(() => {
    function onWindowDragStart(event: DragEvent) {
      if (event.dataTransfer?.types.includes(ENTRY_DRAG_TYPE)) setDragActive(true);
    }
    function onWindowDragEnd() {
      setDragActive(false);
      setDropTarget(null);
    }
    window.addEventListener("dragstart", onWindowDragStart);
    window.addEventListener("dragend", onWindowDragEnd);
    return () => {
      window.removeEventListener("dragstart", onWindowDragStart);
      window.removeEventListener("dragend", onWindowDragEnd);
    };
  }, []);

  useEffect(() => {
    setNewGroupName(groupEditor?.name ?? "");
  }, [groupEditor]);

  const [newTagName, setNewTagName] = useState("");

  useEffect(() => {
    setNewTagName(tagEditor?.from ?? "");
  }, [tagEditor]);

  function submitTag() {
    const name = newTagName.trim();
    if (!name) {
      onTagEditorCancel();
      return;
    }
    onTagEditorSubmit(name);
  }

  const groupCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of entries) {
      if (!entry.groupId) continue;
      counts.set(entry.groupId, (counts.get(entry.groupId) ?? 0) + 1);
    }
    return counts;
  }, [entries]);

  const groupChildren = useMemo(() => {
    const map = new Map<string | null, RpcGroup[]>();
    for (const group of groups) {
      const list = map.get(group.parent) ?? [];
      list.push(group);
      map.set(group.parent, list);
    }
    return map;
  }, [groups]);

  function renderGroups(parent: string | null, depth: number) {
    const children = (groupChildren.get(parent) ?? []).filter(
      (group) => group.id !== recycleBinId,
    );
    return children.map((group) => (
      <Fragment key={group.id}>
        {groupEditor?.mode === "rename" && groupEditor.id === group.id ? (
          renderGroupNameInput(group.id)
        ) : (
          <button
            type="button"
            className={`nav-item ${selectedGroupId === group.id ? "active" : ""} ${
              dragActive ? "drop-hint" : ""
            } ${dropTarget === group.id ? "drop-target" : ""}`}
            style={{ paddingLeft: `${12 + depth * 14}px` }}
            onClick={() => onSelectGroup(selectedGroupId === group.id ? null : group.id)}
            onContextMenu={(event) => onGroupContextMenu(event, group.id)}
            onDragOver={(event) => {
              if (!event.dataTransfer.types.includes(ENTRY_DRAG_TYPE)) return;
              event.preventDefault();
              event.stopPropagation();
              event.dataTransfer.dropEffect = "move";
              setDropTarget(group.id);
            }}
            onDrop={(event) => {
              const entryId = event.dataTransfer.getData(ENTRY_DRAG_TYPE);
              event.preventDefault();
              event.stopPropagation();
              setDropTarget(null);
              if (entryId) onMoveEntry(entryId, group.id);
            }}
          >
            <Folder size={17} aria-hidden="true" />
            <span className="nav-label">{group.name}</span>
            <span className="nav-count">{groupCounts.get(group.id) ?? 0}</span>
          </button>
        )}
        {renderGroups(group.id, depth + 1)}
      </Fragment>
    ));
  }

  function submitGroupName() {
    const name = newGroupName.trim();
    if (!name) {
      onGroupEditorCancel();
      return;
    }
    onGroupEditorSubmit(name);
  }

  function renderGroupNameInput(key: string) {
    return (
      <input
        key={key}
        className="text-input folder-create-input"
        ref={focusOnMount}
        value={newGroupName}
        placeholder={t("Nombre de la carpeta")}
        onChange={(event) => setNewGroupName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            submitGroupName();
          } else if (event.key === "Escape") {
            onGroupEditorCancel();
          }
        }}
        onBlur={submitGroupName}
      />
    );
  }

  const favoritesCount = entries.filter((entry) => entry.favorite).length;

  function categoryActive(category: CategoryFilter): boolean {
    return !selectedTag && selectedCategory === category;
  }

  return (
    <aside className="sidebar">
      <div className="brand">
        <img src={logoUrl} alt="" className="brand-mark" />
        <div>
          <strong className="brand-name">Vaultix</strong>
          <span className="brand-sub">{t("Bóveda personal")}</span>
        </div>
      </div>

      <nav className="sidebar-nav" aria-label={t("Navegación del vault")}>
        <div className="nav-group">
          <button
            type="button"
            className={`nav-item ${categoryActive("all") ? "active" : ""}`}
            onClick={() => onSelectCategory("all")}
          >
            <ShieldCheck size={17} aria-hidden="true" />
            <span className="nav-label">{t("Todos")}</span>
            <span className="nav-count">{entries.length}</span>
          </button>
          <button
            type="button"
            className={`nav-item ${categoryActive("favorites") ? "active" : ""}`}
            onClick={() => onSelectCategory("favorites")}
          >
            <Star size={17} aria-hidden="true" />
            <span className="nav-label">{t("Favoritos")}</span>
            <span className="nav-count">{favoritesCount}</span>
          </button>
        </div>

        <div
          className={`nav-group ${dropTarget === "root" ? "drop-root" : ""}`}
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes(ENTRY_DRAG_TYPE)) return;
            if ((event.target as HTMLElement).closest("[data-drop='none']")) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            setDropTarget("root");
          }}
          onDrop={(event) => {
            if ((event.target as HTMLElement).closest("[data-drop='none']")) return;
            const entryId = event.dataTransfer.getData(ENTRY_DRAG_TYPE);
            event.preventDefault();
            setDropTarget(null);
            if (entryId) onMoveEntry(entryId, null);
          }}
        >
          <span className="nav-heading">{t("Carpetas")}</span>
          {recycleBinId ? (
            <button
              type="button"
              className={`nav-item ${selectedGroupId === recycleBinId ? "active" : ""}`}
              onClick={() =>
                onSelectGroup(selectedGroupId === recycleBinId ? null : recycleBinId)
              }
              onContextMenu={(event) => onGroupContextMenu(event, recycleBinId)}
              data-drop="none"
            >
              <Trash2 size={17} aria-hidden="true" />
              <span className="nav-label">{recycleBinName}</span>
              <span className="nav-count">{recycleBinCount}</span>
            </button>
          ) : null}
          {renderGroups(null, 0)}
          {groupEditor?.mode === "create" ? (
            renderGroupNameInput("create")
          ) : (
            <button type="button" className="nav-item" onClick={onNewFolder}>
              <Plus size={17} aria-hidden="true" />
              <span className="nav-label">{t("Nueva carpeta")}</span>
            </button>
          )}
        </div>

        <div className="nav-group">
          <span className="nav-heading">{t("Categorías")}</span>
          {categories.map((category) => (
            <button
              type="button"
              key={category.id}
              className={`nav-item ${categoryActive(category.id) ? "active" : ""}`}
              onClick={() => onSelectCategory(category.id)}
            >
              <Icon name={category.icon} size={17} />
              <span className="nav-label">{t(category.label)}</span>
              <span className="nav-count">{categoryCounts.get(category.id) ?? 0}</span>
            </button>
          ))}
        </div>

        {tagCounts.length ? (
          <div className="nav-group">
            <span className="nav-heading">{t("Etiquetas")}</span>
            <div className="tag-cloud">
              {tagCounts.map(([tag, count]) =>
                tagEditor?.from === tag ? (
                  <input
                    key={tag}
                    className="text-input folder-create-input"
                    ref={focusOnMount}
                    value={newTagName}
                    placeholder={t("Nombre de la etiqueta")}
                    onChange={(event) => setNewTagName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        submitTag();
                      } else if (event.key === "Escape") {
                        onTagEditorCancel();
                      }
                    }}
                    onBlur={submitTag}
                  />
                ) : (
                  <button
                    type="button"
                    key={tag}
                    className={`tag-filter ${selectedTag === tag ? "active" : ""}`}
                    onClick={() => onSelectTag(selectedTag === tag ? null : tag)}
                    onContextMenu={(event) => onTagContextMenu(event, tag)}
                  >
                    #{tag}
                    <span>{count}</span>
                  </button>
                ),
              )}
            </div>
          </div>
        ) : null}
      </nav>

      <div className="sidebar-footer">
        <button type="button" className="sidebar-action" onClick={onOpenTemplates}>
          <Layers size={16} aria-hidden="true" />
          {t("Plantillas")}
          <span className="nav-count">{templates.length}</span>
        </button>
        <p className="sidebar-note">
          <button type="button" className="sidebar-link" onClick={onCheckForUpdates} disabled={checkingUpdate}>
            {checkingUpdate ? t("Buscando actualizaciones…") : t("Buscar actualizaciones")}
          </button>
          {appVersion ? <span> · v{appVersion}</span> : null}
        </p>
      </div>
    </aside>
  );
}