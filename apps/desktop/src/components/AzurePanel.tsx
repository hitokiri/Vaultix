import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, LogOut, RefreshCw, Search, X } from "lucide-react";
import { useI18n } from "../lib/i18n";
import { getTemplate } from "../data/templates";
import { entryToWrites } from "../lib/vaultMapping";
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
  openExternalUrl,
} from "../lib/tauri";
import type {
  AzureSecretDetail,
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

/** Formatea las etiquetas del KV como texto multilínea «nombre: valor». */
function formatKvTags(tags: Record<string, string>): string {
  return Object.entries(tags)
    .map(([name, value]) => (value ? `${name}: ${value}` : name))
    .join("\n");
}

/** Etiquetas del KV como tags de la entrada (además del campo visible). */
function kvTagList(tags: Record<string, string>): string[] {
  return Object.entries(tags).map(([name, value]) => (value ? `${name}: ${value}` : name));
}

/** Construye el payload de entrada (plantilla azkv) para un secreto de Key Vault. */
function secretWrites(
  templates: Template[],
  vaultName: string,
  secretName: string,
  detail: AzureSecretDetail,
): EntryWrites {
  const fields: Record<string, string> = { kvValue: detail.value, kvVault: vaultName };
  if (detail.identifier) fields.kvIdentifier = detail.identifier;
  if (detail.contentType) fields.kvContentType = detail.contentType;
  const tagText = formatKvTags(detail.tags);
  if (tagText) fields.kvTags = tagText;
  if (detail.created) fields.kvCreated = detail.created;
  if (detail.updated) fields.kvUpdated = detail.updated;
  if (detail.activationAt) fields.kvActivationAt = detail.activationAt;
  if (detail.expiresAt) fields.kvExpiresAt = detail.expiresAt;
  const draft: VaultEntry = {
    id: "",
    templateId: "azkv",
    title: secretName,
    tags: [...new Set(["azure", ...kvTagList(detail.tags)])],
    favorite: false,
    fields,
    extraFields: [],
    updatedAt: new Date().toISOString(),
  };
  return entryToWrites(draft, getTemplate(templates, "azkv"));
}

interface AzurePanelProps {
  templates: Template[];
  entries: VaultEntry[];
  onImported: (count: number) => void;
  onUpdated: (count: number) => void;
}

interface Notice {
  tone: "error" | "info";
  text: string;
}

export function AzurePanel({ templates, entries, onImported, onUpdated }: AzurePanelProps) {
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

  const [search, setSearch] = useState("");
  const [secretCache, setSecretCache] = useState<Record<string, AzureSecretMeta[]>>({});
  const [secretFilter, setSecretFilter] = useState("");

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
    setSecretCache({});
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

  async function handleLogout() {
    setBusyLabel(t("Cerrando la sesión de Azure…"));
    setNotice(null);
    try {
      const next = await azureLogout();
      setStatus(next);
      if (next.loggedIn) {
        setNotice({ tone: "info", text: t("La sesión de Azure no se cerró.") });
        return;
      }
      setSubs([]);
      setSubId(null);
      setVaults([]);
      setExpanded(null);
      setSecrets([]);
      setSecretCache({});
      setSearch("");
      setNotice({
        tone: "info",
        text: t("Sesión de Azure cerrada. Iniciá sesión con la cuenta que quieras."),
      });
    } catch (error) {
      setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setBusyLabel(null);
    }
  }

  async function changeSubscription(id: string) {
    setSubId(id);
    setExpanded(null);
    setSecrets([]);
    setVaults([]);
    setSecretCache({});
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
    setSecretFilter("");
    if (expanded === name) {
      setExpanded(null);
      setSecrets([]);
      return;
    }
    setExpanded(name);
    const cached = secretCache[name];
    if (cached) {
      setSecrets(cached);
      return;
    }
    setSecrets([]);
    setSecretsLoading(true);
    try {
      const list = await azureSecretsList(name, subId);
      setSecrets(list);
      setSecretCache((prev) => ({ ...prev, [name]: list }));
    } catch (error) {
      setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setSecretsLoading(false);
    }
  }

  /** Entrada ya importada de este secreto (azkv nuevo o api-key legado). */
  function importedEntryFor(vaultName: string, secretName: string): VaultEntry | undefined {
    return entries.find(
      (entry) =>
        entry.title === secretName &&
        entry.tags.includes("azure") &&
        (entry.fields.kvVault === vaultName || entry.fields.service === vaultName),
    );
  }

  async function importSecret(vaultName: string, secret: AzureSecretMeta) {
    setNotice(null);
    setBusyLabel(t("Importando «{name}»…", { name: secret.name }));
    try {
      const detail = await azureSecretGet(vaultName, secret.name, subId);
      await entryCreate(secretWrites(templates, vaultName, secret.name, detail));
      onImported(1);
      setNotice({ tone: "info", text: t("Secreto «{name}» importado.", { name: secret.name }) });
    } catch (error) {
      setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setBusyLabel(null);
    }
  }

  async function updateSecret(vaultName: string, secret: AzureSecretMeta) {
    const entry = importedEntryFor(vaultName, secret.name);
    if (!entry) return;
    setNotice(null);
    setBusyLabel(t("Actualizando «{name}»…", { name: secret.name }));
    try {
      const detail = await azureSecretGet(vaultName, secret.name, subId);
      await entryUpdate(entry.id, secretWrites(templates, vaultName, secret.name, detail));
      onUpdated(1);
      setNotice({
        tone: "info",
        text: t("Secreto «{name}» actualizado en la app.", { name: secret.name }),
      });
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
    let updated = 0;
    let failed = 0;
    try {
      for (const vaultName of vaultNames) {
        if (cancelBulk.current) break;
        let list = secrets;
        if (expanded !== vaultName) {
          const cached = secretCache[vaultName];
          if (cached) {
            list = cached;
          } else {
            setBusyLabel(t("Listando secretos de «{vault}»…", { vault: vaultName }));
            try {
              list = await azureSecretsList(vaultName, subId);
              setSecretCache((prev) => ({ ...prev, [vaultName]: list }));
            } catch {
              failed += 1;
              continue;
            }
          }
        }
        const enabled = list.filter((secret) => secret.enabled);
        for (const secret of enabled) {
          if (cancelBulk.current) break;
          setBusyLabel(
            t("Importando {vault}: {done}/{total}…", {
              vault: vaultName,
              done: done + updated + failed,
              total: enabled.length,
            }),
          );
          try {
            const detail = await azureSecretGet(vaultName, secret.name, subId);
            const existing = importedEntryFor(vaultName, secret.name);
            if (existing) {
              await entryUpdate(existing.id, secretWrites(templates, vaultName, secret.name, detail));
              updated += 1;
            } else {
              await entryCreate(secretWrites(templates, vaultName, secret.name, detail));
              done += 1;
            }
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
    if (updated > 0) onUpdated(updated);
    const parts: string[] = [];
    if (done > 0) parts.push(t("{done} secretos importados.", { done }));
    if (updated > 0) parts.push(t("{updated} secretos actualizados.", { updated }));
    if (failed > 0) parts.push(t("{failed} fallaron.", { failed }));
    if (parts.length > 0) {
      setNotice({ tone: failed > 0 ? "error" : "info", text: parts.join(" ") });
    } else if (cancelBulk.current) {
      setNotice({ tone: "info", text: t("Importación cancelada.") });
    }
  }

  async function searchSecretsEverywhere() {
    const query = search.trim().toLowerCase();
    if (query === "") return;
    const pending = vaults.filter((vault) => secretCache[vault.name] === undefined);
    if (pending.length === 0) return;
    cancelBulk.current = false;
    setBulkRunning(true);
    setNotice(null);
    const cache: Record<string, AzureSecretMeta[]> = { ...secretCache };
    const queue = [...pending];
    let done = 0;
    let failed = 0;
    try {
      await Promise.all(
        Array.from({ length: Math.min(4, queue.length) }, async () => {
          while (queue.length > 0 && !cancelBulk.current) {
            const vault = queue.shift() as AzureVault;
            try {
              cache[vault.name] = await azureSecretsList(vault.name, subId);
            } catch {
              failed += 1;
            }
            done += 1;
            setBusyLabel(
              t("Buscando secretos… {done}/{total}…", { done, total: pending.length }),
            );
          }
        }),
      );
    } finally {
      setSecretCache(cache);
      setBulkRunning(false);
      setBusyLabel(null);
    }
    if (cancelBulk.current) {
      setNotice({ tone: "info", text: t("Búsqueda cancelada.") });
      return;
    }
    let matches = 0;
    let vaultsWithMatches = 0;
    for (const vault of vaults) {
      const list = cache[vault.name];
      if (!list) continue;
      const count = list.filter((secret) => secret.name.toLowerCase().includes(query)).length;
      if (count > 0) {
        matches += count;
        vaultsWithMatches += 1;
      }
    }
    const base =
      matches > 0
        ? t("{matches} coincidencias en {vaults} vaults.", {
            matches,
            vaults: vaultsWithMatches,
          })
        : t("Sin coincidencias de secretos.");
    setNotice({
      tone: "info",
      text:
        failed > 0
          ? `${base} ${t("{failed} vaults omitidos por error o permisos.", { failed })}`
          : base,
    });
  }

  const query = search.trim().toLowerCase();
  const pendingSearch = vaults.filter((vault) => secretCache[vault.name] === undefined).length;

  function secretMatchesCount(name: string): number {
    const list = secretCache[name] ?? (expanded === name ? secrets : undefined);
    if (!list || query === "") return 0;
    return list.filter((secret) => secret.name.toLowerCase().includes(query)).length;
  }

  const visibleVaults =
    query === ""
      ? vaults
      : vaults.filter(
          (vault) =>
            expanded === vault.name ||
            vault.name.toLowerCase().includes(query) ||
            secretMatchesCount(vault.name) > 0,
        );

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
              "Iniciá sesión con Azure CLI: se abrirá el navegador y az guardará la sesión en tu equipo. Si tenés varias cuentas, elegí la que quieras usar allí. Vaultix no guarda credenciales de Azure.",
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
              onClick={() => void handleLogout()}
            >
              <LogOut size={13} aria-hidden="true" />
              {t("Cambiar cuenta")}
            </button>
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
              <div className="azure-search-row">
                <Search size={14} aria-hidden="true" />
                <input
                  className="text-input"
                  type="text"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={t("Buscar vaults y secretos…")}
                  aria-label={t("Buscar vaults y secretos…")}
                  autoComplete="off"
                  disabled={busyLabel !== null}
                />
                {search !== "" ? (
                  <button
                    type="button"
                    className="ghost-button small"
                    aria-label={t("Limpiar búsqueda")}
                    onClick={() => setSearch("")}
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                ) : null}
              </div>
              <div className="azure-actions">
                <button
                  type="button"
                  className="ghost-button"
                  disabled={busyLabel !== null}
                  onClick={() => void importAll(vaults.map((vault) => vault.name))}
                >
                  {t("Importar todos los vaults")}
                </button>
                {query !== "" && pendingSearch > 0 ? (
                  <button
                    type="button"
                    className="ghost-button"
                    disabled={busyLabel !== null}
                    onClick={() => void searchSecretsEverywhere()}
                  >
                    {t("Buscar secretos en todos los vaults")}
                  </button>
                ) : null}
              </div>
              {visibleVaults.length === 0 ? (
                <p className="modal-hint">{t("Ningún Key Vault coincide con la búsqueda.")}</p>
              ) : (
                <ul className="azure-vault-list">
                  {visibleVaults.map((vault) => {
                    const matchCount = secretMatchesCount(vault.name);
                    const vaultNameMatches =
                      query !== "" && vault.name.toLowerCase().includes(query);
                    const localQuery = secretFilter.trim().toLowerCase();
                    const shownSecrets = secrets.filter((secret) => {
                      const name = secret.name.toLowerCase();
                      const passesGlobal =
                        query === "" || vaultNameMatches || name.includes(query);
                      return passesGlobal && (localQuery === "" || name.includes(localQuery));
                    });
                    const filterSuggestions =
                      localQuery === ""
                        ? []
                        : secrets
                            .filter(
                              (secret) =>
                                secret.name.toLowerCase().includes(localQuery) &&
                                secret.name.toLowerCase() !== localQuery,
                            )
                            .slice(0, 8);
                    return (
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
                          {matchCount > 0 ? (
                            <span className="azure-badge">
                              {matchCount === 1
                                ? t("1 coincidencia")
                                : t("{count} coincidencias", { count: matchCount })}
                            </span>
                          ) : null}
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
                            <>
                              <div className="azure-search-row azure-secret-filter-row">
                                <Search size={13} aria-hidden="true" />
                                <div className="azure-combobox">
                                  <input
                                    className="text-input"
                                    type="text"
                                    value={secretFilter}
                                    onChange={(event) => setSecretFilter(event.target.value)}
                                    placeholder={t("Filtrar secretos cargados…")}
                                    aria-label={t("Filtrar secretos cargados…")}
                                    autoComplete="off"
                                    disabled={busyLabel !== null}
                                  />
                                  {filterSuggestions.length > 0 ? (
                                    <ul className="azure-combobox-list">
                                      {filterSuggestions.map((secret) => (
                                        <li
                                          key={secret.name}
                                          role="option"
                                          aria-selected={false}
                                          onClick={() => setSecretFilter(secret.name)}
                                        >
                                          {secret.name}
                                        </li>
                                      ))}
                                    </ul>
                                  ) : null}
                                </div>
                                {secretFilter !== "" ? (
                                  <>
                                    <span className="azure-filter-count">
                                      {shownSecrets.length}/{secrets.length}
                                    </span>
                                    <button
                                      type="button"
                                      className="ghost-button small"
                                      aria-label={t("Limpiar búsqueda")}
                                      onClick={() => setSecretFilter("")}
                                    >
                                      <X size={12} aria-hidden="true" />
                                    </button>
                                  </>
                                ) : null}
                              </div>
                              {shownSecrets.length === 0 ? (
                                <p className="modal-hint">
                                  {t("Ningún secreto coincide con la búsqueda.")}
                                </p>
                              ) : (
                                <ul className="azure-secret-list">
                                  {shownSecrets.map((secret) => {
                                    const imported = importedEntryFor(vault.name, secret.name);
                                    return (
                                      <li key={secret.name} className="azure-secret-row">
                                        <span className="azure-secret-name" title={secret.name}>
                                          {secret.name}
                                        </span>
                                        {secret.enabled ? null : (
                                          <span className="azure-badge">{t("deshabilitado")}</span>
                                        )}
                                        {imported ? (
                                          <span
                                            className="azure-badge"
                                            title={t("Ya está en la bóveda abierta")}
                                          >
                                            {t("importado")}
                                          </span>
                                        ) : null}
                                        {imported ? (
                                          <button
                                            type="button"
                                            className="ghost-button small"
                                            disabled={busyLabel !== null || !secret.enabled}
                                            onClick={() => void updateSecret(vault.name, secret)}
                                          >
                                            {t("Actualizar en la app")}
                                          </button>
                                        ) : (
                                          <button
                                            type="button"
                                            className="ghost-button small"
                                            disabled={busyLabel !== null || !secret.enabled}
                                            onClick={() => void importSecret(vault.name, secret)}
                                          >
                                            {t("Importar")}
                                          </button>
                                        )}
                                      </li>
                                    );
                                  })}
                                </ul>
                              )}
                            </>
                          )
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}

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