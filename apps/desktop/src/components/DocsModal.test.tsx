import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/renderWithProviders";
import { DocsModal } from "./DocsModal";

beforeEach(() => {
  window.localStorage.setItem("vaultix.lang", "es");
});

afterEach(() => {
  cleanup();
  window.localStorage.removeItem("vaultix.lang");
});

describe("DocsModal", () => {
  it("muestra el manual de usuario en español", () => {
    renderWithProviders(<DocsModal onClose={vi.fn()} />);

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Documentación" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Manual de usuario de Vaultix" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "1. Instalación" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "11. Solución de problemas" })).toBeInTheDocument();
  });

  it("muestra el manual en inglés cuando el idioma de la app es EN", () => {
    window.localStorage.setItem("vaultix.lang", "en");

    renderWithProviders(<DocsModal onClose={vi.fn()} />);

    expect(screen.getByRole("heading", { level: 1, name: "Vaultix User Manual" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "1. Installation" })).toBeInTheDocument();
  });

  it("los enlaces relativos a otros docs no navegan (sin href)", () => {
    renderWithProviders(<DocsModal onClose={vi.fn()} />);

    const refs = screen.getAllByText("ARQUITECTURA.md");
    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) {
      expect(ref.closest("a")).not.toHaveAttribute("href");
    }
  });

  it("cierra con el botón y con Escape", () => {
    const onClose = vi.fn();
    renderWithProviders(<DocsModal onClose={onClose} />);

    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("renderiza las imágenes del manual con URLs bundladas", () => {
    renderWithProviders(<DocsModal onClose={vi.fn()} />);

    const imgs = document.querySelectorAll(".markdown-body img");
    expect(imgs.length).toBeGreaterThan(0);
    for (const img of imgs) {
      expect(img.getAttribute("src") ?? "").toContain(".png");
    }
  });
});