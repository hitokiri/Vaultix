import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/renderWithProviders";
import { AzurePanel } from "./AzurePanel";
import { BUILTIN_TEMPLATES } from "../data/templates";
import {
  azureLogin,
  azureSecretGet,
  azureSecretSet,
  azureSecretsList,
  azureStatus,
  azureSubscriptions,
  azureVaultsList,
  entryCreate,
} from "../lib/tauri";
import type {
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
    azureSubscriptions: vi.fn(),
    azureVaultsList: vi.fn(),
    azureSecretsList: vi.fn(),
    azureSecretGet: vi.fn(),
    azureSecretSet: vi.fn(),
    entryCreate: vi.fn(),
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
  { name: "token-x", enabled: true, contentType: null },
  { name: "viejo", enabled: false, contentType: null },
];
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

function renderPanel(onImported = vi.fn()) {
  renderWithProviders(<AzurePanel templates={BUILTIN_TEMPLATES} onImported={onImported} />);
  return { onImported };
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

  it("importa un secreto y crea una entrada api-key con el valor protegido", async () => {
    mockLoggedIn();
    vi.mocked(azureSecretsList).mockResolvedValue(secrets);
    vi.mocked(azureSecretGet).mockResolvedValue("valor-123");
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
        templateId: "api-key",
        tags: ["azure"],
        fields: expect.arrayContaining([
          expect.objectContaining({ key: "secret", value: "valor-123", protected: true }),
          expect.objectContaining({ key: "service", value: "kv-uno", protected: false }),
        ]),
      }),
    );
    expect(await screen.findByText("Secreto «token-x» importado.")).toBeInTheDocument();

    const disabledRow = screen.getByText("viejo").closest("li");
    expect(within(disabledRow!).getByRole("button", { name: "Importar" })).toBeDisabled();
  });

  it("importar todos salta los secretos deshabilitados", async () => {
    mockLoggedIn();
    vi.mocked(azureSecretsList).mockResolvedValue([
      { name: "a", enabled: true, contentType: null },
      { name: "b", enabled: true, contentType: null },
      { name: "c", enabled: false, contentType: null },
    ]);
    vi.mocked(azureSecretGet).mockResolvedValue("v");
    vi.mocked(entryCreate).mockResolvedValue(createdRpc);
    const { onImported } = renderPanel();

    const toggle = await screen.findByRole("button", { name: /kv-uno/ });
    const head = toggle.closest<HTMLElement>(".azure-vault-head");
    fireEvent.click(within(head!).getByRole("button", { name: "Importar todos" }));

    await waitFor(() => expect(onImported).toHaveBeenCalledWith(2));
    expect(entryCreate).toHaveBeenCalledTimes(2);
    expect(azureSecretGet).not.toHaveBeenCalledWith("kv-uno", "c", "sub-a");
  });

  it("crear un secreto llama a azureSecretSet con el vault elegido", async () => {
    mockLoggedIn();
    vi.mocked(azureSecretSet).mockResolvedValue(undefined);
    renderPanel();

    await screen.findByRole("button", { name: /kv-uno/ });
    fireEvent.change(screen.getByLabelText("Nombre del secreto"), {
      target: { value: "mi-secreto" },
    });
    fireEvent.change(screen.getByLabelText("Valor del secreto"), {
      target: { value: "s3cr3t" },
    });
    fireEvent.change(screen.getByLabelText("Key Vault de destino"), {
      target: { value: "kv-dos" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Crear secreto" }));

    await waitFor(() =>
      expect(azureSecretSet).toHaveBeenCalledWith("kv-dos", "mi-secreto", "s3cr3t", "sub-a"),
    );
    expect(
      await screen.findByText("Secreto «mi-secreto» creado en «kv-dos»."),
    ).toBeInTheDocument();
  });

  it("muestra el error cuando la lista de vaults falla", async () => {
    vi.mocked(azureStatus).mockResolvedValue(loggedIn);
    vi.mocked(azureSubscriptions).mockResolvedValue(subs);
    vi.mocked(azureVaultsList).mockRejectedValue(new Error("sin permisos"));
    renderPanel();

    expect(await screen.findByRole("alert")).toHaveTextContent("sin permisos");
  });
});