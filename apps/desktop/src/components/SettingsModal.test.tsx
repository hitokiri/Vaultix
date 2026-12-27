import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/renderWithProviders";
import { SettingsModal } from "./SettingsModal";
import { DEFAULT_SETTINGS, SETTINGS_KEY } from "../lib/settings";
import type { Settings } from "../lib/settings";
import { backupSettingsGet, backupSettingsSet, vaultKdfInfo, vaultTransformKdf } from "../lib/tauri";

vi.mock("../lib/tauri", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/tauri")>();
  return {
    ...actual,
    backupSettingsGet: vi.fn(),
    backupSettingsSet: vi.fn(),
    vaultKdfInfo: vi.fn(),
    vaultTransformKdf: vi.fn(),
  };
});

function renderModal(settings: Settings = DEFAULT_SETTINGS, onChange = vi.fn(), onClose = vi.fn()) {
  renderWithProviders(<SettingsModal settings={settings} onChange={onChange} onClose={onClose} />);
  return { onChange, onClose };
}

beforeEach(() => {
  vi.resetAllMocks();
  window.localStorage.setItem("vaultix.lang", "es");
  window.localStorage.removeItem("vaultix.theme");
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.removeAttribute("data-font-size");
  vi.mocked(vaultKdfInfo).mockResolvedValue({
    algorithm: "Argon2id",
    iterations: 2,
    memoryBytes: 64 * 1024 * 1024,
    parallelism: 4,
  });
  vi.mocked(vaultTransformKdf).mockResolvedValue({
    algorithm: "Argon2id",
    iterations: 4,
    memoryBytes: 128 * 1024 * 1024,
    parallelism: 2,
  });
  vi.mocked(backupSettingsGet).mockResolvedValue({
    enabled: true,
    directory: "",
    maxBackups: 5,
    nameFormat: "{name}.{date}-{time}.kdbx",
  });
  vi.mocked(backupSettingsSet).mockImplementation(async (settings) => settings);
});

afterEach(() => {
  cleanup();
  window.localStorage.removeItem(SETTINGS_KEY);
});

