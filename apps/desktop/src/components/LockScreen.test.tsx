import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "../test/renderWithProviders";
import * as tauri from "../lib/tauri";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LockScreen } from "./LockScreen";

vi.mock("../lib/tauri", async (importOriginal) => {
  const actual = await importOriginal<typeof tauri>();
  return {
    ...actual,
    keychainAvailable: vi.fn(),
    keychainRead: vi.fn(),
    keychainStore: vi.fn(),
    keychainDelete: vi.fn(),
    recentList: vi.fn(),
    fileTrash: vi.fn(),
    pickSaveLocation: vi.fn(),
  };
});

const RECENT = [
  {
    path: "/home/hiko/coins.kdbx",
    name: "coins.kdbx",
    openedAt: "2026-12-26T10:00:00Z",
    modifiedAt: "2026-12-26T10:00:00Z",
    sizeBytes: 1234,
    exists: true,
  },
];

function mockTauri() {
  vi.mocked(tauri.recentList).mockResolvedValue(RECENT);
  vi.mocked(tauri.keychainAvailable).mockResolvedValue(true);
  vi.mocked(tauri.keychainRead).mockResolvedValue(null);
  vi.mocked(tauri.keychainStore).mockResolvedValue(undefined);
  vi.mocked(tauri.keychainDelete).mockResolvedValue(undefined);
  vi.mocked(tauri.pickSaveLocation).mockResolvedValue("/home/hiko/nuevo.kdbx");
}

