import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, RefreshCw } from "lucide-react";
import { useI18n } from "../lib/i18n";
import { getTemplate } from "../data/templates";
import { entryToWrites } from "../lib/vaultMapping";
import {
  azureLogin,
  azureSecretGet,
  azureSecretSet,
  azureSecretsList,
  azureStatus,
  azureSubscriptions,
  azureVaultsList,
  entryCreate,
  openExternalUrl,
} from "../lib/tauri";
import type {
  AzureSecretMeta,
  AzureStatus,
  AzureSubscription,
  AzureVault,
  EntryWrites,
} from "../lib/tauri";
import type { Template, VaultEntry } from "../types";

const AZURE_CLI_INSTALL_URL = "https://learn.microsoft.com/cli/azure/install-azure-cli";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Construye el payload de entrada para un secreto de Key Vault importado. */
function secretWrites(
  templates: Template[],
  vaultName: string,
  secretName: string,
  value: string,
): EntryWrites {
  const draft: VaultEntry = {
    id: "",
    templateId: "api-key",
    title: secretName,
    tags: ["azure"],
    favorite: false,
    fields: { service: vaultName, secret: value },
    extraFields: [],
    updatedAt: new Date().toISOString(),
  };
  return entryToWrites(draft, getTemplate(templates, "api-key"));
}

interface AzurePanelProps {
  templates: Template[];
  onImported: (count: number) => void;
}

interface Notice {
  tone: "error" | "info";
  text: string;
}

