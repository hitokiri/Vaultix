import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/renderWithProviders";
import { SettingsModal } from "./SettingsModal";
import { BUILTIN_TEMPLATES } from "../data/templates";
import { DEFAULT_SETTINGS, SETTINGS_KEY } from "../lib/settings";
import type { Settings } from "../lib/settings";
import { backupSettingsGet, backupSettingsSet, vaultKdfInfo, vaultTransformKdf } from "../lib/tauri";
import type { PasskeyInfo } from "../lib/tauri";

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

function renderModal(
  settings: Settings = DEFAULT_SETTINGS,
  onChange = vi.fn(),
  onClose = vi.fn(),
  passkeys: PasskeyInfo[] = [],
  onEnrollPasskey = vi.fn(),
  onRevokePasskey = vi.fn(),
  onDiagnosePasskey = vi.fn(),
) {
  const onIdleLockChange = vi.fn();
  const onExport = vi.fn();
  const onImport = vi.fn();
  renderWithProviders(
    <SettingsModal
      settings={settings}
      onChange={onChange}
      onClose={onClose}
      idleLockMinutes={15}
      onIdleLockChange={onIdleLockChange}
      onExport={onExport}
      onImport={onImport}
      passkeys={passkeys}
      onEnrollPasskey={onEnrollPasskey}
      onRevokePasskey={onRevokePasskey}
      onDiagnosePasskey={onDiagnosePasskey}
      templates={BUILTIN_TEMPLATES}
      entries={[]}
      onAzureImported={vi.fn()}
      onAzureUpdated={vi.fn()}
    />,
  );
  return {
    onChange,
    onClose,
    onIdleLockChange,
    onExport,
    onImport,
    onEnrollPasskey,
    onRevokePasskey,
    onDiagnosePasskey,
  };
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
  it("muestra las pestañas y los parámetros del KDF en General", async () => {
    renderModal();

    expect(screen.getByRole("tab", { name: "General" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Seguridad" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Atajos" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Gestión de entradas" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Interfaz" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Azure Key Vault" })).toBeInTheDocument();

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
      shortcuts: { ...DEFAULT_SETTINGS.shortcuts, focusSearch: "mod+j" },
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
      shortcuts: { ...DEFAULT_SETTINGS.shortcuts, lockVault: "" },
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

  it("la pestaña Seguridad ofrece limpieza de portapapeles, bloqueos y ocultamiento", () => {
    renderModal();

    fireEvent.click(screen.getByRole("tab", { name: "Seguridad" }));

    expect(screen.getByLabelText("Limpiar el portapapeles después de")).toBeInTheDocument();
    expect(screen.getByLabelText("Bloquear por inactividad")).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: "Bloquear la bóveda al minimizar la ventana" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: "Bloquear la bóveda al bloquear la sesión del sistema" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Ocultar TOTP en el detalle de la entrada" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Ocultar las notas en el detalle de la entrada" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Iniciar el agente SSH" })).toBeInTheDocument();
  });

  it("la pestaña Interfaz ofrece color de contraseña, monoespaciada, bandeja, minimizar al cerrar y restablecer", () => {
    const { onChange } = renderModal();

    fireEvent.click(screen.getByRole("tab", { name: "Interfaz" }));

    expect(screen.getByRole("checkbox", { name: "Mostrar contraseñas en color" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Usar fuente monoespaciada para notas" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Mostrar el icono de la bandeja del sistema" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Minimizar en vez de salir al cerrar la ventana" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Restablecer ajustes por defecto…" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Estilo de botones del toolbar"), {
      target: { value: "icons-text" },
    });
    expect(onChange).toHaveBeenCalledWith({ toolbarButtonStyle: "icons-text" });

    fireEvent.click(screen.getByRole("checkbox", { name: "Mostrar el icono de la bandeja del sistema" }));
    expect(onChange).toHaveBeenCalledWith({ trayIcon: false });

    expect(screen.getByRole("checkbox", { name: "Mostrar la barra de herramientas" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Mostrar la barra de herramientas" }));
    expect(onChange).toHaveBeenCalledWith({ showTopbar: false });
  });

  it("ofrece atajos para abrir ajustes y documentación", () => {
    renderModal();

    fireEvent.click(screen.getByRole("tab", { name: "Atajos" }));

    expect(screen.getByText("Abrir ajustes")).toBeInTheDocument();
    expect(screen.getByText("Abrir la documentación")).toBeInTheDocument();
  });

  it("restablecer exige confirmación y devuelve los valores por defecto", () => {
    const { onChange, onIdleLockChange } = renderModal({ ...DEFAULT_SETTINGS, fontSize: "large", confirmDelete: false });

    fireEvent.click(screen.getByRole("tab", { name: "Interfaz" }));
    fireEvent.click(screen.getByRole("button", { name: "Restablecer ajustes por defecto…" }));
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Confirmar restablecimiento" }));
    expect(onChange).toHaveBeenCalledWith(DEFAULT_SETTINGS);
    expect(onIdleLockChange).toHaveBeenCalledWith(15);
  });

  it("exporta e importa desde la pestaña Datos", () => {
    const { onExport, onImport } = renderModal();
    fireEvent.click(screen.getByRole("tab", { name: "Datos" }));

    fireEvent.click(screen.getByRole("button", { name: "Exportar CSV" }));
    expect(onExport).toHaveBeenCalledWith("csv");
    fireEvent.click(screen.getByRole("button", { name: "Exportar JSON" }));
    expect(onExport).toHaveBeenCalledWith("json");
    fireEvent.click(screen.getByRole("button", { name: "Importar CSV" }));
    expect(onImport).toHaveBeenCalledWith("csv");
    fireEvent.click(screen.getByRole("button", { name: "Importar JSON" }));
    expect(onImport).toHaveBeenCalledWith("json");
  });

  it("muestra el estado vacío de passkeys y permite registrar una", () => {
    const { onEnrollPasskey } = renderModal();
    fireEvent.click(screen.getByRole("tab", { name: "Seguridad" }));

    expect(
      screen.getByText("Esta bóveda todavía no tiene passkeys registradas."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Registrar passkey…" }));
    expect(onEnrollPasskey).toHaveBeenCalled();
  });

  it("lista las passkeys enroladas y permite quitarlas", () => {
    const { onRevokePasskey } = renderModal(DEFAULT_SETTINGS, vi.fn(), vi.fn(), [
      { credentialId: "abc123xyz789-long" },
    ]);
    fireEvent.click(screen.getByRole("tab", { name: "Seguridad" }));

    expect(screen.getByText("abc123xyz789…")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Quitar passkey" }));
    expect(onRevokePasskey).toHaveBeenCalledWith("abc123xyz789-long");
  });

  it("permite diagnosticar el soporte PRF", () => {
    const { onDiagnosePasskey } = renderModal();
    fireEvent.click(screen.getByRole("tab", { name: "Seguridad" }));

    fireEvent.click(screen.getByRole("button", { name: "Diagnosticar PRF…" }));
    expect(onDiagnosePasskey).toHaveBeenCalled();
  });
});