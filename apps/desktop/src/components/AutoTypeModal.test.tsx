import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/renderWithProviders";
import type { VaultEntry } from "../types";
import { AutoTypeModal } from "./AutoTypeModal";

const ENTRIES: VaultEntry[] = [
  {
    id: "1",
    templateId: "login",
    title: "GitHub",
    tags: [],
    favorite: false,
    fields: { username: "ana", password: "secreto" },
    extraFields: [],
    updatedAt: "2026-12-27",
  },
  {
    id: "2",
    templateId: "ssh-key",
    title: "Servidor SSH",
    tags: [],
    favorite: false,
    fields: { user: "root", password: "root" },
    extraFields: [],
    updatedAt: "2026-12-27",
  },
];

function renderModal(onPick = vi.fn()) {
  renderWithProviders(
    <AutoTypeModal entries={ENTRIES} onClose={vi.fn()} onPick={onPick} />,
  );
  return { onPick };
}

afterEach(cleanup);

describe("AutoTypeModal", () => {
  it("muestra las entradas y avisa al elegir una", () => {
    const { onPick } = renderModal();
    expect(screen.getByText("GitHub")).toBeTruthy();
    fireEvent.click(screen.getByText("GitHub"));
    expect(onPick).toHaveBeenCalledWith("1");
  });

  it("filtra por el buscador", () => {
    renderModal();
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "servidor" },
    });
    expect(screen.getByText("Servidor SSH")).toBeTruthy();
    expect(screen.queryByText("GitHub")).toBeNull();
  });

  it("avisa cuando ninguna entrada coincide", () => {
    renderModal();
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "nada" },
    });
    expect(
      screen.getByText("Ninguna entrada coincide con la búsqueda."),
    ).toBeTruthy();
  });
});