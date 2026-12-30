import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { renderWithProviders } from "./test/renderWithProviders";
import { mockTotpCode } from "./lib/format";
import {
  backupSettingsGet,
  backupSettingsSet,
  customTemplatesList,
  customTemplatesSave,
  entriesList,
  entryCreate,
  entryDelete,
  entryUpdate,
  openExternalUrl,
  passkeyEnrollStart,
  passkeyList,
  passkeyRevoke,
  passkeyUnlockStart,
  pickKdbxFile,
  pickKeyfile,
  pickSaveLocation,
  recentList,
  vaultClose,
  vaultCreate,
  vaultKdfInfo,
  vaultOpen,
  vaultReload,
  wifiConnect,
} from "./lib/tauri";
import type { RecentFileRaw, RpcEntry } from "./lib/tauri";
import { PASSKEY_UNLOCK_EVENT } from "./lib/tauri";
import { listen } from "@tauri-apps/api/event";
import { checkForUpdate, installUpdate, openReleasePage, restartApp } from "./lib/updater";
import type { Update } from "./lib/updater";
import { getVersion } from "@tauri-apps/api/app";

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(() => Promise.resolve(() => {})),
}));

vi.mock("./lib/tauri", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/tauri")>();
  return {
    ...actual,
    backupSettingsGet: vi.fn(),
    backupSettingsSet: vi.fn(),
    customTemplatesList: vi.fn(),
    customTemplatesSave: vi.fn(),
    entriesList: vi.fn(),
    entryCreate: vi.fn(),
    entryDelete: vi.fn(),
    entryUpdate: vi.fn(),
    fileTrash: vi.fn(),
    openExternalUrl: vi.fn(),
    passkeyEnrollStart: vi.fn(),
    passkeyList: vi.fn().mockResolvedValue([]),
    passkeyRevoke: vi.fn(),
    passkeyUnlockStart: vi.fn(),
    pickKdbxFile: vi.fn(),
    pickKeyfile: vi.fn(),
    pickSaveLocation: vi.fn(),
    recentList: vi.fn(),
    vaultClose: vi.fn(),
    vaultCreate: vi.fn(),
    vaultKdfInfo: vi.fn(),
    vaultOpen: vi.fn(),
    vaultReload: vi.fn(),
    wifiConnect: vi.fn(),
  };
});

vi.mock("./lib/updater", () => ({
  checkForUpdate: vi.fn(),
  installUpdate: vi.fn(),
  openReleasePage: vi.fn(),
  restartApp: vi.fn(),
}));

vi.mock("@tauri-apps/api/app", () => ({ getVersion: vi.fn() }));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(() => Promise.resolve(() => {})),
}));

const RECENTS: RecentFileRaw[] = [
  {
    path: "/home/hiko/Vaults/personal.kdbx",
    name: "personal.kdbx",
    openedAt: "2026-12-22T18:30:00.000Z",
    sizeBytes: 24576,
    modifiedAt: "2026-12-22T18:28:00.000Z",
    exists: true,
  },
  {
    path: "/home/hiko/Documents/personal/share_sync/ksk.kdbx",
    name: "ksk.kdbx",
    openedAt: "2026-12-19T10:00:00.000Z",
    sizeBytes: 12288,
    modifiedAt: "2026-12-19T09:55:00.000Z",
    exists: true,
  },
];

const GITHUB_RPC: RpcEntry = {
  id: "entry-github",
  title: "GitHub",
  tags: ["trabajo", "dev"],
  favorite: true,
  templateId: "login",
  updatedAt: "2026-12-21T10:12:00.000Z",
  fields: [
    { key: "UserName", value: "hiko@example.com", protected: false },
    { key: "Password", value: "correct-horse-battery-staple", protected: true },
    { key: "URL", value: "https://github.com/login", protected: false },
    { key: "TOTP Seed", value: "JBSWY3DPEHPK3PXP", protected: true },
    { key: "Notes", value: "Cuenta principal. 2FA configurado.", protected: false },
    { key: "Email de recuperación", value: "hiko+recovery@example.com", protected: false },
    { key: "Ubicación de códigos", value: "https://github.com/settings/recovery-codes", protected: false },
  ],
};