function passwordInput(): HTMLInputElement {
  return screen.getByLabelText("Contraseña maestra") as HTMLInputElement;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("LockScreen · keychain del sistema", () => {
  it("no muestra el recordatorio si el keychain no está disponible", async () => {
    mockTauri();
    vi.mocked(tauri.keychainAvailable).mockResolvedValue(false);

    renderWithProviders(<LockScreen vaultName="" onUnlock={vi.fn()} onRealUnlock={vi.fn()} />);

    await waitFor(() => expect(tauri.keychainAvailable).toHaveBeenCalled());
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("muestra la versión de la app junto a la marca", async () => {
    mockTauri();

    renderWithProviders(<LockScreen vaultName="" appVersion="0.1.1" onUnlock={vi.fn()} />);

    await waitFor(() => expect(screen.getByText("v0.1.1")).toBeInTheDocument());
  });

  it("precarga la contraseña recordada y deja el check marcado", async () => {
    mockTauri();
    vi.mocked(tauri.keychainRead).mockResolvedValue("recordada123");

    renderWithProviders(<LockScreen vaultName="" onUnlock={vi.fn()} onRealUnlock={vi.fn()} />);

    await waitFor(() => expect(tauri.keychainRead).toHaveBeenCalledWith("/home/hiko/coins.kdbx"));
    expect(passwordInput().value).toBe("recordada123");
    expect(screen.getByRole("checkbox")).toBeChecked();
  });

  it("guarda la contraseña en el keychain al desbloquear con el check activo", async () => {
    mockTauri();
    vi.mocked(tauri.keychainRead).mockResolvedValue("recordada123");
    const onUnlock = vi.fn();
    const onRealUnlock = vi.fn().mockResolvedValue(null);

    renderWithProviders(<LockScreen vaultName="" onUnlock={onUnlock} onRealUnlock={onRealUnlock} />);

    await waitFor(() => expect(tauri.keychainRead).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Desbloquear" }));

    await waitFor(() =>
      expect(tauri.keychainStore).toHaveBeenCalledWith("/home/hiko/coins.kdbx", "recordada123"),
    );
    expect(onUnlock).toHaveBeenCalled();
  });

  it("elimina el recordatorio al desbloquear sin el check", async () => {
    mockTauri();
    const onRealUnlock = vi.fn().mockResolvedValue(null);

    renderWithProviders(<LockScreen vaultName="" onUnlock={vi.fn()} onRealUnlock={onRealUnlock} />);

    await waitFor(() => expect(tauri.keychainRead).toHaveBeenCalled());
    fireEvent.change(passwordInput(), { target: { value: "secreto" } });
    fireEvent.click(screen.getByRole("button", { name: "Desbloquear" }));

    await waitFor(() => expect(tauri.keychainDelete).toHaveBeenCalledWith("/home/hiko/coins.kdbx"));
    expect(tauri.keychainStore).not.toHaveBeenCalled();
    expect(onRealUnlock).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/home/hiko/coins.kdbx", password: "secreto" }),
    );
  });

  it("guarda la contraseña en el keychain al crear un archivo con el check activo", async () => {
    mockTauri();
    const onUnlock = vi.fn();
    const onRealUnlock = vi.fn().mockResolvedValue(null);

    renderWithProviders(<LockScreen vaultName="" onUnlock={onUnlock} onRealUnlock={onRealUnlock} />);

    fireEvent.click(screen.getByRole("button", { name: "Crear archivo" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Contraseña maestra"), {
      target: { value: "secreto1" },
    });
    fireEvent.change(within(dialog).getByLabelText("Confirmar contraseña"), {
      target: { value: "secreto1" },
    });
    fireEvent.click(within(dialog).getByRole("checkbox"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Crear archivo" }));

    await waitFor(() =>
      expect(tauri.keychainStore).toHaveBeenCalledWith("/home/hiko/nuevo.kdbx", "secreto1"),
    );
    expect(onRealUnlock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/home/hiko/nuevo.kdbx",
        password: "secreto1",
        create: true,
      }),
    );
    expect(onUnlock).toHaveBeenCalled();
  });

  it("no guarda en el keychain al crear un archivo sin el check", async () => {
    mockTauri();
    const onRealUnlock = vi.fn().mockResolvedValue(null);

    renderWithProviders(<LockScreen vaultName="" onUnlock={vi.fn()} onRealUnlock={onRealUnlock} />);

    fireEvent.click(screen.getByRole("button", { name: "Crear archivo" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Contraseña maestra"), {
      target: { value: "secreto1" },
    });
    fireEvent.change(within(dialog).getByLabelText("Confirmar contraseña"), {
      target: { value: "secreto1" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Crear archivo" }));

    await waitFor(() => expect(onRealUnlock).toHaveBeenCalled());
    expect(tauri.keychainStore).not.toHaveBeenCalled();
  });
});
describe("LockScreen · papelera del sistema", () => {
  it("mueve el archivo a la papelera tras confirmar y refresca los recientes", async () => {
    mockTauri();
    vi.mocked(tauri.fileTrash).mockResolvedValue(undefined);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);

    renderWithProviders(<LockScreen vaultName="" onUnlock={vi.fn()} onRealUnlock={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Buscar archivo" }));
    fireEvent.click(await screen.findByRole("button", { name: "Mover a la papelera" }));

    await waitFor(() => expect(tauri.fileTrash).toHaveBeenCalledWith("/home/hiko/coins.kdbx"));
    expect(await screen.findByText("Archivo movido a la papelera")).toBeInTheDocument();
    confirm.mockRestore();
  });

  it("no toca el archivo si se cancela la confirmación", async () => {
    mockTauri();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);

    renderWithProviders(<LockScreen vaultName="" onUnlock={vi.fn()} onRealUnlock={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Buscar archivo" }));
    fireEvent.click(await screen.findByRole("button", { name: "Mover a la papelera" }));

    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(tauri.fileTrash).not.toHaveBeenCalled();
    confirm.mockRestore();
  });
});

describe("LockScreen · YubiKey (WebAuthn/PRF)", () => {
  it("muestra el panel WebAuthn/PRF y reutiliza la ceremonia de passkey", async () => {
    mockTauri();
    const onPasskeyUnlock = vi.fn().mockResolvedValue(null);
    renderWithProviders(
      <LockScreen
        vaultName="coins.kdbx"
        onUnlock={vi.fn()}
        onRealUnlock={vi.fn().mockResolvedValue(null)}
        onPasskeyUnlock={onPasskeyUnlock}
      />,
    );
    await screen.findByText("coins.kdbx");

    fireEvent.click(screen.getByRole("tab", { name: "YubiKey" }));
    expect(screen.getByText("WebAuthn · PRF (hmac-secret)")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Desbloquear con YubiKey" }));
    await waitFor(() => expect(onPasskeyUnlock).toHaveBeenCalledWith(RECENT[0].path));
  });

  it("avisa si no hay ceremonia de passkey disponible", async () => {
    mockTauri();
    renderWithProviders(
      <LockScreen
        vaultName="coins.kdbx"
        onUnlock={vi.fn()}
        onRealUnlock={vi.fn().mockResolvedValue(null)}
      />,
    );
    await screen.findByText("coins.kdbx");

    fireEvent.click(screen.getByRole("tab", { name: "YubiKey" }));
    fireEvent.click(screen.getByRole("button", { name: "Desbloquear con YubiKey" }));
    expect(
      await screen.findByText("El desbloqueo con passkey se habilita en una fase posterior."),
    ).toBeInTheDocument();
  });
});
