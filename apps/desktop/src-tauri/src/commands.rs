use std::path::{Path, PathBuf};
use std::sync::MutexGuard;

use chrono::{DateTime, Utc};
use serde::Serialize;
use tauri::{AppHandle, Manager, State};
use vaultix_core::{KdfParams, MasterKey, Vault};

use crate::mapping::{RpcEntry, entries_to_rpc};
use crate::recent::{self, RecentFile};
use crate::state::{AppState, Session};
use crate::wifi::{WifiConnectResult, connect as wifi_connect_impl};

type CommandResult<T> = Result<T, String>;

const STATE_POISONED: &str = "el estado compartido de la aplicación está bloqueado";
const NO_SESSION: &str = "no hay ninguna bóveda abierta";
const NO_CONFIG_DIR: &str = "la aplicación no tiene directorio de configuración";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultInfo {
    pub name: String,
    pub path: String,
    pub entry_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentFileView {
    pub path: String,
    pub name: String,
    pub opened_at: String,
    pub size_bytes: Option<u64>,
    pub modified_at: Option<String>,
    pub exists: bool,
}

fn now_rfc3339() -> String {
    Utc::now().to_rfc3339()
}

fn build_master_key(
    password: &str,
    keyfile: Option<String>,
    keyfile_format: Option<String>,
) -> Result<MasterKey, String> {
    let path = keyfile.as_deref().map(Path::new);
    let result = match keyfile_format.as_deref() {
        Some("hex") => MasterKey::from_hex_keyfile(Some(password), path),
        _ => MasterKey::from_files(Some(password), path),
    };
    result.map_err(|error| error.to_string())
}

fn recent_store(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|dir| recent::store_path(&dir))
}

fn record_recent(app: &AppHandle, path: &str) {
    if let Some(store) = recent_store(app) {
        recent::record(&store, path, &now_rfc3339());
    }
}

fn vault_info(vault: &Vault) -> VaultInfo {
    let path = vault.path();
    VaultInfo {
        name: path
            .file_stem()
            .map(|stem| stem.to_string_lossy().into_owned())
            .unwrap_or_else(|| path.to_string_lossy().into_owned()),
        path: path.to_string_lossy().into_owned(),
        entry_count: vault.database().num_entries(),
    }
}

fn lock_session(state: &AppState) -> Result<MutexGuard<'_, Option<Session>>, String> {
    state.session.lock().map_err(|_| STATE_POISONED.to_string())
}

fn recent_file_view(file: RecentFile) -> RecentFileView {
    let meta = std::fs::metadata(&file.path).ok();
    RecentFileView {
        size_bytes: meta.as_ref().map(|metadata| metadata.len()),
        modified_at: meta
            .as_ref()
            .and_then(|metadata| metadata.modified().ok())
            .map(|time| DateTime::<Utc>::from(time).to_rfc3339()),
        exists: meta.is_some(),
        path: file.path,
        name: file.name,
        opened_at: file.opened_at,
    }
}

#[tauri::command]
pub async fn vault_open(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
    password: String,
    keyfile: Option<String>,
    keyfile_format: Option<String>,
) -> CommandResult<VaultInfo> {
    let key = build_master_key(&password, keyfile, keyfile_format)?;
    let vault = Vault::open(Path::new(&path), &key).map_err(|error| error.to_string())?;

    let mut session = lock_session(&state)?;
    let info = vault_info(&vault);
    *session = Some(Session { vault });

    record_recent(&app, &path);
    Ok(info)
}

#[tauri::command]
pub async fn vault_create(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
    password: String,
    keyfile: Option<String>,
    keyfile_format: Option<String>,
) -> CommandResult<VaultInfo> {
    let key = build_master_key(&password, keyfile, keyfile_format)?;
    let target = PathBuf::from(&path);
    let mut vault =
        Vault::create(&target, &key, KdfParams::default()).map_err(|error| error.to_string())?;
    vault.save().map_err(|error| error.to_string())?;

    let mut session = lock_session(&state)?;
    let info = vault_info(&vault);
    *session = Some(Session { vault });

    record_recent(&app, &path);
    Ok(info)
}

#[tauri::command]
pub async fn vault_save(state: State<'_, AppState>) -> CommandResult<()> {
    let mut session = lock_session(&state)?;
    let session = session.as_mut().ok_or_else(|| NO_SESSION.to_string())?;
    session.vault.save().map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn vault_close(state: State<'_, AppState>) -> CommandResult<()> {
    let mut session = lock_session(&state)?;
    *session = None;
    Ok(())
}

#[tauri::command]
pub async fn entries_list(state: State<'_, AppState>) -> CommandResult<Vec<RpcEntry>> {
    let session = lock_session(&state)?;
    let session = session.as_ref().ok_or_else(|| NO_SESSION.to_string())?;
    Ok(entries_to_rpc(session.vault.database()))
}

#[tauri::command]
pub async fn recent_list(app: AppHandle) -> CommandResult<Vec<RecentFileView>> {
    let store = recent_store(&app).ok_or_else(|| NO_CONFIG_DIR.to_string())?;
    Ok(recent::load(&store)
        .into_iter()
        .map(recent_file_view)
        .collect())
}

#[tauri::command]
pub async fn wifi_connect(
    ssid: String,
    password: String,
    security: String,
) -> CommandResult<WifiConnectResult> {
    wifi_connect_impl(&ssid, &password, &security)
}