export function AzurePanel({ templates, onImported }: AzurePanelProps) {
  const { t } = useI18n();
  const [status, setStatus] = useState<AzureStatus | null>(null);
  const [subs, setSubs] = useState<AzureSubscription[]>([]);
  const [subId, setSubId] = useState<string | null>(null);
  const [vaults, setVaults] = useState<AzureVault[]>([]);
  const [vaultsLoading, setVaultsLoading] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [secrets, setSecrets] = useState<AzureSecretMeta[]>([]);
  const [secretsLoading, setSecretsLoading] = useState(false);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [bulkRunning, setBulkRunning] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [writeVault, setWriteVault] = useState("");
  const [writeName, setWriteName] = useState("");
  const [writeValue, setWriteValue] = useState("");
  const cancelBulk = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const next = await azureStatus();
        if (cancelled) return;
        setStatus(next);
        if (next.loggedIn) await loadAccountData();
      } catch (error) {
        if (!cancelled) setNotice({ tone: "error", text: errorMessage(error) });
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadAccountData() {
    setVaultsLoading(true);
    setExpanded(null);
    setSecrets([]);
    try {
      const list = await azureSubscriptions();
      setSubs(list);
      const selected = list.find((sub) => sub.isDefault) ?? list[0] ?? null;
      setSubId(selected?.id ?? null);
      setVaults(selected ? await azureVaultsList(selected.id) : []);
    } catch (error) {
      setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setVaultsLoading(false);
    }
  }

  async function handleLogin() {
    setBusyLabel(t("Esperando autenticación en el navegador…"));
    setNotice(null);
    try {
      const next = await azureLogin();
      setStatus(next);
      if (next.loggedIn) await loadAccountData();
      else setNotice({ tone: "info", text: t("La sesión de Azure no se completó.") });
    } catch (error) {
      setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setBusyLabel(null);
    }
  }

  async function handleRefresh() {
    setNotice(null);
    try {
      const next = await azureStatus();
      setStatus(next);
      if (next.loggedIn) await loadAccountData();
    } catch (error) {
      setNotice({ tone: "error", text: errorMessage(error) });
    }
  }

  async function changeSubscription(id: string) {
    setSubId(id);
    setExpanded(null);
    setSecrets([]);
    setVaults([]);
    setVaultsLoading(true);
    try {
      setVaults(await azureVaultsList(id));
    } catch (error) {
      setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setVaultsLoading(false);
    }
  }

  async function toggleVault(name: string) {
    if (expanded === name) {
      setExpanded(null);
      setSecrets([]);
      return;
    }
    setExpanded(name);
    setSecrets([]);
    setSecretsLoading(true);
    try {
      setSecrets(await azureSecretsList(name, subId));
    } catch (error) {
      setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setSecretsLoading(false);
    }
  }

  async function importSecret(vaultName: string, secret: AzureSecretMeta) {
    setNotice(null);
    setBusyLabel(t("Importando «{name}»…", { name: secret.name }));
    try {
      const value = await azureSecretGet(vaultName, secret.name, subId);
      await entryCreate(secretWrites(templates, vaultName, secret.name, value));
      onImported(1);
      setNotice({ tone: "info", text: t("Secreto «{name}» importado.", { name: secret.name }) });
    } catch (error) {
      setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setBusyLabel(null);
    }
  }

  async function importAll(vaultNames: string[]) {
    cancelBulk.current = false;
    setBulkRunning(true);
    setNotice(null);
    let done = 0;
    let failed = 0;
    try {
      for (const vaultName of vaultNames) {
        if (cancelBulk.current) break;
        let list = secrets;
        if (expanded !== vaultName) {
          setBusyLabel(t("Listando secretos de «{vault}»…", { vault: vaultName }));
          try {
            list = await azureSecretsList(vaultName, subId);
          } catch {
            failed += 1;
            continue;
          }
        }
        const enabled = list.filter((secret) => secret.enabled);
        for (const secret of enabled) {
          if (cancelBulk.current) break;
          setBusyLabel(
            t("Importando {vault}: {done}/{total}…", {
              vault: vaultName,
              done: done + failed,
              total: enabled.length,
            }),
          );
          try {
            const value = await azureSecretGet(vaultName, secret.name, subId);
            await entryCreate(secretWrites(templates, vaultName, secret.name, value));
            done += 1;
          } catch {
            failed += 1;
          }
        }
      }
    } finally {
      setBulkRunning(false);
      setBusyLabel(null);
    }
    if (done > 0) onImported(done);
    if (failed > 0) {
      setNotice({
        tone: "error",
        text: t("{done} secretos importados; {failed} fallaron.", { done, failed }),
      });
    } else if (done > 0) {
      setNotice({ tone: "info", text: t("{done} secretos importados.", { done }) });
    } else if (cancelBulk.current) {
      setNotice({ tone: "info", text: t("Importación cancelada.") });
    }
  }

  async function createSecret() {
    const vault = writeVault || expanded || vaults[0]?.name || "";
    const name = writeName.trim();
    if (!vault) {
      setNotice({ tone: "error", text: t("Elegí un Key Vault de destino.") });
      return;
    }
    if (!name || !writeValue) {
      setNotice({ tone: "error", text: t("El secreto necesita nombre y valor.") });
      return;
    }
    setBusyLabel(t("Creando el secreto…"));
    setNotice(null);
    try {
      await azureSecretSet(vault, name, writeValue, subId);
      setNotice({
        tone: "info",
        text: t("Secreto «{name}» creado en «{vault}».", { name, vault }),
      });
      setWriteName("");
      setWriteValue("");
    } catch (error) {
      setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setBusyLabel(null);
    }
  }

  return (
    <div className="azure-panel">
      <p className="modal-hint">
        {t(
          "Integración opcional con Azure Key Vault a través de Azure CLI. La sesión la gestiona «az»: al iniciar sesión se abre el navegador y az guarda la sesión en tu equipo; Vaultix no guarda credenciales de Azure. Los secretos importados se cifran en la bóveda abierta.",
        )}
      </p>

      {status === null ? (
        <p className="modal-hint">{t("Comprobando Azure CLI…")}</p>
      ) : !status.installed ? (
        <div className="ssh-agent-block">
          <strong>{t("Azure CLI no está instalado")}</strong>
          <p className="modal-hint">
            {t(
              "Vaultix usa «az» (Azure CLI) para la sesión y las operaciones contra Key Vault. Instalalo y volvé a abrir esta pestaña.",
            )}
          </p>
          <button
            type="button"
            className="ghost-button"
            onClick={() => void openExternalUrl(AZURE_CLI_INSTALL_URL)}
          >
            {t("Instalar Azure CLI")}
          </button>
        </div>
      ) : !status.loggedIn ? (
        <div className="ssh-agent-block">
          <strong>{t("Sin sesión de Azure")}</strong>
          <p className="modal-hint">
            {t(
              "Iniciá sesión con Azure CLI: se abrirá el navegador y az guardará la sesión en tu equipo. Vaultix no guarda credenciales de Azure.",
            )}
          </p>
          <button
            type="button"
            className="ghost-button"
            disabled={busyLabel !== null}
            onClick={() => void handleLogin()}
          >
            {busyLabel ?? t("Iniciar sesión en Azure")}
          </button>
        </div>
      ) : (
        <>
          <div className="azure-status-row">
            <span className="azure-account">
              {[status.account, status.subscription].filter(Boolean).join(" · ")}
            </span>
            <button
              type="button"
              className="ghost-button small"
              disabled={busyLabel !== null}
              onClick={() => void handleRefresh()}
            >
              <RefreshCw size={13} aria-hidden="true" />
              {t("Actualizar")}
            </button>
          </div>

          {subs.length > 1 ? (
            <label className="azure-subscription">
              <span className="edit-label">{t("Suscripción")}</span>
              <select
                className="text-input settings-select"
                value={subId ?? ""}
                disabled={busyLabel !== null || vaultsLoading}
                onChange={(event) => void changeSubscription(event.target.value)}
                aria-label={t("Suscripción")}
              >
                {subs.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name}
                    {sub.state === "Enabled" ? "" : ` (${sub.state})`}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {busyLabel !== null ? (
            <div className="azure-busy-row">
              <span>{busyLabel}</span>
              {bulkRunning ? (
                <button
                  type="button"
                  className="ghost-button small"
                  onClick={() => {
                    cancelBulk.current = true;
                  }}
                >
                  {t("Cancelar")}
                </button>
              ) : null}
            </div>
          ) : null}

          {vaultsLoading ? (
            <p className="modal-hint">{t("Cargando Key Vaults…")}</p>
          ) : vaults.length === 0 ? (
            <p className="modal-hint">
              {t("No hay Key Vaults accesibles en esta suscripción.")}
            </p>
          ) : (
            <>
              <div className="azure-actions">
                <button
                  type="button"
                  className="ghost-button"
                  disabled={busyLabel !== null}
                  onClick={() => void importAll(vaults.map((vault) => vault.name))}
                >
                  {t("Importar todos los vaults")}
                </button>
              </div>
              <ul className="azure-vault-list">
                {vaults.map((vault) => (
                  <li key={vault.name} className="azure-vault-row">
                    <div className="azure-vault-head">
                      <button
                        type="button"
                        className="azure-vault-toggle"
                        aria-expanded={expanded === vault.name}
                        onClick={() => void toggleVault(vault.name)}
                      >
                        {expanded === vault.name ? (
                          <ChevronDown size={14} aria-hidden="true" />
                        ) : (
                          <ChevronRight size={14} aria-hidden="true" />
                        )}
                        <span>{vault.name}</span>
                        {vault.location ? (
                          <span className="azure-location">{vault.location}</span>
                        ) : null}
                      </button>
                      <button
                        type="button"
                        className="ghost-button small"
                        disabled={busyLabel !== null}
                        onClick={() => void importAll([vault.name])}
                      >
                        {t("Importar todos")}
                      </button>
                    </div>
                    {expanded === vault.name ? (
                      secretsLoading ? (
                        <p className="modal-hint">{t("Cargando secretos…")}</p>
                      ) : secrets.length === 0 ? (
                        <p className="modal-hint">{t("Este Key Vault no tiene secretos.")}</p>
                      ) : (
                        <ul className="azure-secret-list">
                          {secrets.map((secret) => (
                            <li key={secret.name} className="azure-secret-row">
                              <span className="azure-secret-name" title={secret.name}>
                                {secret.name}
                              </span>
                              {secret.enabled ? null : (
                                <span className="azure-badge">{t("deshabilitado")}</span>
                              )}
                              <button
                                type="button"
                                className="ghost-button small"
                                disabled={busyLabel !== null || !secret.enabled}
                                onClick={() => void importSecret(vault.name, secret)}
                              >
                                {t("Importar")}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )
                    ) : null}
                  </li>
                ))}
              </ul>
            </>
          )}

          {vaults.length > 0 ? (
            <div className="ssh-agent-block azure-write-block">
              <strong>{t("Agregar un secreto a un Key Vault")}</strong>
              <p className="modal-hint">
                {t(
                  "Requiere permisos de escritura (p. ej. el rol «Key Vault Secrets Officer») en el vault de destino.",
                )}
              </p>
              <select
                className="text-input settings-select"
                value={writeVault || expanded || vaults[0]?.name || ""}
                disabled={busyLabel !== null}
                onChange={(event) => setWriteVault(event.target.value)}
                aria-label={t("Key Vault de destino")}
              >
                {vaults.map((vault) => (
                  <option key={vault.name} value={vault.name}>
                    {vault.name}
                  </option>
                ))}
              </select>
              <input
                className="text-input"
                type="text"
                value={writeName}
                onChange={(event) => setWriteName(event.target.value)}
                placeholder={t("Nombre del secreto")}
                aria-label={t("Nombre del secreto")}
                autoComplete="off"
                disabled={busyLabel !== null}
              />
              <input
                className="text-input"
                type="password"
                value={writeValue}
                onChange={(event) => setWriteValue(event.target.value)}
                placeholder={t("Valor del secreto")}
                aria-label={t("Valor del secreto")}
                autoComplete="off"
                disabled={busyLabel !== null}
              />
              <button
                type="button"
                className="ghost-button"
                disabled={busyLabel !== null || !writeName.trim() || !writeValue}
                onClick={() => void createSecret()}
              >
                {t("Crear secreto")}
              </button>
            </div>
          ) : null}
        </>
      )}

      {notice ? (
        <p
          className={
            notice.tone === "error" ? "azure-notice azure-notice-error" : "azure-notice azure-notice-info"
          }
          role={notice.tone === "error" ? "alert" : "status"}
        >
          {notice.text}
        </p>
      ) : null}
    </div>
  );
}