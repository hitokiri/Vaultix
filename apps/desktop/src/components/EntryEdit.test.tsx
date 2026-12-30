import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/renderWithProviders";
import * as tauri from "../lib/tauri";
import { BUILTIN_TEMPLATES } from "../data/templates";
import type { VaultEntry } from "../types";
import { EntryEdit } from "./EntryEdit";

vi.mock("../lib/tauri", async (importOriginal) => {
  const actual = await importOriginal<typeof tauri>();
  return {
    ...actual,
    azureSubscriptions: vi.fn(),
    azureVaultsList: vi.fn(),
  };
});

const entry: VaultEntry = {
  id: "e1",
  templateId: "azkv",
  title: "mi-secreto",
  tags: [],
  favorite: false,
  fields: { kvVault: "" },
  extraFields: [],
  updatedAt: "2026-12-29T00:00:00Z",
};

const SUBS = [
  { name: "Sub A", id: "sub-a", isDefault: true, state: "Enabled" },
  { name: "Sub B", id: "sub-b", isDefault: false, state: "Enabled" },
];

const VAULTS = [
  { name: "kv-uno", location: null, resourceGroup: null },
  { name: "kv-dos", location: null, resourceGroup: null },
];

function renderEdit(
  current: VaultEntry = entry,
  onAzureUpload = vi.fn().mockResolvedValue({ error: null, fields: {} }),
  onCopy = vi.fn(),
  onAzurePull = vi.fn().mockResolvedValue({ error: null, changed: [], fields: {} }),
) {
  const onSave = vi.fn();
  renderWithProviders(
    <EntryEdit
      entry={current}
      templates={BUILTIN_TEMPLATES}
      onSave={onSave}
      onCancel={vi.fn()}
      onDelete={vi.fn()}
      onAzureUpload={onAzureUpload}
      onAzurePull={onAzurePull}
      onCopy={onCopy}
    />,
  );
  return { onSave, onAzureUpload, onCopy, onAzurePull };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("EntryEdit · selectores de suscripción y Key Vault (azkv)", () => {
  it("fija el campo Key Vault y la suscripción al elegir un vault de la lista", async () => {
    vi.mocked(tauri.azureSubscriptions).mockResolvedValue(SUBS);
    vi.mocked(tauri.azureVaultsList).mockResolvedValue(VAULTS);
    const { onSave } = renderEdit();

    const combobox = await screen.findByLabelText("Key Vault de destino");
    fireEvent.focus(combobox);
    fireEvent.click(await screen.findByRole("option", { name: "kv-dos" }));

    await waitFor(() => expect(screen.getByLabelText("Key Vault")).toHaveValue("kv-dos"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          fields: expect.objectContaining({ kvVault: "kv-dos", kvSubscriptionId: "sub-a" }),
        }),
      ),
    );
  });

  it("recarga los vaults al cambiar de suscripción", async () => {
    vi.mocked(tauri.azureSubscriptions).mockResolvedValue(SUBS);
    vi.mocked(tauri.azureVaultsList).mockResolvedValue(VAULTS);
    renderEdit();

    const select = await screen.findByLabelText("Suscripción");
    fireEvent.change(select, { target: { value: "sub-b" } });

    await waitFor(() => expect(tauri.azureVaultsList).toHaveBeenCalledWith("sub-b"));
  });

  it("sube el borrador con la suscripción y el vault elegidos", async () => {
    vi.mocked(tauri.azureSubscriptions).mockResolvedValue(SUBS);
    vi.mocked(tauri.azureVaultsList).mockResolvedValue(VAULTS);
    const { onAzureUpload } = renderEdit();

    const combobox = await screen.findByLabelText("Key Vault de destino");
    fireEvent.focus(combobox);
    fireEvent.click(await screen.findByRole("option", { name: "kv-dos" }));
    fireEvent.change(screen.getByLabelText("Valor del secreto"), { target: { value: "s3cr3t" } });
    fireEvent.click(screen.getByRole("button", { name: "Subir a Azure Key Vault" }));

    await waitFor(() =>
      expect(onAzureUpload).toHaveBeenCalledWith(
        expect.objectContaining({ fields: expect.objectContaining({ kvVault: "kv-dos" }) }),
        "sub-a",
      ),
    );
  });

  it("pide vault y valor antes de subir", async () => {
    vi.mocked(tauri.azureSubscriptions).mockResolvedValue(SUBS);
    const onAzureUpload = vi.fn().mockResolvedValue(null);
    renderEdit(entry, onAzureUpload);

    fireEvent.click(screen.getByRole("button", { name: "Subir a Azure Key Vault" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "El secreto de Azure necesita el campo Key Vault y el valor.",
    );
    expect(onAzureUpload).not.toHaveBeenCalled();
  });

  it("rellena los campos con los metadatos que devuelve Azure", async () => {
    vi.mocked(tauri.azureSubscriptions).mockResolvedValue(SUBS);
    const onAzureUpload = vi.fn().mockResolvedValue({
      error: null,
      fields: {
        kvIdentifier: "https://kv.vault.azure.net/secrets/mi-secreto/v1",
        kvTags: "file-encoding: utf-8",
      },
    });
    renderEdit(entry, onAzureUpload);

    fireEvent.change(screen.getByLabelText("Key Vault"), { target: { value: "kv-uno" } });
    fireEvent.change(screen.getByLabelText("Valor del secreto"), { target: { value: "s3cr3t" } });
    fireEvent.click(screen.getByRole("button", { name: "Subir a Azure Key Vault" }));

    await waitFor(() =>
      expect(screen.getByLabelText("Identificador")).toHaveValue(
        "https://kv.vault.azure.net/secrets/mi-secreto/v1",
      ),
    );
    expect(screen.getByLabelText("Tags")).toHaveValue("file-encoding: utf-8");
  });

  it("copia el valor del secreto desde el formulario", () => {
    const { onCopy } = renderEdit({
      ...entry,
      fields: { ...entry.fields, kvValue: "s3cr3t" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Copiar Valor del secreto" }));

    expect(onCopy).toHaveBeenCalledWith("Valor del secreto", "s3cr3t");
  });

  it("actualiza el borrador cuando Azure difiere de la entrada", async () => {
    vi.mocked(tauri.azureSubscriptions).mockResolvedValue(SUBS);
    const onAzurePull = vi.fn().mockResolvedValue({
      error: null,
      changed: ["Valor del secreto"],
      fields: { kvValue: "valor-en-cloud" },
    });
    renderEdit(entry, undefined, undefined, onAzurePull);

    fireEvent.click(screen.getByRole("button", { name: "Comparar y actualizar desde Azure" }));

    await waitFor(() =>
      expect(screen.getByLabelText("Valor del secreto")).toHaveValue("valor-en-cloud"),
    );
    expect(
      screen.getByText(
        "Azure difiere de la entrada local; campos actualizados: Valor del secreto.",
      ),
    ).toBeInTheDocument();
  });

  it("avisa cuando la entrada coincide con Azure", async () => {
    vi.mocked(tauri.azureSubscriptions).mockResolvedValue(SUBS);
    const onAzurePull = vi.fn().mockResolvedValue({ error: null, changed: [], fields: {} });
    renderEdit(entry, undefined, undefined, onAzurePull);

    fireEvent.click(screen.getByRole("button", { name: "Comparar y actualizar desde Azure" }));

    await waitFor(() =>
      expect(screen.getByText("El secreto coincide con Azure.")).toBeInTheDocument(),
    );
  });

  it("no muestra los selectores en entradas que no son azkv", async () => {
    vi.mocked(tauri.azureSubscriptions).mockResolvedValue(SUBS);
    renderEdit({ ...entry, templateId: "login" });

    await waitFor(() => expect(tauri.azureSubscriptions).not.toHaveBeenCalled());
    expect(screen.queryByLabelText("Key Vault de destino")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Suscripción")).not.toBeInTheDocument();
  });
});