import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/renderWithProviders";
import type { VaultFile } from "../data/files";
import { FileLibraryModal } from "./FileLibraryModal";

const FILES: VaultFile[] = [
  { id: "/home/hiko/a.kdbx", name: "a.kdbx", path: "/home/hiko/a.kdbx", size: "1,2 KB", modifiedAt: "hoy" },
  { id: "/home/hiko/b.kdbx", name: "b.kdbx", path: "/home/hiko/b.kdbx", size: "3 KB", modifiedAt: "ayer" },
];

function renderModal(onSelect = vi.fn(), onTrash = vi.fn()) {
  renderWithProviders(
    <FileLibraryModal
      files={FILES}
      activeFileId=""
      onSelect={onSelect}
      onTrash={onTrash}
      onBrowse={vi.fn()}
      onCreate={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  return { onSelect, onTrash };
}

afterEach(cleanup);

describe("FileLibraryModal", () => {
  it("selecciona un archivo al hacer clic en su fila", () => {
    const { onSelect } = renderModal();

    fireEvent.click(screen.getByText("a.kdbx"));

    expect(onSelect).toHaveBeenCalledWith(FILES[0]);
  });

  it("ofrece mover cada archivo a la papelera sin seleccionar la fila", () => {
    const { onSelect, onTrash } = renderModal();

    fireEvent.click(screen.getAllByRole("button", { name: "Mover a la papelera" })[1]);

    expect(onTrash).toHaveBeenCalledWith(FILES[1]);
    expect(onSelect).not.toHaveBeenCalled();
  });
});
