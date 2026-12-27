use std::path::{Path, PathBuf};
use std::sync::MutexGuard;

use chrono::{DateTime, Utc};
use keepass::{config::KdfConfig, db::EntryId};
use serde::Serialize;
use tauri::{AppHandle, Manager, State};
use uuid::Uuid;
use vaultix_core::{KdfParams, MasterKey, Vault};

use crate::mapping::{EntryWrite, RpcEntry, apply_write, entries_to_rpc, entry_to_rpc};
use crate::recent::{self, RecentFile};
use crate::state::{AppState, Session};
use crate::wifi::{WifiConnectResult, connect as wifi_connect_impl};

type CommandResult<T> = Result<T, String>;

const STATE_POISONED: &str = "el estado compartido de la aplicación está bloqueado";
const NO_SESSION: &str = "no hay ninguna bóveda abierta";
const NO_CONFIG_DIR: &str = "la aplicación no tiene directorio de configuración";
const ENTRY_NOT_FOUND: &str = "la entrada ya no existe";
const INVALID_ENTRY_ID: &str = "el identificador de la entrada no es válido";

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

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KdfInfo {
    pub algorithm: String,
    pub iterations: Option<u64>,
    pub memory_bytes: Option<u64>,
    pub parallelism: Option<u32>,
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

fn kdf_info(vault: &Vault) -> KdfInfo {
    match &vault.database().config.kdf_config {
        KdfConfig::Aes { rounds } => KdfInfo {
            algorithm: "AES-KDF".to_string(),
            iterations: Some(*rounds),
            memory_bytes: None,
            parallelism: None,
        },
        KdfConfig::Argon2 {
            iterations,
            memory,
            parallelism,
            ..
        } => KdfInfo {
            algorithm: "Argon2".to_string(),
            iterations: Some(*iterations),
            memory_bytes: Some(*memory),
            parallelism: Some(*parallelism),
        },
        KdfConfig::Argon2id {
            iterations,
            memory,
            parallelism,
            ..
        } => KdfInfo {
            algorithm: "Argon2id".to_string(),
            iterations: Some(*iterations),
            memory_bytes: Some(*memory),
            parallelism: Some(*parallelism),
        },
        _ => KdfInfo {
            algorithm: "Otro".to_string(),
            iterations: None,
            memory_bytes: None,
            parallelism: None,
        },
    }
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
    // El KDF (Argon2id) y el parseo del KDBX son bloquantos: se ejecutan en el
    // blocking pool para no starvar los workers del runtime async de Tauri.
    let open_path = path.clone();
    let vault = tauri::async_runtime::spawn_blocking(move || {
        let key = build_master_key(&password, keyfile, keyfile_format)?;
        Vault::open(Path::new(&open_path), &key).map_err(|error| error.to_string())
    })
    .await
    .map_err(|_| STATE_POISONED.to_string())??;

    let mut session = lock_session(&state)?;
    let info = vault_info(&vault);
    *session = Some(Session { vault });

    record_recent(&app, &path);
    state.watcher.set_path(Path::new(&path));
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
    let create_path = path.clone();
    let vault = tauri::async_runtime::spawn_blocking(move || -> CommandResult<Vault> {
        let key = build_master_key(&password, keyfile, keyfile_format)?;
        let target = PathBuf::from(&create_path);
        let mut vault = Vault::create(&target, &key, KdfParams::default())
            .map_err(|error| error.to_string())?;
        vault.save().map_err(|error| error.to_string())?;
        Ok(vault)
    })
    .await
    .map_err(|_| STATE_POISONED.to_string())??;

    let mut session = lock_session(&state)?;
    let info = vault_info(&vault);
    *session = Some(Session { vault });

    record_recent(&app, &path);
    state.watcher.set_path(Path::new(&path));
    Ok(info)
}

#[tauri::command]
pub async fn vault_save(state: State<'_, AppState>) -> CommandResult<()> {
    let mut session = lock_session(&state)?;
    let session = session.as_mut().ok_or_else(|| NO_SESSION.to_string())?;
    session.vault.save().map_err(|error| error.to_string())?;
    state.watcher.note_saved();
    Ok(())
}

#[tauri::command]
pub async fn vault_close(state: State<'_, AppState>) -> CommandResult<()> {
    let mut session = lock_session(&state)?;
    *session = None;
    state.watcher.clear();
    Ok(())
}

#[tauri::command]
pub async fn vault_kdf_info(state: State<'_, AppState>) -> CommandResult<KdfInfo> {
    let session = lock_session(&state)?;
    let session = session.as_ref().ok_or_else(|| NO_SESSION.to_string())?;
    Ok(kdf_info(&session.vault))
}

#[tauri::command]
pub async fn vault_transform_kdf(
    state: State<'_, AppState>,
    iterations: u64,
    memory_mib: u64,
    parallelism: u32,
) -> CommandResult<KdfInfo> {
    if !(1..=1_000_000).contains(&iterations) {
        return Err("las iteraciones deben estar entre 1 y 1000000".to_string());
    }
    if !(1..=4096).contains(&memory_mib) {
        return Err("la memoria debe estar entre 1 y 4096 MiB".to_string());
    }
    if !(1..=64).contains(&parallelism) {
        return Err("el paralelismo debe estar entre 1 y 64".to_string());
    }

    let mut vault = {
        let mut session = lock_session(&state)?;
        session.take().ok_or_else(|| NO_SESSION.to_string())?.vault
    };
    let path = vault.path().to_path_buf();
    state.watcher.clear();

    // La copia de seguridad y el re-cifrado re-derivan el KDF: son bloquantos
    // y van al blocking pool para no starvar los workers del runtime async.
    let transform_path = path.clone();
    let (vault, outcome) = tauri::async_runtime::spawn_blocking(move || {
        let result = (|| -> CommandResult<()> {
            let stamp = Utc::now().format("%Y%m%d-%H%M%S");
            let backup = transform_path.with_extension(format!("kdbx.bak-{stamp}"));
            std::fs::copy(&transform_path, &backup)
                .map_err(|error| format!("no se pudo crear la copia de seguridad: {error}"))?;
            let params = KdfParams {
                iterations,
                memory_bytes: memory_mib * 1024 * 1024,
                parallelism,
            };
            vault
                .transform_key(params)
                .map_err(|error| error.to_string())
        })();
        (vault, result)
    })
    .await
    .map_err(|_| STATE_POISONED.to_string())?;

    let mut restored = lock_session(&state)?;
    *restored = Some(Session { vault });
    state.watcher.set_path(&path);
    outcome?;
    let restored = restored.as_ref().ok_or_else(|| NO_SESSION.to_string())?;
    Ok(kdf_info(&restored.vault))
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

fn parse_entry_id(id: &str) -> Result<EntryId, String> {
    Uuid::parse_str(id)
        .map(EntryId::from)
        .map_err(|_| INVALID_ENTRY_ID.to_string())
}

/// Crea una entrada en el grupo raíz y guarda la bóveda de forma atómica.
#[tauri::command]
pub async fn entry_create(
    state: State<'_, AppState>,
    entry: EntryWrite,
) -> CommandResult<RpcEntry> {
    let mut session = lock_session(&state)?;
    let session = session.as_mut().ok_or_else(|| NO_SESSION.to_string())?;

    let db = session.vault.database_mut();
    let mut root = db.root_mut();
    let mut created = root.add_entry();
    apply_write(&mut created, &entry);
    let rpc = entry_to_rpc(&created);

    session.vault.save().map_err(|error| error.to_string())?;
    state.watcher.note_saved();
    Ok(rpc)
}

/// Reescribe los campos de una entrada existente y guarda la bóveda.
#[tauri::command]
pub async fn entry_update(
    state: State<'_, AppState>,
    id: String,
    entry: EntryWrite,
) -> CommandResult<RpcEntry> {
    let entry_id = parse_entry_id(&id)?;
    let mut session = lock_session(&state)?;
    let session = session.as_mut().ok_or_else(|| NO_SESSION.to_string())?;

    let db = session.vault.database_mut();
    let mut target = db
        .entry_mut(entry_id)
        .ok_or_else(|| ENTRY_NOT_FOUND.to_string())?;
    apply_write(&mut target, &entry);
    let rpc = entry_to_rpc(&target);

    session.vault.save().map_err(|error| error.to_string())?;
    state.watcher.note_saved();
    Ok(rpc)
}

/// Elimina una entrada de la base y guarda la bóveda.
#[tauri::command]
pub async fn entry_delete(state: State<'_, AppState>, id: String) -> CommandResult<()> {
    let entry_id = parse_entry_id(&id)?;
    let mut session = lock_session(&state)?;
    let session = session.as_mut().ok_or_else(|| NO_SESSION.to_string())?;

    let db = session.vault.database_mut();
    let target = db
        .entry_mut(entry_id)
        .ok_or_else(|| ENTRY_NOT_FOUND.to_string())?;
    target.remove();

    session.vault.save().map_err(|error| error.to_string())?;
    state.watcher.note_saved();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kdf_info_refleja_los_parametros_con_los_que_se_crea_la_boveda() {
        let dir = tempfile::tempdir().expect("tempdir");
        let path = dir.path().join("kdf.kdbx");
        let key = MasterKey::from_files(Some("maestra123"), None).expect("master key");
        let params = KdfParams {
            iterations: 3,
            memory_bytes: 1024 * 1024,
            parallelism: 2,
        };
        let mut vault = Vault::create(&path, &key, params).expect("vault");
        vault.save().expect("save");

        let info = kdf_info(&vault);
        assert_eq!(info.algorithm, "Argon2id");
        assert_eq!(info.iterations, Some(3));
        assert_eq!(info.memory_bytes, Some(1024 * 1024));
        assert_eq!(info.parallelism, Some(2));
    }
}