const VISA_RPC: RpcEntry = {
  id: "entry-visa",
  title: "Visa Platinum",
  tags: ["personal", "viajes"],
  favorite: true,
  templateId: "credit-card",
  updatedAt: "2026-12-20T09:45:00.000Z",
  fields: [
    { key: "cardholder", value: "HIKO DEMO", protected: false },
    { key: "cardNumber", value: "4532015112830366", protected: true },
    { key: "cvv", value: "482", protected: true },
    { key: "Notes", value: "Tarjeta sin contacto.", protected: false },
  ],
};

const NOTE_RPC: RpcEntry = {
  id: "entry-note",
  title: "Nota de mudanza",
  tags: ["personal"],
  favorite: false,
  templateId: "secure-note",
  updatedAt: "2026-12-10T08:00:00.000Z",
  fields: [{ key: "content", value: "Lista de tareas y contactos para la mudanza.", protected: false }],
};

const ENTRIES: RpcEntry[] = [GITHUB_RPC, VISA_RPC, NOTE_RPC];

const EXTERNAL_RPC: RpcEntry = {
  id: "entry-externa",
  title: "Entrada externa",
  tags: [],
  favorite: false,
  templateId: "login",
  updatedAt: "2026-12-28T10:00:00.000Z",
  fields: [{ key: "UserName", value: "externa@example.com", protected: false }],
};

const VAULT_INFO = {
  name: "Personal",
  path: "/home/hiko/Vaults/personal.kdbx",
  entryCount: ENTRIES.length,
};

const WIFI_RPC: RpcEntry = {
  id: "entry-wifi",
  title: "Wi-Fi Oficina",
  tags: [],
  favorite: false,
  templateId: "wifi",
  updatedAt: "2026-12-25T10:00:00.000Z",
  fields: [],
};

