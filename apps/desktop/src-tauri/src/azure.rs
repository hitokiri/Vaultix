//! Integración opcional con Azure Key Vault a través de Azure CLI (`az`).
//!
//! La sesión la gestiona Azure CLI (`az login` abre el navegador del sistema);
//! Vaultix no guarda credenciales de Azure. Todos los valores de secretos que
//! se escriben viajan en un archivo temporal (0600, borrado al soltarlo) para
//! no aparecer en los argumentos del proceso. Los errores nunca incluyen el
//! stdout de `az` cuando puede contener un valor de secreto.

use std::process::{Command, Output};

use serde::{Deserialize, Serialize};

type CommandResult<T> = Result<T, String>;

const AZ_TASK_ERROR: &str = "la tarea de Azure CLI no pudo completarse";
const AZ_MISSING: &str = "Azure CLI (az) no está instalado o no está en el PATH";

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AzureStatus {
    pub installed: bool,
    pub logged_in: bool,
    pub account: Option<String>,
    pub subscription: Option<String>,
    pub tenant: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AzureSubscription {
    pub name: String,
    pub id: String,
    pub is_default: bool,
    pub state: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AzureVault {
    pub name: String,
    pub location: Option<String>,
    pub resource_group: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AzureSecretMeta {
    pub name: String,
    pub enabled: bool,
    pub content_type: Option<String>,
}

#[derive(Debug, Clone)]
struct AzureAccount {
    account: Option<String>,
    subscription: Option<String>,
    tenant: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AccountShow {
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    tenant_id: Option<String>,
    #[serde(default)]
    user: Option<AccountUser>,
}

#[derive(Deserialize)]
struct AccountUser {
    #[serde(default)]
    name: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SubscriptionRow {
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    id: Option<String>,
    #[serde(default)]
    is_default: bool,
    #[serde(default)]
    state: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct VaultRow {
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    location: Option<String>,
    #[serde(default)]
    resource_group: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SecretRow {
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    attributes: Option<SecretAttributes>,
    #[serde(default)]
    content_type: Option<String>,
}

#[derive(Deserialize)]
struct SecretAttributes {
    #[serde(default)]
    enabled: Option<bool>,
}

#[derive(Deserialize)]
struct SecretShow {
    #[serde(default)]
    value: Option<String>,
}

fn parse_account(json: &str) -> Result<AzureAccount, String> {
    let raw: AccountShow = serde_json::from_str(json)
        .map_err(|_| "no se pudo leer la sesión de Azure CLI".to_string())?;
    Ok(AzureAccount {
        account: raw.user.and_then(|user| user.name),
        subscription: raw.name,
        tenant: raw.tenant_id,
    })
}

fn parse_subscriptions(json: &str) -> Result<Vec<AzureSubscription>, String> {
    let rows: Vec<SubscriptionRow> = serde_json::from_str(json)
        .map_err(|_| "no se pudo leer la lista de suscripciones de Azure".to_string())?;
    Ok(rows
        .into_iter()
        .filter_map(|row| {
            Some(AzureSubscription {
                name: row.name?,
                id: row.id?,
                is_default: row.is_default,
                state: row.state.unwrap_or_else(|| "Unknown".to_string()),
            })
        })
        .collect())
}

fn parse_vaults(json: &str) -> Result<Vec<AzureVault>, String> {
    let rows: Vec<VaultRow> = serde_json::from_str(json)
        .map_err(|_| "no se pudo leer la lista de Key Vaults".to_string())?;
    Ok(rows
        .into_iter()
        .filter_map(|row| {
            Some(AzureVault {
                name: row.name?,
                location: row.location,
                resource_group: row.resource_group,
            })
        })
        .collect())
}

fn parse_secrets(json: &str) -> Result<Vec<AzureSecretMeta>, String> {
    let rows: Vec<SecretRow> = serde_json::from_str(json)
        .map_err(|_| "no se pudo leer la lista de secretos".to_string())?;
    Ok(rows
        .into_iter()
        .filter_map(|row| {
            Some(AzureSecretMeta {
                name: row.name?,
                enabled: row
                    .attributes
                    .and_then(|attrs| attrs.enabled)
                    .unwrap_or(true),
                content_type: row.content_type,
            })
        })
        .collect())
}

/// Extrae el valor de `az keyvault secret show`. Los errores son genéricos a
/// propósito: el stdout de ese comando contiene el valor del secreto.
fn parse_secret_value(json: &str) -> Result<String, String> {
    let missing = || "la respuesta de Azure no incluyó el valor del secreto".to_string();
    let raw: SecretShow = serde_json::from_str(json).map_err(|_| missing())?;
    raw.value.ok_or_else(missing)
}

/// Ejecuta `az` con fallback a `az.cmd` en Windows (el instalador puede dejar
/// solo el wrapper por PATH).
fn spawn_az(args: &[&str]) -> std::io::Result<Output> {
    let first = Command::new("az").args(args).output();
    match first {
        Err(error) if cfg!(windows) && error.kind() == std::io::ErrorKind::NotFound => {
            Command::new("az.cmd").args(args).output()
        }
        other => other,
    }
}

fn run_az(args: &[&str]) -> Result<String, String> {
    let output = spawn_az(args).map_err(|_| AZ_MISSING.to_string())?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).into_owned())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let stderr: String = stderr.trim().chars().take(400).collect();
        if stderr.is_empty() {
            Err("Azure CLI falló sin mensaje de error".to_string())
        } else {
            Err(stderr)
        }
    }
}

pub fn status() -> AzureStatus {
    match spawn_az(&["account", "show", "--output", "json"]) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => AzureStatus::default(),
        Err(_) => AzureStatus {
            installed: true,
            ..AzureStatus::default()
        },
        Ok(output) if output.status.success() => {
            let stdout = String::from_utf8_lossy(&output.stdout).into_owned();
            match parse_account(&stdout) {
                Ok(account) => AzureStatus {
                    installed: true,
                    logged_in: true,
                    account: account.account,
                    subscription: account.subscription,
                    tenant: account.tenant,
                },
                Err(_) => AzureStatus {
                    installed: true,
                    logged_in: true,
                    ..AzureStatus::default()
                },
            }
        }
        Ok(_) => AzureStatus {
            installed: true,
            ..AzureStatus::default()
        },
    }
}

/// `az login` abre el navegador del sistema y bloquea hasta que la autenticación
/// termina (o falla). Al devolver, la sesión ya quedó guardada por Azure CLI.
pub fn login() -> Result<AzureStatus, String> {
    run_az(&["login"])?;
    Ok(status())
}

pub fn subscriptions() -> Result<Vec<AzureSubscription>, String> {
    let json = run_az(&["account", "list", "--output", "json"])?;
    parse_subscriptions(&json)
}

pub fn vaults_list(subscription: Option<&str>) -> Result<Vec<AzureVault>, String> {
    let mut args: Vec<&str> = vec!["keyvault", "list"];
    if let Some(subscription) = subscription {
        args.push("--subscription");
        args.push(subscription);
    }
    args.extend(["--output", "json"]);
    let json = run_az(&args)?;
    parse_vaults(&json)
}

pub fn secrets_list(
    vault: &str,
    subscription: Option<&str>,
) -> Result<Vec<AzureSecretMeta>, String> {
    let vault = vault.trim();
    if vault.is_empty() {
        return Err("elegí un Key Vault de destino".to_string());
    }
    let mut args: Vec<&str> = vec!["keyvault", "secret", "list", "--vault-name", vault];
    if let Some(subscription) = subscription {
        args.push("--subscription");
        args.push(subscription);
    }
    args.extend(["--output", "json"]);
    let json = run_az(&args)?;
    parse_secrets(&json)
}

pub fn secret_get(vault: &str, name: &str, subscription: Option<&str>) -> Result<String, String> {
    let vault = vault.trim();
    let name = name.trim();
    if vault.is_empty() {
        return Err("elegí un Key Vault de destino".to_string());
    }
    if name.is_empty() {
        return Err("el secreto necesita un nombre".to_string());
    }
    let mut args: Vec<&str> = vec![
        "keyvault",
        "secret",
        "show",
        "--vault-name",
        vault,
        "--name",
        name,
    ];
    if let Some(subscription) = subscription {
        args.push("--subscription");
        args.push(subscription);
    }
    args.extend(["--output", "json"]);
    let json = run_az(&args)?;
    parse_secret_value(&json)
}

pub fn secret_set(
    vault: &str,
    name: &str,
    value: &str,
    subscription: Option<&str>,
) -> Result<(), String> {
    let vault = vault.trim();
    let name = name.trim();
    if vault.is_empty() {
        return Err("elegí un Key Vault de destino".to_string());
    }
    if name.is_empty() {
        return Err("el secreto necesita un nombre".to_string());
    }
    if value.is_empty() {
        return Err("el secreto necesita un valor".to_string());
    }
    // El valor viaja en un archivo temporal (borrado al soltarlo) en vez de por
    // argv, que sería visible en la lista de procesos del sistema.
    let temp = tempfile::NamedTempFile::new()
        .map_err(|error| format!("no se pudo crear el archivo temporal: {error}"))?;
    std::fs::write(temp.path(), value.as_bytes())
        .map_err(|error| format!("no se pudo escribir el archivo temporal: {error}"))?;
    let path = temp
        .path()
        .to_str()
        .ok_or_else(|| "la ruta del archivo temporal no es válida".to_string())?;
    let mut args: Vec<&str> = vec![
        "keyvault",
        "secret",
        "set",
        "--vault-name",
        vault,
        "--name",
        name,
        "--file",
        path,
    ];
    if let Some(subscription) = subscription {
        args.push("--subscription");
        args.push(subscription);
    }
    args.extend(["--output", "none"]);
    run_az(&args)?;
    Ok(())
}

#[tauri::command]
pub async fn azure_status() -> AzureStatus {
    tauri::async_runtime::spawn_blocking(status)
        .await
        .unwrap_or_default()
}

#[tauri::command]
pub async fn azure_login() -> CommandResult<AzureStatus> {
    match tauri::async_runtime::spawn_blocking(login).await {
        Ok(result) => result,
        Err(_) => Err(AZ_TASK_ERROR.to_string()),
    }
}

#[tauri::command]
pub async fn azure_subscriptions() -> CommandResult<Vec<AzureSubscription>> {
    match tauri::async_runtime::spawn_blocking(subscriptions).await {
        Ok(result) => result,
        Err(_) => Err(AZ_TASK_ERROR.to_string()),
    }
}

#[tauri::command]
pub async fn azure_vaults_list(subscription: Option<String>) -> CommandResult<Vec<AzureVault>> {
    match tauri::async_runtime::spawn_blocking(move || vaults_list(subscription.as_deref())).await {
        Ok(result) => result,
        Err(_) => Err(AZ_TASK_ERROR.to_string()),
    }
}

#[tauri::command]
pub async fn azure_secrets_list(
    vault: String,
    subscription: Option<String>,
) -> CommandResult<Vec<AzureSecretMeta>> {
    match tauri::async_runtime::spawn_blocking(move || {
        secrets_list(&vault, subscription.as_deref())
    })
    .await
    {
        Ok(result) => result,
        Err(_) => Err(AZ_TASK_ERROR.to_string()),
    }
}

#[tauri::command]
pub async fn azure_secret_get(
    vault: String,
    name: String,
    subscription: Option<String>,
) -> CommandResult<String> {
    match tauri::async_runtime::spawn_blocking(move || {
        secret_get(&vault, &name, subscription.as_deref())
    })
    .await
    {
        Ok(result) => result,
        Err(_) => Err(AZ_TASK_ERROR.to_string()),
    }
}

#[tauri::command]
pub async fn azure_secret_set(
    vault: String,
    name: String,
    value: String,
    subscription: Option<String>,
) -> CommandResult<()> {
    match tauri::async_runtime::spawn_blocking(move || {
        secret_set(&vault, &name, &value, subscription.as_deref())
    })
    .await
    {
        Ok(result) => result,
        Err(_) => Err(AZ_TASK_ERROR.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parsea_la_sesion_de_account_show() {
        let json = r#"{"environmentName":"AzureCloud","homeTenantId":"t1","id":"sub-1","isDefault":true,"managedByTenants":[],"name":"Mi suscripción","state":"Enabled","tenantId":"t1","user":{"name":"usuario@ejemplo.com","type":"user"}}"#;
        let account = parse_account(json).expect("cuenta");
        assert_eq!(account.account.as_deref(), Some("usuario@ejemplo.com"));
        assert_eq!(account.subscription.as_deref(), Some("Mi suscripción"));
        assert_eq!(account.tenant.as_deref(), Some("t1"));
    }

    #[test]
    fn parsea_suscripciones_y_ignora_filas_incompletas() {
        let json = r#"[{"name":"A","id":"a","isDefault":true,"state":"Enabled"},{"id":"b"},{"name":"C","id":"c","state":"Disabled"}]"#;
        let subs = parse_subscriptions(json).expect("subs");
        assert_eq!(subs.len(), 2);
        assert!(subs[0].is_default);
        assert_eq!(subs[1].state, "Disabled");
    }

    #[test]
    fn parsea_vaults_con_campos_opcionales() {
        let json = r#"[{"name":"kv1","location":"westeurope","resourceGroup":"rg","type":"Microsoft.KeyVault/vaults"},{"location":"x"}]"#;
        let vaults = parse_vaults(json).expect("vaults");
        assert_eq!(vaults.len(), 1);
        assert_eq!(vaults[0].name, "kv1");
        assert_eq!(vaults[0].resource_group.as_deref(), Some("rg"));
    }

    #[test]
    fn parsea_secretos_con_atributos() {
        let json = r#"[{"name":"s1","attributes":{"enabled":true},"contentType":"text/plain"},{"name":"s2","attributes":{"enabled":false}},{"name":"s3"}]"#;
        let secrets = parse_secrets(json).expect("secrets");
        assert_eq!(secrets.len(), 3);
        assert!(secrets[0].enabled);
        assert!(!secrets[1].enabled);
        assert!(
            secrets[2].enabled,
            "atributos ausentes ⇒ habilitado por defecto"
        );
        assert_eq!(secrets[0].content_type.as_deref(), Some("text/plain"));
    }

    #[test]
    fn extrae_el_valor_del_secreto_sin_revelarlo_en_errores() {
        assert_eq!(
            parse_secret_value(r#"{"name":"s","value":"abc123"}"#).expect("valor"),
            "abc123"
        );
        let error = parse_secret_value(r#"{"value":"SECRETO-NO-DEBE-FILTRAR"}extra"#).unwrap_err();
        assert!(!error.contains("SECRETO-NO-DEBE-FILTRAR"));
        assert!(parse_secret_value(r#"{"name":"s"}"#).is_err());
    }

    #[test]
    fn rechaza_escritura_sin_vault_nombre_o_valor() {
        assert!(secret_set("", "n", "v", None).is_err());
        assert!(secret_set("kv", "  ", "v", None).is_err());
        assert!(secret_set("kv", "n", "", None).is_err());
    }

    #[test]
    fn e2e_read_only_con_az_real() {
        // Opt-in: VAULTIX_AZURE_E2E=1 ejecuta consultas de solo lectura contra
        // una sesión real de Azure CLI (nunca lee ni escribe valores de secretos).
        if std::env::var("VAULTIX_AZURE_E2E").is_err() {
            return;
        }
        let status = status();
        assert!(status.installed, "az debería estar instalado para el e2e");
        if !status.logged_in {
            return;
        }
        let subs = subscriptions().expect("suscripciones");
        assert!(!subs.is_empty());
        let vaults = vaults_list(None).expect("vaults de la suscripción actual");
        let _ = vaults.len();
    }
}