describe("SettingsModal", () => {
  it("muestra las cuatro pestañas y los parámetros del KDF en General", async () => {
    renderModal();

    expect(screen.getByRole("tab", { name: "General" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Atajos" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Gestión de entradas" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Interfaz" })).toBeInTheDocument();

    expect(await screen.findByText("Argon2id")).toBeInTheDocument();
    expect(screen.getByText("2 iteraciones")).toBeInTheDocument();
    expect(screen.getByText("64 MiB de memoria")).toBeInTheDocument();
    expect(screen.getByText("paralelismo 4")).toBeInTheDocument();
  });

  it("cambia el tema y el idioma desde General", async () => {
    renderModal();

    fireEvent.change(screen.getByLabelText("Tema"), { target: { value: "dark" } });
    expect(document.documentElement.dataset.theme).toBe("dark");

    fireEvent.change(screen.getByLabelText("Idioma"), { target: { value: "en" } });
    expect(await screen.findByRole("tab", { name: "Shortcuts" })).toBeInTheDocument();
  });

  it("graba un atajo nuevo al presionar la combinación", () => {
    const { onChange } = renderModal();

    fireEvent.click(screen.getByRole("tab", { name: "Atajos" }));
    fireEvent.click(screen.getByRole("button", { name: "Ctrl+K" }));
    expect(screen.getByRole("button", { name: "Presioná la combinación…" })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "j", ctrlKey: true });
    expect(onChange).toHaveBeenCalledWith({
      shortcuts: { focusSearch: "mod+j", lockVault: "mod+shift+l" },
    });
  });

  it("ignora combinaciones sin Ctrl/⌘ y cancela la grabación con Esc", () => {
    const { onChange, onClose } = renderModal();

    fireEvent.click(screen.getByRole("tab", { name: "Atajos" }));
    fireEvent.click(screen.getByRole("button", { name: "Ctrl+K" }));

    fireEvent.keyDown(window, { key: "j" });
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Ctrl+K" })).toBeInTheDocument();
  });

  it("cierra con Esc y con el botón Listo", () => {
    const { onClose } = renderModal();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Listo" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("muestra Desactivado cuando el atajo está vacío", () => {
    renderModal({
      ...DEFAULT_SETTINGS,
      shortcuts: { focusSearch: "mod+k", lockVault: "" },
    });

    fireEvent.click(screen.getByRole("tab", { name: "Atajos" }));
    expect(screen.getByRole("button", { name: "Desactivado" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ctrl+K" })).toBeInTheDocument();
  });

  it("configura la confirmación de borrado y la acción de doble clic", () => {
    const { onChange } = renderModal();

    fireEvent.click(screen.getByRole("tab", { name: "Gestión de entradas" }));

    const confirm = screen.getByLabelText("Pedir confirmación antes de eliminar una entrada");
    expect(confirm).toBeChecked();
    fireEvent.click(confirm);
    expect(onChange).toHaveBeenCalledWith({ confirmDelete: false });

    fireEvent.change(screen.getByLabelText("Acción al hacer doble clic en una entrada"), {
      target: { value: "copyUrl" },
    });
    expect(onChange).toHaveBeenCalledWith({ doubleClickAction: "copyUrl" });
  });

  it("configura el tamaño de fuente", () => {
    const { onChange } = renderModal();

    fireEvent.click(screen.getByRole("tab", { name: "Interfaz" }));
    fireEvent.change(screen.getByLabelText("Tamaño de fuente"), { target: { value: "large" } });
    expect(onChange).toHaveBeenCalledWith({ fontSize: "large" });
  });

  it("re-deriva la llave con nuevos parámetros de KDF", async () => {
    renderModal();
    await screen.findByText("Argon2id");

    fireEvent.click(screen.getByRole("button", { name: "Re-derivar llave…" }));
    fireEvent.change(screen.getByLabelText("Iteraciones"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Memoria (MiB)"), { target: { value: "128" } });
    fireEvent.change(screen.getByLabelText("Paralelismo"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Re-cifrar" }));

    expect(vaultTransformKdf).toHaveBeenCalledWith(4, 128, 2);
    expect(
      await screen.findByText("Llave re-derivada con los nuevos parámetros."),
    ).toBeInTheDocument();
    expect(screen.getByText("4 iteraciones")).toBeInTheDocument();
    expect(screen.getByText("128 MiB de memoria")).toBeInTheDocument();
    expect(screen.getByText("paralelismo 2")).toBeInTheDocument();
  });

  it("muestra el error del backend cuando falla la re-derivación", async () => {
    vi.mocked(vaultTransformKdf).mockRejectedValueOnce(
      new Error("la memoria debe estar entre 1 y 4096 MiB"),
    );
    renderModal();
    await screen.findByText("Argon2id");

    fireEvent.click(screen.getByRole("button", { name: "Re-derivar llave…" }));
    fireEvent.click(screen.getByRole("button", { name: "Re-cifrar" }));

    expect(
      await screen.findByText("la memoria debe estar entre 1 y 4096 MiB"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Re-cifrar" })).toBeInTheDocument();
  });

  it("muestra los ajustes de copias de seguridad y los persiste al cambiarlos", async () => {
    renderModal();
    await screen.findByLabelText("Antes de guardar");

    await waitFor(() => {
      expect(screen.getByLabelText("Directorio")).toHaveValue("");
      expect(screen.getByLabelText("Conservar")).toHaveValue(5);
      expect(screen.getByLabelText("Formato del nombre")).toHaveValue("{name}.{date}-{time}.kdbx");
    });

    fireEvent.click(screen.getByLabelText("Antes de guardar"));

    expect(backupSettingsSet).toHaveBeenCalledWith({
      enabled: false,
      directory: "",
      maxBackups: 5,
      nameFormat: "{name}.{date}-{time}.kdbx",
    });
  });

  it("muestra el error del backend al guardar ajustes de copias inválidos", async () => {
    vi.mocked(backupSettingsSet).mockRejectedValueOnce(
      new Error(
        "el directorio de copias debe ser una ruta absoluta (o vacío para usar el de la bóveda)",
      ),
    );
    renderModal();
    await screen.findByLabelText("Antes de guardar");

    fireEvent.click(screen.getByLabelText("Antes de guardar"));

    expect(
      await screen.findByText(
        "el directorio de copias debe ser una ruta absoluta (o vacío para usar el de la bóveda)",
      ),
    ).toBeInTheDocument();
  });
});