import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/renderWithProviders";
import { BUILTIN_TEMPLATES, CATEGORIES } from "../data/templates";
import type { RpcGroup } from "../lib/tauri";
import type { VaultEntry } from "../types";
import { Sidebar } from "./Sidebar";

const GROUPS: RpcGroup[] = [
  { id: "g1", name: "Cikume", parent: null },
  { id: "g2", name: "srac", parent: "g1" },
];

const ENTRIES: VaultEntry[] = [
  {
    id: "e1",
    templateId: "login",
    title: "A",
    tags: [],
    favorite: false,
    fields: {},
    extraFields: [],
    updatedAt: "2026-12-29T00:00:00Z",
    groupId: "g1",
  },
  {
    id: "e2",
    templateId: "login",
    title: "B",
    tags: [],
    favorite: false,
    fields: {},
    extraFields: [],
    updatedAt: "2026-12-29T00:00:00Z",
    groupId: "g2",
  },
];

function renderSidebar(overrides: Partial<Parameters<typeof Sidebar>[0]> = {}) {
  const props = {
    categories: CATEGORIES,
    templates: BUILTIN_TEMPLATES,
    entries: ENTRIES,
    groups: GROUPS,
    recycleBinId: null,
    recycleBinName: "Recycle bin",
    recycleBinCount: 0,
    selectedGroupId: null,
    onSelectGroup: vi.fn(),
    groupEditor: null,
    onGroupEditorSubmit: vi.fn(),
    onGroupEditorCancel: vi.fn(),
    onNewFolder: vi.fn(),
    onGroupContextMenu: vi.fn(),
    onMoveEntry: vi.fn(),
    onTagContextMenu: vi.fn(),
    tagEditor: null,
    onTagEditorSubmit: vi.fn(),
    onTagEditorCancel: vi.fn(),
    selectedCategory: "all" as const,
    selectedTag: null,
    onSelectCategory: vi.fn(),
    onSelectTag: vi.fn(),
    onOpenTemplates: vi.fn(),
    appVersion: "0.2.0",
    checkingUpdate: false,
    onCheckForUpdates: vi.fn(),
    ...overrides,
  };
  return { ...renderWithProviders(<Sidebar {...props} />), props };
}

afterEach(cleanup);

describe("Sidebar", () => {
  it("renderiza las carpetas anidadas con sus contadores", () => {
    renderSidebar();
    const parent = screen.getByRole("button", { name: /Cikume/ });
    const child = screen.getByRole("button", { name: /srac/ });
    expect(parent).toBeDefined();
    expect(child).toBeDefined();
    expect(parent).toHaveTextContent("1");
    expect(child).toHaveTextContent("1");
  });

  it("emite la carpeta seleccionada al hacer clic", () => {
    const { props } = renderSidebar();
    fireEvent.click(screen.getByRole("button", { name: /Cikume/ }));
    expect(props.onSelectGroup).toHaveBeenCalledWith("g1");
  });

  it("abre el editor al pulsar Nueva carpeta", () => {
    const { props } = renderSidebar();
    fireEvent.click(screen.getByRole("button", { name: /Nueva carpeta/ }));
    expect(props.onNewFolder).toHaveBeenCalledTimes(1);
  });

  it("envía el nombre al confirmar con Enter", () => {
    const { props } = renderSidebar({
      groupEditor: { mode: "create", id: null, parent: "g1", name: "" },
    });
    const input = screen.getByPlaceholderText("Nombre de la carpeta");
    fireEvent.change(input, { target: { value: "  nueva  " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(props.onGroupEditorSubmit).toHaveBeenCalledWith("nueva");
  });

  it("muestra la papelera como nodo especial y la excluye del árbol", () => {
    const groups: RpcGroup[] = [
      ...GROUPS,
      { id: "bin1", name: "Recycle bin", parent: null },
    ];
    const { props } = renderSidebar({
      groups,
      recycleBinId: "bin1",
      recycleBinName: "Recycle bin",
      recycleBinCount: 2,
    });
    const binButtons = screen.getAllByRole("button", { name: /Recycle bin/ });
    expect(binButtons).toHaveLength(1);
    expect(binButtons[0]).toHaveTextContent("2");
    fireEvent.click(binButtons[0]);
    expect(props.onSelectGroup).toHaveBeenCalledWith("bin1");
  });

  it("cancela el editor con nombre vacío", () => {
    const { props } = renderSidebar({
      groupEditor: { mode: "create", id: null, parent: null, name: "" },
    });
    const input = screen.getByPlaceholderText("Nombre de la carpeta");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(props.onGroupEditorSubmit).not.toHaveBeenCalled();
    expect(props.onGroupEditorCancel).toHaveBeenCalledTimes(1);
  });

  it("emite el menú contextual de una carpeta", () => {
    const { props } = renderSidebar();
    fireEvent.contextMenu(screen.getByRole("button", { name: /Cikume/ }));
    expect(props.onGroupContextMenu).toHaveBeenCalledTimes(1);
  });
});