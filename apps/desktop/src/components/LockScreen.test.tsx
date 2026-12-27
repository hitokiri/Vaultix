import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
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
});