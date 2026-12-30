import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/renderWithProviders";
import { AzurePanel } from "./AzurePanel";
import { BUILTIN_TEMPLATES } from "../data/templates";
import type { VaultEntry } from "../types";
import {
  azureLogin,
  azureLogout,
  azureSecretGet,

  azureSecretsList,
  azureStatus,
  azureSubscriptions,
  azureVaultsList,
  entryCreate,
  entryUpdate,
} from "../lib/tauri";
import type {
  AzureSecretDetail,
  AzureSecretMeta,
  AzureStatus,
  AzureSubscription,
  AzureVault,
  RpcEntry,
} from "../lib/tauri";

vi.mock("../lib/tauri", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/tauri")>();
  return {
    ...actual,
    azureStatus: vi.fn(),
    azureLogin: vi.fn(),
    azureLogout: vi.fn(),
    azureSubscriptions: vi.fn(),
    azureVaultsList: vi.fn(),
    azureSecretsList: vi.fn(),
    azureSecretGet: vi.fn(),

    entryCreate: vi.fn(),
    entryUpdate: vi.fn(),
  };
});

const loggedIn: AzureStatus = {
  installed: true,
  loggedIn: true,
  account: "usuario@ejemplo.com",
  subscription: "Sub A",
  tenant: "tenant-1",
};
const notLoggedIn: AzureStatus = {
  ...loggedIn,
  loggedIn: false,
  account: null,
  subscription: null,
};
const notInstalled: AzureStatus = {
  installed: false,
  loggedIn: false,
  account: null,
  subscription: null,
  tenant: null,
};

const subs: AzureSubscription[] = [
  { name: "Sub A", id: "sub-a", isDefault: true, state: "Enabled" },
  { name: "Sub B", id: "sub-b", isDefault: false, state: "Enabled" },
];
const vaults: AzureVault[] = [
  { name: "kv-uno", location: "westeurope", resourceGroup: "rg-1" },
  { name: "kv-dos", location: null, resourceGroup: null },
];
const secrets: AzureSecretMeta[] = [
  { name: "token-x", enabled: true, contentType: null, tags: {}, updated: null, secretId: null },
  { name: "viejo", enabled: false, contentType: null, tags: {}, updated: null, secretId: null },
];
const detail: AzureSecretDetail = {
  value: "valor-123",
  tags: {},
  contentType: null,
  created: null,
  updated: null,
  activationAt: null,
  expiresAt: null,
  identifier: null,
};
const createdRpc: RpcEntry = {
  id: "entry-1",
  title: "token-x",
  tags: ["azure"],
  favorite: false,
  templateId: "api-key",
  updatedAt: null,
  fields: [],
};

function mockLoggedIn() {
  vi.mocked(azureStatus).mockResolvedValue(loggedIn);
  vi.mocked(azureSubscriptions).mockResolvedValue(subs);
  vi.mocked(azureVaultsList).mockResolvedValue(vaults);
}

function renderPanel(
  onImported = vi.fn(),
  onUpdated = vi.fn(),
  entries: VaultEntry[] = [],
) {
  renderWithProviders(
    <AzurePanel
      templates={BUILTIN_TEMPLATES}
      entries={entries}
      onImported={onImported}
      onUpdated={onUpdated}
    />,
  );
  return { onImported, onUpdated };
}

beforeEach(() => {
  vi.resetAllMocks();
  window.localStorage.setItem("vaultix.lang", "es");
  window.localStorage.removeItem("vaultix.theme");
});

afterEach(() => {
  cleanup();
});