async function unlockVault() {
  renderWithProviders(<App />);
  await screen.findByText("personal.kdbx");
  fireEvent.change(screen.getByLabelText("Contraseña maestra"), {
    target: { value: "maestra123" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Desbloquear" }));
  await screen.findByRole("heading", { name: "Todos los secretos" });
}

function emitPasskey(event: string, payload: unknown) {
  const calls = vi.mocked(listen).mock.calls.filter(([name]) => name === event);
  const call = calls[calls.length - 1];
  (call?.[1] as unknown as (e: { payload: unknown }) => void)?.({ payload });
}

function fakeUpdate() {
  return {
    version: "0.2.0",
    close: vi.fn().mockResolvedValue(undefined),
    downloadAndInstall: vi.fn(),
  };
}

describe("Vaultix desktop (Tauri real)", () => {
  beforeEach(() => {
    window.localStorage.setItem("vaultix.lang", "es");
    window.localStorage.removeItem("vaultix.theme");
    window.localStorage.removeItem("vaultix.settings");
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.removeAttribute("lang");
    vi.resetAllMocks();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    vi.mocked(recentList).mockResolvedValue(RECENTS);
    vi.mocked(customTemplatesList).mockResolvedValue([]);
    vi.mocked(customTemplatesSave).mockResolvedValue(undefined);
    vi.mocked(vaultOpen).mockResolvedValue(VAULT_INFO);
    vi.mocked(vaultCreate).mockResolvedValue(VAULT_INFO);
    vi.mocked(vaultClose).mockResolvedValue(undefined);
    vi.mocked(vaultKdfInfo).mockResolvedValue({
      algorithm: "Argon2id",
      iterations: 2,
      memoryBytes: 64 * 1024 * 1024,
      parallelism: 4,
    });
    vi.mocked(backupSettingsGet).mockResolvedValue({
      enabled: true,
      directory: "",
      maxBackups: 5,
      nameFormat: "{name}.{date}-{time}.kdbx",
    });
    vi.mocked(backupSettingsSet).mockImplementation(async (settings) => settings);
    vi.mocked(entriesList).mockResolvedValue(ENTRIES);
    vi.mocked(listen).mockImplementation(() => Promise.resolve(() => {}));
    vi.mocked(entryCreate).mockResolvedValue(WIFI_RPC);
    vi.mocked(entryDelete).mockResolvedValue(undefined);
    vi.mocked(pickKdbxFile).mockResolvedValue(null);
    vi.mocked(pickKeyfile).mockResolvedValue(null);
    vi.mocked(pickSaveLocation).mockResolvedValue("/home/hiko/Vaults/trabajo-2027.kdbx");
    vi.mocked(wifiConnect).mockResolvedValue({
      status: "connected",
      message: "Conectada a Vaultix-Home",
    });
    vi.mocked(entryUpdate).mockImplementation(async (id, writes) => ({
      id,
      title: writes.title,
      templateId: writes.templateId,
      favorite: writes.favorite,
      tags: writes.tags,
      updatedAt: "2026-12-25T12:00:00.000Z",
      fields: writes.fields,
    }));
    vi.mocked(checkForUpdate).mockResolvedValue(null);
    vi.mocked(installUpdate).mockResolvedValue(undefined);
    vi.mocked(openReleasePage).mockResolvedValue(undefined);
    vi.mocked(restartApp).mockResolvedValue(undefined);
    vi.mocked(getVersion).mockResolvedValue("9.9.9");
  });

  afterEach(() => {
    cleanup();
  });

  it("renders template-driven details and custom fields from the backend", async () => {
    await unlockVault();

    expect(screen.getByRole("heading", { name: "GitHub" })).toBeInTheDocument();
    expect(screen.getByText("Campos personalizados")).toBeInTheDocument();
    expect(screen.getByText("Email De Recuperación")).toBeInTheDocument();
    expect(screen.getByText("hiko+recovery@example.com")).toBeInTheDocument();
    expect(screen.getByText("Ubicación De Códigos")).toBeInTheDocument();
    expect(screen.getByText("https://github.com/settings/recovery-codes")).toBeInTheDocument();
    expect(screen.queryByText("correct-horse-battery-staple")).not.toBeInTheDocument();
  });

  it("reveals secret fields and TOTP values on demand", async () => {
    await unlockVault();

    fireEvent.click(screen.getByRole("button", { name: "Revelar Contraseña" }));
    expect(screen.getByText("correct-horse-battery-staple")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Revelar TOTP" }));
    expect(screen.getByText(mockTotpCode("JBSWY3DPEHPK3PXP"))).toBeInTheDocument();
  });

  it("adds a custom field from the editor and persists it in detail", async () => {
    await unlockVault();

    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fireEvent.click(screen.getByRole("button", { name: "Agregar campo" }));
    fireEvent.change(screen.getByLabelText("Nombre del campo"), {
      target: { value: "Teléfono de respaldo" },
    });
    fireEvent.change(screen.getByLabelText("Valor"), { target: { value: "555-0100" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar campo" }));

    expect(screen.getByDisplayValue("555-0100")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByText("Telefono-de-respaldo")).toBeInTheDocument();
    expect(screen.getByText("555-0100")).toBeInTheDocument();
    expect(entryUpdate).toHaveBeenCalledWith(
      "entry-github",
      expect.objectContaining({
        fields: expect.arrayContaining([
          expect.objectContaining({ key: "telefono-de-respaldo", value: "555-0100" }),
        ]),
      }),
    );
  });

  it("sugiere usuarios de otras entradas al editar una plantilla de login", async () => {
    vi.mocked(entriesList).mockResolvedValue([
      ...ENTRIES,
      {
        id: "entry-servidor",
        title: "Servidor Correo",
        tags: [],
        favorite: false,
        templateId: "login",
        updatedAt: "2026-12-25T09:00:00.000Z",
        fields: [
          { key: "UserName", value: "admin@correo.example", protected: false },
          { key: "Password", value: "otro-secreto", protected: true },
        ],
      },
    ]);
    await unlockVault();

    fireEvent.click(screen.getByRole("button", { name: "Editar" }));

    const datalist = document.getElementById("field-username-suggest");
    expect(datalist).not.toBeNull();
    const options = Array.from(datalist?.querySelectorAll("option") ?? [], (option) => option.value);
    expect(options).toContain("hiko@example.com");
    expect(options).toContain("admin@correo.example");
  });

  it("creates a new entry using a selected template", async () => {
    await unlockVault();

    fireEvent.click(screen.getByRole("button", { name: "Nueva" }));
    const dialog = screen.getByRole("dialog", { name: "Elegí una plantilla" });
    expect(within(dialog).getByRole("heading", { name: "Elegí una plantilla" })).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: /Wi-Fi/ }));
    fireEvent.change(within(dialog).getByLabelText("Título"), {
      target: { value: "Wi-Fi Oficina" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Crear entrada" }));

    expect(entryCreate).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Wi-Fi Oficina", templateId: "wifi" }),
    );
    expect(await screen.findByRole("heading", { name: "Wi-Fi Oficina" })).toBeInTheDocument();
    expect(screen.getByText("SSID")).toBeInTheDocument();
    expect(screen.getByText("Red oculta")).toBeInTheDocument();
  });

  it("searches entries and clears the filter", async () => {
    await unlockVault();

    fireEvent.change(screen.getByLabelText("Buscar en el vault"), { target: { value: "mudanza" } });
    expect(screen.getByRole("heading", { name: "Nota de mudanza" })).toBeInTheDocument();
    expect(screen.queryByText("Visa Platinum")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Buscar en el vault"), {
      target: { value: "no-existe-xyz" },
    });
    expect(screen.getByText("Sin resultados")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Limpiar búsqueda" }));
    expect(screen.getByText("Visa Platinum")).toBeInTheDocument();
  });

  it("copies a field value and shows feedback", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await unlockVault();

    fireEvent.click(screen.getByRole("button", { name: "Copiar Usuario" }));
    expect(writeText).toHaveBeenCalledWith("hiko@example.com");
    expect(await screen.findByRole("status")).toHaveTextContent("Usuario copiado");
  });

  it("creates a custom template from the template designer", async () => {
    await unlockVault();

    fireEvent.click(screen.getByRole("button", { name: /Plantillas/ }));
    expect(screen.getByRole("heading", { name: "Plantillas" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Nueva plantilla" }));
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Cuenta de inversión" } });
    fireEvent.change(screen.getByLabelText("Nombre del campo 1"), { target: { value: "Saldo" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear plantilla" }));

    const modal = screen.getByRole("dialog", { name: "Plantillas" });
    const card = within(modal).getByText("Cuenta de inversión").closest("article");
    expect(card).not.toBeNull();
    expect(within(card as HTMLElement).getByText(/1 campos · vista Formulario/)).toBeInTheDocument();
  });

  it("searches and selects database files on the lock screen", async () => {
    renderWithProviders(<App />);
    await screen.findByText("personal.kdbx");

    fireEvent.click(screen.getByRole("button", { name: "Buscar archivo" }));
    const dialog = screen.getByRole("dialog", { name: "Bases KDBX" });
    fireEvent.change(within(dialog).getByLabelText("Buscar archivos"), { target: { value: "ksk" } });

    expect(within(dialog).getByText("ksk.kdbx")).toBeInTheDocument();
    expect(within(dialog).queryByText("personal.kdbx")).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: /ksk\.kdbx/ }));
    expect(screen.getByText("/home/hiko/Documents/personal/share_sync/ksk.kdbx")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Base seleccionada: ksk.kdbx");
  });

  it("creates a new KDBX file from the lock screen", async () => {
    renderWithProviders(<App />);
    await screen.findByText("personal.kdbx");

    fireEvent.click(screen.getByRole("button", { name: "Crear archivo" }));
    const dialog = screen.getByRole("dialog", { name: "Crear archivo" });
    expect(within(dialog).queryByLabelText("Ubicación")).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Nombre del archivo"), {
      target: { value: "trabajo-2027" },
    });
    fireEvent.change(within(dialog).getByLabelText("Contraseña maestra"), {
      target: { value: "secreto123" },
    });
    fireEvent.change(within(dialog).getByLabelText("Confirmar contraseña"), {
      target: { value: "secreto123" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Crear archivo" }));

    expect(await screen.findByRole("heading", { name: "Todos los secretos" })).toBeInTheDocument();
    expect(pickSaveLocation).toHaveBeenCalledWith("trabajo-2027.kdbx");
    expect(vaultCreate).toHaveBeenCalledWith(
      "/home/hiko/Vaults/trabajo-2027.kdbx",
      "secreto123",
      undefined,
      undefined,
    );
  });

  it("unlocks the vault with the master password", async () => {
    renderWithProviders(<App />);
    await screen.findByText("personal.kdbx");

    fireEvent.change(screen.getByLabelText("Contraseña maestra"), {
      target: { value: "maestra123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Desbloquear" }));

    expect(vaultOpen).toHaveBeenCalledWith(
      "/home/hiko/Vaults/personal.kdbx",
      "maestra123",
      null,
      "auto",
    );
    expect(await screen.findByRole("heading", { name: "Todos los secretos" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "GitHub" })).toBeInTheDocument();
  });

  it("shows an error when the master password is wrong", async () => {
    vi.mocked(vaultOpen).mockRejectedValueOnce(new Error("Contraseña incorrecta"));
    renderWithProviders(<App />);
    await screen.findByText("personal.kdbx");

    fireEvent.change(screen.getByLabelText("Contraseña maestra"), { target: { value: "mala" } });
    fireEvent.click(screen.getByRole("button", { name: "Desbloquear" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Contraseña incorrecta");
    expect(screen.getByRole("heading", { name: "Abrí tu bóveda" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Todos los secretos" })).not.toBeInTheDocument();
  });

  it("runs the real passkey unlock flow from the lock screen", async () => {
    vi.mocked(passkeyUnlockStart).mockResolvedValue("http://127.0.0.1:4321/");
    renderWithProviders(<App />);
    await screen.findByText("personal.kdbx");

    fireEvent.click(screen.getByRole("tab", { name: /YubiKey/ }));
    fireEvent.click(screen.getByRole("button", { name: /Desbloquear con YubiKey/ }));
    await waitFor(() => expect(passkeyUnlockStart).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    emitPasskey(PASSKEY_UNLOCK_EVENT, { ok: false, error: "la ceremonia fue cancelada" });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "la ceremonia fue cancelada",
    );

    fireEvent.click(screen.getByRole("tab", { name: /Passkey/ }));
    fireEvent.click(screen.getByRole("button", { name: /Usar passkey del teléfono/ }));
    await waitFor(() => expect(passkeyUnlockStart).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 0));
    emitPasskey(PASSKEY_UNLOCK_EVENT, { ok: false, error: "segunda ceremonia cancelada" });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "segunda ceremonia cancelada",
    );
  });

  it("recarga la bóveda ante un cambio externo", async () => {
    await unlockVault();
    vi.mocked(vaultReload).mockResolvedValue(VAULT_INFO);
    vi.mocked(entriesList).mockResolvedValue([GITHUB_RPC, EXTERNAL_RPC, VISA_RPC, NOTE_RPC]);
    emitPasskey("vault-file-changed", { path: VAULT_INFO.path });
    expect(await screen.findByText("Entrada externa")).toBeInTheDocument();
    expect(await screen.findByRole("status")).toHaveTextContent(
      "La bóveda se recargó tras un cambio externo.",
    );
  });

  it("avisa sin recargar si el backend tiene cambios sin guardar", async () => {
    await unlockVault();
    vi.mocked(vaultReload).mockRejectedValue(
      new Error("hay cambios sin guardar en la bóveda; guardá antes de recargar"),
    );
    emitPasskey("vault-file-changed", { path: VAULT_INFO.path });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "hay cambios sin guardar en la bóveda; guardá antes de recargar",
    );
  });

  it("no recarga mientras hay una edición en curso", async () => {
    await unlockVault();
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    emitPasskey("vault-file-changed", { path: VAULT_INFO.path });
    expect(vaultReload).not.toHaveBeenCalled();
    expect(await screen.findByRole("status")).toHaveTextContent(
      "El archivo cambió externamente, pero hay una edición en curso; terminá para recargar.",
    );
  });

  it("abre el menú contextual de una entrada y copia la contraseña", async () => {
    await unlockVault();
    const list = screen.getByRole("region", { name: "Lista de entradas" });
    fireEvent.contextMenu(within(list).getByText("GitHub"));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Copiar la contraseña" }));
    await waitFor(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        "correct-horse-battery-staple",
      ),
    );
  });

  it("editar desde el menú contextual abre el editor de la entrada", async () => {
    await unlockVault();
    const list = screen.getByRole("region", { name: "Lista de entradas" });
    fireEvent.contextMenu(within(list).getByText("GitHub"));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Editar" }));
    expect(await screen.findByRole("button", { name: "Guardar cambios" })).toBeInTheDocument();
  });

  it("eliminar desde el menú contextual pide confirmación", async () => {
    await unlockVault();
    const list = screen.getByRole("region", { name: "Lista de entradas" });
    fireEvent.contextMenu(within(list).getByText("GitHub"));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Eliminar" }));
    expect(
      await screen.findByRole("heading", { name: "Mover a la papelera" }),
    ).toBeInTheDocument();
  });

  it("unlocks the vault with a passkey", async () => {
    vi.mocked(passkeyUnlockStart).mockResolvedValue("http://127.0.0.1:4321/");
    renderWithProviders(<App />);
    await screen.findByText("personal.kdbx");

    fireEvent.click(screen.getByRole("tab", { name: /Passkey/ }));
    fireEvent.click(screen.getByRole("button", { name: /Usar passkey del teléfono/ }));
    await waitFor(() => expect(passkeyUnlockStart).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    emitPasskey(PASSKEY_UNLOCK_EVENT, { ok: true, vaultName: "Personal" });

    expect(await screen.findByRole("heading", { name: "Todos los secretos" })).toBeInTheDocument();
  });

  it("locks and unlocks the vault", async () => {
    await unlockVault();

    fireEvent.click(screen.getByRole("button", { name: "Bloquear" }));
    expect(vaultClose).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("personal.kdbx")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Personal" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Desbloquear" }));
    expect(await screen.findByRole("heading", { name: "Todos los secretos" })).toBeInTheDocument();
  });

  it("shows the update banner and installs the update", async () => {
    const update = fakeUpdate();
    vi.mocked(checkForUpdate).mockResolvedValue(update as unknown as Update);
    await unlockVault();

    expect(await screen.findByText("Vaultix 0.2.0 está disponible")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Descargar y reiniciar" }));

    expect(installUpdate).toHaveBeenCalledWith(update, expect.any(Function));
    expect(await screen.findByText(/Instalando/)).toBeInTheDocument();
    expect(restartApp).toHaveBeenCalledTimes(1);
  });

  it("dismisses the update banner for the session", async () => {
    const update = fakeUpdate();
    vi.mocked(checkForUpdate).mockResolvedValue(update as unknown as Update);
    await unlockVault();

    expect(await screen.findByText(/está disponible/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Después" }));

    expect(screen.queryByText(/está disponible/)).not.toBeInTheDocument();
    expect(update.close).toHaveBeenCalledTimes(1);
  });

  it("muestra la versión y busca actualizaciones manualmente", async () => {
    await unlockVault();

    expect(screen.getByText("v9.9.9", { exact: false })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Buscar actualizaciones" }));

    expect(await screen.findByRole("status")).toHaveTextContent("No hay versiones nuevas por ahora");
    expect(checkForUpdate).toHaveBeenCalledTimes(2);
  });

  it("muestra el banner cuando la búsqueda manual encuentra una versión nueva", async () => {
    vi.mocked(checkForUpdate).mockResolvedValueOnce(null).mockResolvedValue(fakeUpdate() as unknown as Update);
    await unlockVault();

    expect(screen.queryByText(/está disponible/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Buscar actualizaciones" }));

    expect(await screen.findByText("Vaultix 0.2.0 está disponible")).toBeInTheDocument();
  });

  it("cambia la plantilla de la entrada desde el editor y la persiste", async () => {
    await unlockVault();

    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fireEvent.change(await screen.findByLabelText("Plantilla"), { target: { value: "wifi" } });
    expect(await screen.findByText("SSID")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(entryUpdate).toHaveBeenCalledWith(
      "entry-github",
      expect.objectContaining({ templateId: "wifi" }),
    );
    expect(await screen.findByRole("button", { name: "Editar" })).toBeInTheDocument();
  });

  it("cambia la plantilla en vivo al agregar un campo personalizado característico", async () => {
    await unlockVault();

    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fireEvent.click(screen.getByRole("button", { name: "Agregar campo" }));
    fireEvent.change(await screen.findByLabelText("Nombre del campo"), { target: { value: "SSID" } });
    const addButtons = screen.getAllByRole("button", { name: "Agregar campo" });
    fireEvent.click(addButtons[addButtons.length - 1]);

    expect(await screen.findByLabelText("Plantilla")).toHaveValue("wifi");
    expect(await screen.findByLabelText("SSID")).toBeInTheDocument();
  });

  it("genera una contraseña segura desde el editor", async () => {
    await unlockVault();

    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fireEvent.click(screen.getByRole("button", { name: "Generar Contraseña" }));

    const input = screen.getByLabelText("Contraseña") as HTMLInputElement;
    expect(input.value).toHaveLength(24);
    for (const char of "0O1lI") {
      expect(input.value).not.toContain(char);
    }
  });

  it("falls back to the manual download page when the update fails", async () => {
    vi.mocked(checkForUpdate).mockResolvedValue(fakeUpdate() as unknown as Update);
    vi.mocked(installUpdate).mockRejectedValueOnce(new Error("Sin conexión"));
    await unlockVault();

    fireEvent.click(await screen.findByRole("button", { name: "Descargar y reiniciar" }));

    expect(await screen.findByText("No se pudo instalar la actualización")).toBeInTheDocument();
    expect(screen.getByText("Sin conexión")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Abrir descargas" }));
    expect(openReleasePage).toHaveBeenCalledTimes(1);
  });

  it("alterna el tema oscuro desde la barra superior", async () => {
    await unlockVault();

    fireEvent.click(screen.getByRole("button", { name: "Tema" }));

    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem("vaultix.theme")).toBe("dark");
  });

  it("alterna el idioma a inglés desde la barra superior", async () => {
    await unlockVault();

    fireEvent.click(screen.getByRole("button", { name: "Idioma" }));

    expect(document.documentElement.lang).toBe("en");
    expect(await screen.findByRole("heading", { name: "All secrets" })).toBeInTheDocument();
    expect(window.localStorage.getItem("vaultix.lang")).toBe("en");
  });

  it("abre la pantalla de ajustes desde la barra superior", async () => {
    await unlockVault();

    fireEvent.click(screen.getByRole("button", { name: "Ajustes" }));

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "General" })).toBeInTheDocument();
    expect(await screen.findByText("Argon2id")).toBeInTheDocument();
  });

  it("copia la URL al hacer doble clic en una entrada cuando está configurado", async () => {
    window.localStorage.setItem(
      "vaultix.settings",
      JSON.stringify({
        fontSize: "medium",
        confirmDelete: true,
        doubleClickAction: "copyUrl",
        shortcuts: { focusSearch: "mod+k", lockVault: "mod+shift+l" },
      }),
    );
    await unlockVault();

    const [githubEntry] = screen.getAllByText("GitHub");
    fireEvent.doubleClick(githubEntry);

    expect(await screen.findByText(/copiado/)).toBeInTheDocument();
  });

  it("pide confirmación antes de eliminar una entrada y cancelar la conserva", async () => {
    await unlockVault();
    await screen.findByText("GitHub", { selector: ".entry-title" });

    fireEvent.keyDown(window, { key: "Backspace", ctrlKey: true, shiftKey: true });

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("GitHub");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(entryDelete).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "GitHub" })).toBeInTheDocument();
  });

  it("mueve la entrada a la papelera al aceptar la confirmación", async () => {
    await unlockVault();
    await screen.findByText("GitHub", { selector: ".entry-title" });

    fireEvent.keyDown(window, { key: "Backspace", ctrlKey: true, shiftKey: true });

    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Mover" }));

    await waitFor(() => expect(entryDelete).toHaveBeenCalledWith(expect.any(String), false));
    expect(await screen.findByText("Entrada movida a la papelera.")).toBeInTheDocument();
  });

  it("borra definitivamente desde el formulario de edición", async () => {
    await unlockVault();

    fireEvent.click(await screen.findByRole("button", { name: "Editar" }));
    fireEvent.click(screen.getByRole("button", { name: "Eliminar entrada" }));

    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Eliminar" }));

    await waitFor(() => expect(entryDelete).toHaveBeenCalledWith(expect.any(String), true));
  });

  it("elimina de inmediato cuando la confirmación está desactivada", async () => {
    window.localStorage.setItem("vaultix.settings", JSON.stringify({ confirmDelete: false }));
    await unlockVault();
    await screen.findByText("GitHub", { selector: ".entry-title" });

    fireEvent.keyDown(window, { key: "Backspace", ctrlKey: true, shiftKey: true });

    await waitFor(() => expect(entryDelete).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("etiqueta los botones del toolbar cuando el estilo lo pide", async () => {
    window.localStorage.setItem(
      "vaultix.settings",
      JSON.stringify({ toolbarButtonStyle: "icons-text" }),
    );
    await unlockVault();

    expect(document.querySelectorAll(".topbar-actions .toolbar-label")).toHaveLength(4);
  });

  it("por defecto el toolbar muestra solo iconos", async () => {
    await unlockVault();

    expect(document.querySelectorAll(".topbar-actions .toolbar-label")).toHaveLength(0);
  });
});