describe("AzurePanel", () => {
  it("avisa cuando Azure CLI no está instalado", async () => {
    vi.mocked(azureStatus).mockResolvedValue(notInstalled);
    renderPanel();

    expect(await screen.findByText("Azure CLI no está instalado")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Instalar Azure CLI" })).toBeInTheDocument();
  });

  it("pide iniciar sesión y carga los vaults de la suscripción default", async () => {
    vi.mocked(azureStatus).mockResolvedValue(notLoggedIn);
    vi.mocked(azureLogin).mockResolvedValue(loggedIn);
    vi.mocked(azureSubscriptions).mockResolvedValue(subs);
    vi.mocked(azureVaultsList).mockResolvedValue(vaults);
    renderPanel();

    fireEvent.click(await screen.findByRole("button", { name: "Iniciar sesión en Azure" }));

    expect(await screen.findByRole("button", { name: /kv-uno/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /kv-dos/ })).toBeInTheDocument();
    expect(azureVaultsList).toHaveBeenCalledWith("sub-a");
  });

  it("importa un secreto y crea una entrada azkv con el valor protegido", async () => {
    mockLoggedIn();
    vi.mocked(azureSecretsList).mockResolvedValue(secrets);
    vi.mocked(azureSecretGet).mockResolvedValue(detail);
    vi.mocked(entryCreate).mockResolvedValue(createdRpc);
    const { onImported } = renderPanel();

    fireEvent.click(await screen.findByRole("button", { name: /kv-uno/ }));
    expect(await screen.findByText("token-x")).toBeInTheDocument();
    expect(azureSecretsList).toHaveBeenCalledWith("kv-uno", "sub-a");

    const enabledRow = screen.getByText("token-x").closest("li");
    fireEvent.click(within(enabledRow!).getByRole("button", { name: "Importar" }));

    await waitFor(() => expect(onImported).toHaveBeenCalledWith(1));
    expect(azureSecretGet).toHaveBeenCalledWith("kv-uno", "token-x", "sub-a");
    expect(entryCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "token-x",
        templateId: "azkv",
        tags: ["azure"],
        fields: expect.arrayContaining([
          expect.objectContaining({ key: "kvValue", value: "valor-123", protected: true }),
          expect.objectContaining({ key: "kvVault", value: "kv-uno", protected: false }),
        ]),
      }),
    );
    expect(await screen.findByText("Secreto «token-x» importado.")).toBeInTheDocument();

    const disabledRow = screen.getByText("viejo").closest("li");
    expect(within(disabledRow!).getByRole("button", { name: "Importar" })).toBeDisabled();
  });

  it("importa las etiquetas del KV como tags y campo de la entrada", async () => {
    mockLoggedIn();
    vi.mocked(azureSecretsList).mockResolvedValue(secrets);
    vi.mocked(azureSecretGet).mockResolvedValue({ ...detail, tags: { env: "prod", owner: "" } });
    vi.mocked(entryCreate).mockResolvedValue(createdRpc);
    const { onImported } = renderPanel();

    fireEvent.click(await screen.findByRole("button", { name: /kv-uno/ }));
    expect(await screen.findByText("token-x")).toBeInTheDocument();
    const enabledRow = screen.getByText("token-x").closest("li");
    fireEvent.click(within(enabledRow!).getByRole("button", { name: "Importar" }));

    await waitFor(() => expect(onImported).toHaveBeenCalledWith(1));
    expect(entryCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        tags: ["azure", "env: prod", "owner"],
        fields: expect.arrayContaining([
          expect.objectContaining({ key: "kvTags", value: "env: prod\nowner", protected: false }),
        ]),
      }),
    );
  });

  it("importar todos salta los secretos deshabilitados", async () => {
    mockLoggedIn();
    vi.mocked(azureSecretsList).mockResolvedValue([
      { name: "a", enabled: true, contentType: null, tags: {}, updated: null, secretId: null },
      { name: "b", enabled: true, contentType: null, tags: {}, updated: null, secretId: null },
      { name: "c", enabled: false, contentType: null, tags: {}, updated: null, secretId: null },
    ]);
    vi.mocked(azureSecretGet).mockResolvedValue(detail);
    vi.mocked(entryCreate).mockResolvedValue(createdRpc);
    const { onImported } = renderPanel();

    const toggle = await screen.findByRole("button", { name: /kv-uno/ });
    const head = toggle.closest<HTMLElement>(".azure-vault-head");
    fireEvent.click(within(head!).getByRole("button", { name: "Importar todos" }));

    await waitFor(() => expect(onImported).toHaveBeenCalledWith(2));
    expect(entryCreate).toHaveBeenCalledTimes(2);
    expect(azureSecretGet).not.toHaveBeenCalledWith("kv-uno", "c", "sub-a");
  });



  it("muestra el error cuando la lista de vaults falla", async () => {
    vi.mocked(azureStatus).mockResolvedValue(loggedIn);
    vi.mocked(azureSubscriptions).mockResolvedValue(subs);
    vi.mocked(azureVaultsList).mockRejectedValue(new Error("sin permisos"));
    renderPanel();

    expect(await screen.findByRole("alert")).toHaveTextContent("sin permisos");
  });

  it("filtra vaults y secretos con el buscador", async () => {
    mockLoggedIn();
    vi.mocked(azureSecretsList).mockResolvedValue(secrets);
    renderPanel();

    await screen.findByRole("button", { name: /kv-uno/ });
    const box = screen.getByRole("textbox", { name: "Buscar vaults y secretos…" });

    fireEvent.click(screen.getByRole("button", { name: /kv-uno/ }));
    expect(await screen.findByText("token-x")).toBeInTheDocument();

    fireEvent.change(box, { target: { value: "viejo" } });
    expect(screen.getByText("viejo")).toBeInTheDocument();
    expect(screen.queryByText("token-x")).not.toBeInTheDocument();

    fireEvent.change(box, { target: { value: "dos" } });
    expect(screen.getByRole("button", { name: /kv-dos/ })).toBeInTheDocument();
    expect(screen.getByText("Ningún secreto coincide con la búsqueda.")).toBeInTheDocument();
    expect(screen.queryByText("viejo")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Limpiar búsqueda" }));
    expect(screen.getByRole("button", { name: /kv-uno/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /kv-dos/ })).toBeInTheDocument();
    expect(screen.getByText("token-x")).toBeInTheDocument();
  });

  it("ofrece actualizar cuando el secreto ya está importado", async () => {
    mockLoggedIn();
    vi.mocked(azureSecretsList).mockResolvedValue(secrets);
    vi.mocked(azureSecretGet).mockResolvedValue({ ...detail, value: "valor-nuevo" });
    vi.mocked(entryUpdate).mockResolvedValue(createdRpc);
    const importedEntry: VaultEntry = {
      id: "entry-9",
      templateId: "azkv",
      title: "token-x",
      tags: ["azure"],
      favorite: false,
      fields: { kvValue: "valor-viejo", kvVault: "kv-uno" },
      extraFields: [],
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    const { onUpdated } = renderPanel(vi.fn(), vi.fn(), [importedEntry]);

    fireEvent.click(await screen.findByRole("button", { name: /kv-uno/ }));
    expect(await screen.findByText("token-x")).toBeInTheDocument();
    expect(screen.getByText("importado")).toBeInTheDocument();

    const row = screen.getByText("token-x").closest("li");
    fireEvent.click(within(row!).getByRole("button", { name: "Actualizar en la app" }));

    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(1));
    expect(entryUpdate).toHaveBeenCalledWith(
      "entry-9",
      expect.objectContaining({
        title: "token-x",
        templateId: "azkv",
        fields: expect.arrayContaining([
          expect.objectContaining({ key: "kvValue", value: "valor-nuevo", protected: true }),
        ]),
      }),
    );
    expect(
      await screen.findByText("Secreto «token-x» actualizado en la app."),
    ).toBeInTheDocument();
  });

  it("importar todos actualiza las entradas ya importadas en vez de duplicar", async () => {
    mockLoggedIn();
    vi.mocked(azureSecretsList).mockResolvedValue([
      { name: "a", enabled: true, contentType: null, tags: {}, updated: null, secretId: null },
    ]);
    vi.mocked(azureSecretGet).mockResolvedValue(detail);
    vi.mocked(entryUpdate).mockResolvedValue(createdRpc);
    const importedEntry: VaultEntry = {
      id: "entry-5",
      templateId: "azkv",
      title: "a",
      tags: ["azure"],
      favorite: false,
      fields: { kvValue: "v", kvVault: "kv-uno" },
      extraFields: [],
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    const { onImported, onUpdated } = renderPanel(vi.fn(), vi.fn(), [importedEntry]);

    const toggle = await screen.findByRole("button", { name: /kv-uno/ });
    const head = toggle.closest<HTMLElement>(".azure-vault-head");
    fireEvent.click(within(head!).getByRole("button", { name: "Importar todos" }));

    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(1));
    expect(entryCreate).not.toHaveBeenCalled();
    expect(entryUpdate).toHaveBeenCalledWith("entry-5", expect.objectContaining({ title: "a" }));
    expect(await screen.findByText("1 secretos actualizados.")).toBeInTheDocument();
  });

  it("cerrar la sesión permite iniciar con otra cuenta", async () => {
    mockLoggedIn();
    vi.mocked(azureLogout).mockResolvedValue(notLoggedIn);
    renderPanel();

    await screen.findByRole("button", { name: /kv-uno/ });
    fireEvent.click(screen.getByRole("button", { name: "Cambiar cuenta" }));

    expect(azureLogout).toHaveBeenCalled();
    expect(
      await screen.findByRole("button", { name: "Iniciar sesión en Azure" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /kv-uno/ })).not.toBeInTheDocument();
    expect(
      await screen.findByText(
        "Sesión de Azure cerrada. Iniciá sesión con la cuenta que quieras.",
      ),
    ).toBeInTheDocument();
  });

  it("muestra todos los secretos cuando la consulta coincide con el nombre del vault", async () => {
    mockLoggedIn();
    vi.mocked(azureSecretsList).mockResolvedValue(secrets);
    renderPanel();

    fireEvent.click(await screen.findByRole("button", { name: /kv-uno/ }));
    expect(await screen.findByText("token-x")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("textbox", { name: "Buscar vaults y secretos…" }), {
      target: { value: "uno" },
    });

    expect(screen.getByText("token-x")).toBeInTheDocument();
    expect(screen.getByText("viejo")).toBeInTheDocument();
    expect(
      screen.queryByText("Ningún secreto coincide con la búsqueda."),
    ).not.toBeInTheDocument();
  });

  it("filtra dentro del vault expandido con el filtro local", async () => {
    mockLoggedIn();
    vi.mocked(azureSecretsList).mockResolvedValue([
      { name: "alpha-1", enabled: true, contentType: null, tags: {}, updated: null, secretId: null },
      { name: "alpha-2", enabled: true, contentType: null, tags: {}, updated: null, secretId: null },
      { name: "beta-1", enabled: true, contentType: null, tags: {}, updated: null, secretId: null },
    ]);
    renderPanel();

    fireEvent.click(await screen.findByRole("button", { name: /kv-uno/ }));
    expect(await screen.findByText("alpha-1")).toBeInTheDocument();

    const local = screen.getByRole("textbox", { name: "Filtrar secretos cargados…" });
    fireEvent.change(local, { target: { value: "alpha" } });

    expect(screen.getAllByText("alpha-1").length).toBeGreaterThan(0);
    expect(screen.getAllByText("alpha-2").length).toBeGreaterThan(0);
    expect(screen.queryByText("beta-1")).not.toBeInTheDocument();
    expect(screen.getByText("2/3")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Limpiar búsqueda" }));
    expect(screen.getByText("beta-1")).toBeInTheDocument();
    expect(local).toHaveValue("");
  });

  it("muestra sugerencias al filtrar secretos cargados", async () => {
    mockLoggedIn();
    vi.mocked(azureSecretsList).mockResolvedValue([
      { name: "test-alpha", enabled: true, contentType: null, tags: {}, updated: null, secretId: null },
      { name: "test-beta", enabled: true, contentType: null, tags: {}, updated: null, secretId: null },
      { name: "otro", enabled: true, contentType: null, tags: {}, updated: null, secretId: null },
    ]);
    renderPanel();

    fireEvent.click(await screen.findByRole("button", { name: /kv-uno/ }));
    const filter = await screen.findByRole("textbox", { name: "Filtrar secretos cargados…" });
    fireEvent.change(filter, { target: { value: "test" } });
    expect(screen.getAllByRole("option", { name: /test-/ })).toHaveLength(2);
    fireEvent.click(screen.getByRole("option", { name: "test-beta" }));
    expect(filter).toHaveValue("test-beta");
    expect(screen.queryByText("test-alpha")).not.toBeInTheDocument();
  });

  it("la búsqueda profunda lista secretos de todos los vaults y usa la caché", async () => {
    mockLoggedIn();
    vi.mocked(azureSecretsList).mockImplementation(async (vault: string) =>
      vault === "kv-uno"
        ? [{ name: "token-x", enabled: true, contentType: null, tags: {}, updated: null, secretId: null }]
        : [{ name: "otp-y", enabled: true, contentType: null, tags: {}, updated: null, secretId: null }],
    );
    renderPanel();

    await screen.findByRole("button", { name: /kv-uno/ });
    fireEvent.change(screen.getByRole("textbox", { name: "Buscar vaults y secretos…" }), {
      target: { value: "otp" },
    });

    expect(screen.getByText("Ningún Key Vault coincide con la búsqueda.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Buscar secretos en todos los vaults" }));

    expect(await screen.findByText("1 coincidencias en 1 vaults.")).toBeInTheDocument();
    expect(azureSecretsList).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: /kv-uno/ })).not.toBeInTheDocument();
    const kvDos = screen.getByRole("button", { name: /kv-dos/ });
    expect(within(kvDos.closest("li")!).getByText("1 coincidencia")).toBeInTheDocument();

    fireEvent.click(kvDos);
    expect(await screen.findByText("otp-y")).toBeInTheDocument();
    expect(azureSecretsList).toHaveBeenCalledTimes(2);
  });
});