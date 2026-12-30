use std::path::{Path, PathBuf};
use std::sync::MutexGuard;

use chrono::{DateTime, Utc};
use keepass::{
    config::KdfConfig,
    db::{Database, EntryId, GroupId},
};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use uuid::Uuid;
use vaultix_core::{KdfParams, MasterKey, PasskeySidecar, Vault, VaultSecret};

use crate::backup::{self, BackupSettings};
use crate::mapping::{
    EntryWrite, MARKER_RECYCLE_ORIGIN, RpcEntry, RpcGroup, apply_write, entries_to_rpc,
    entry_to_rpc, groups_to_rpc,
};
use crate::recent::{self, RecentFile};
use crate::state::{AppState, Session};
use crate::wifi::{WifiConnectResult, connect as wifi_connect_impl};

type CommandResult<T> = Result<T, String>;

const STATE_POISONED: &str = "el estado compartido de la aplicación está bloqueado";
const NO_SESSION: &str = "no hay ninguna bóveda abierta";
const NO_CONFIG_DIR: &str = "la aplicación no tiene directorio de configuración";
const ENTRY_NOT_FOUND: &str = "la entrada ya no existe";
const INVALID_ENTRY_ID: &str = "el identificador de la entrada no es válido";
const GROUP_NOT_FOUND: &str = "la carpeta ya no existe";
const INVALID_GROUP_ID: &str = "el identificador de la carpeta no es válido";
const GROUP_NAME_EMPTY: &str = "la carpeta necesita un nombre";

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
        Some("auto") | None => MasterKey::from_auto_keyfile(Some(password), path),
        _ => MasterKey::from_files(Some(password), path),
    };
    result.map_err(|error| error.to_string())
}

/// Reconstruye el `VaultSecret` a partir de los mismos insumos con los que se
/// construye la `MasterKey`, para que el enrolado de passkeys envuelva las
/// credenciales efectivas (keyfile hexadecimal ya decodificado).
fn vault_secret_from_inputs(
    password: &str,
    keyfile: Option<&str>,
    keyfile_format: Option<&str>,
) -> Result<VaultSecret, String> {
    let keyfile_bytes = match (keyfile, keyfile_format) {
        (Some(path), Some("hex")) => {
            let raw = std::fs::read(Path::new(path)).map_err(|error| error.to_string())?;
            Some(vaultix_core::keys::decode_hex_keyfile(&raw).map_err(|error| error.to_string())?)
        }
        (Some(path), Some("auto") | None) => {
            let raw = std::fs::read(Path::new(path)).map_err(|error| error.to_string())?;
            Some(vaultix_core::keys::decode_hex_keyfile(&raw).unwrap_or(raw))
        }
        (Some(path), _) => Some(std::fs::read(Path::new(path)).map_err(|error| error.to_string())?),
        (None, _) => None,
    };
    Ok(VaultSecret::new(Some(password), keyfile_bytes.as_deref()))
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
    let secret =
        vault_secret_from_inputs(&password, keyfile.as_deref(), keyfile_format.as_deref())?;
    let open_path = path.clone();
    let vault = tauri::async_runtime::spawn_blocking(move || {
        let key = build_master_key(&password, keyfile, keyfile_format)?;
        Vault::open(Path::new(&open_path), &key).map_err(|error| error.to_string())
    })
    .await
    .map_err(|_| STATE_POISONED.to_string())??;

    let mut session = lock_session(&state)?;
    let info = vault_info(&vault);
    *session = Some(Session { vault, secret });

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
    let secret =
        vault_secret_from_inputs(&password, keyfile.as_deref(), keyfile_format.as_deref())?;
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
    *session = Some(Session { vault, secret });

    record_recent(&app, &path);
    state.watcher.set_path(Path::new(&path));
    Ok(info)
}

#[tauri::command]
pub async fn vault_save(app: AppHandle, state: State<'_, AppState>) -> CommandResult<()> {
    let mut session = lock_session(&state)?;
    let session = session.as_mut().ok_or_else(|| NO_SESSION.to_string())?;
    backup_before_save(&app, &session.vault);
    session.vault.save().map_err(|error| error.to_string())?;
    state.watcher.note_saved();
    Ok(())
}

#[tauri::command]
pub async fn vault_reload(state: State<'_, AppState>) -> CommandResult<VaultInfo> {
    let mut session = lock_session(&state)?;
    let session = session.as_mut().ok_or_else(|| NO_SESSION.to_string())?;
    if session.vault.is_dirty() {
        return Err("hay cambios sin guardar en la bóveda; guardá antes de recargar".to_string());
    }
    let vault = session.vault.reopen().map_err(|error| error.to_string())?;
    let info = vault_info(&vault);
    session.vault = vault;
    state.watcher.note_saved();
    Ok(info)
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

    let (secret, mut vault) = {
        let mut session = lock_session(&state)?;
        let taken = session.take().ok_or_else(|| NO_SESSION.to_string())?;
        (taken.secret, taken.vault)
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
    *restored = Some(Session { vault, secret });
    state.watcher.set_path(&path);
    outcome?;
    let restored = restored.as_ref().ok_or_else(|| NO_SESSION.to_string())?;
    Ok(kdf_info(&restored.vault))
}

#[tauri::command]
pub async fn backup_settings_get(app: AppHandle) -> CommandResult<BackupSettings> {
    let config_dir = app
        .path()
        .app_config_dir()
        .map_err(|_| NO_CONFIG_DIR.to_string())?;
    Ok(backup::load(&config_dir))
}

#[tauri::command]
pub async fn backup_settings_set(
    app: AppHandle,
    settings: BackupSettings,
) -> CommandResult<BackupSettings> {
    let config_dir = app
        .path()
        .app_config_dir()
        .map_err(|_| NO_CONFIG_DIR.to_string())?;
    validate_backup_settings(&settings)?;
    backup::save(&config_dir, &settings)?;
    Ok(settings)
}

fn validate_backup_settings(settings: &BackupSettings) -> CommandResult<()> {
    let format = settings.name_format.trim();
    if format.is_empty() {
        return Err("el formato del nombre no puede estar vacío".to_string());
    }
    if format.contains('/') || format.contains('\\') || format.contains('\0') {
        return Err(
            "el formato del nombre no puede contener barras ni caracteres nulos".to_string(),
        );
    }
    if settings.max_backups > 1000 {
        return Err("la cantidad de copias a conservar debe estar entre 0 y 1000".to_string());
    }
    let directory = settings.directory.trim();
    if !directory.is_empty() && !Path::new(directory).is_absolute() {
        return Err("el directorio de copias debe ser una ruta absoluta (o vacío para usar el de la bóveda)".to_string());
    }
    Ok(())
}

/// Copia de seguridad best-effort antes de guardar: si la copia falla, el
/// guardado se ejecuta igual (los backups son red de seguridad, no candado).
fn backup_before_save(app: &AppHandle, vault: &Vault) {
    let Ok(config_dir) = app.path().app_config_dir() else {
        return;
    };
    let settings = backup::load(&config_dir);
    let _ = backup::create_backup(vault.path(), &settings);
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

/// Mueve un archivo `.kdbx` a la papelera del sistema operativo (nunca lo
/// borra de forma permanente) y rechaza la bóveda actualmente abierta.
fn trash_path(target: &Path, open_vault: Option<&Path>) -> CommandResult<()> {
    if !target.exists() {
        return Err("El archivo ya no existe".to_string());
    }
    if target.extension().and_then(|ext| ext.to_str()) != Some("kdbx") {
        return Err("Solo se pueden mover a la papelera archivos .kdbx".to_string());
    }
    if open_vault == Some(target) {
        return Err("Cierra la bóveda antes de mover su archivo a la papelera".to_string());
    }
    trash::delete(target).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn file_trash(path: String, state: State<'_, AppState>) -> CommandResult<()> {
    let target = PathBuf::from(&path);
    let open = {
        let session = state
            .session
            .lock()
            .map_err(|_| STATE_POISONED.to_string())?;
        session
            .as_ref()
            .map(|session| session.vault.path().to_path_buf())
    };
    trash_path(&target, open.as_deref())
}

#[tauri::command]
pub async fn custom_templates_list(app: AppHandle) -> CommandResult<Vec<serde_json::Value>> {
    let config_dir = app
        .path()
        .app_config_dir()
        .map_err(|_| NO_CONFIG_DIR.to_string())?;
    Ok(crate::custom_templates::load(&config_dir))
}

#[tauri::command]
pub async fn custom_templates_save(
    app: AppHandle,
    template: serde_json::Value,
) -> CommandResult<()> {
    let config_dir = app
        .path()
        .app_config_dir()
        .map_err(|_| NO_CONFIG_DIR.to_string())?;
    let mut list = crate::custom_templates::load(&config_dir);
    crate::custom_templates::upsert(&mut list, &template)?;
    crate::custom_templates::save(&config_dir, &list)
}

#[tauri::command]
pub fn tray_active(state: State<'_, AppState>) -> bool {
    state
        .tray_active
        .lock()
        .map(|active| *active)
        .unwrap_or(false)
}

#[tauri::command]
pub async fn ssh_agent_start(
    app: AppHandle,
    passphrase: Option<String>,
) -> CommandResult<AgentStatus> {
    #[cfg(unix)]
    {
        let state = app.state::<AppState>();
        let running = state
            .ssh_agent
            .lock()
            .map(|agent| agent.is_some())
            .unwrap_or(false);
        if running {
            return Ok(status_of(&app));
        }
        let config_dir = app
            .path()
            .app_config_dir()
            .map_err(|_| NO_CONFIG_DIR.to_string())?;
        let handle = crate::ssh_agent::spawn(&app, config_dir, passphrase)
            .map_err(|error| error.to_string())?;
        *state
            .ssh_agent
            .lock()
            .map_err(|_| STATE_POISONED.to_string())? = Some(handle);
        Ok(status_of(&app))
    }
    #[cfg(not(unix))]
    {
        let _ = (app, passphrase);
        Err("el agente SSH solo está disponible en Linux y macOS".to_string())
    }
}

#[tauri::command]
pub async fn ssh_agent_stop(app: AppHandle) {
    #[cfg(unix)]
    {
        let state = app.state::<AppState>();
        if let Some(handle) = state
            .ssh_agent
            .lock()
            .ok()
            .and_then(|mut agent| agent.take())
        {
            handle.stop();
        }
    }
    #[cfg(not(unix))]
    let _ = app;
}

#[tauri::command]
pub async fn ssh_agent_status(app: AppHandle) -> AgentStatus {
    status_of(&app)
}

/// Estado del agente SSH expuesto al frontend.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentStatus {
    pub running: bool,
    pub socket: String,
}

#[cfg(unix)]
fn status_of(app: &AppHandle) -> AgentStatus {
    let state = app.state::<AppState>();
    let running = state
        .ssh_agent
        .lock()
        .map(|agent| agent.is_some())
        .unwrap_or(false);
    let socket = app
        .path()
        .app_config_dir()
        .map(|dir| {
            crate::ssh_agent::socket_path(&dir)
                .to_string_lossy()
                .to_string()
        })
        .unwrap_or_default();
    AgentStatus { running, socket }
}

#[cfg(not(unix))]
fn status_of(app: &AppHandle) -> AgentStatus {
    let _ = app;
    AgentStatus {
        running: false,
        socket: String::new(),
    }
}

#[tauri::command]
pub async fn auto_type(app: AppHandle, entry_id: String) -> CommandResult<()> {
    let open = {
        let state = app.state::<AppState>();
        let session = state
            .session
            .lock()
            .map_err(|_| STATE_POISONED.to_string())?;
        session.is_some()
    };
    if !open {
        return Err("Abre la bóveda antes de usar Auto-Type".to_string());
    }
    std::thread::spawn(move || {
        std::thread::sleep(crate::auto_type::TYPE_DELAY);
        if let Err(error) = run_auto_type(&app, &entry_id) {
            let _ = app.emit(
                crate::auto_type::AUTO_TYPE_ERROR_EVENT,
                serde_json::json!({ "message": error }),
            );
        }
    });
    Ok(())
}

fn run_auto_type(app: &AppHandle, entry_id: &str) -> Result<(), String> {
    let (username, password) = entry_credentials(app, entry_id)?;
    crate::auto_type::inject(&crate::auto_type::sequence(&username, &password))
}

fn entry_credentials(app: &AppHandle, entry_id: &str) -> Result<(String, String), String> {
    let state = app.state::<AppState>();
    let session = state
        .session
        .lock()
        .map_err(|_| STATE_POISONED.to_string())?;
    let session = session.as_ref().ok_or("la bóveda está cerrada")?;
    let id = Uuid::parse_str(entry_id).map_err(|_| "id de entrada inválido")?;
    let entry = session
        .vault
        .database()
        .iter_all_entries()
        .find(|entry| entry.id().uuid() == id)
        .ok_or("la entrada ya no existe")?;
    let field = |key: &str| entry.fields.get(key).map(|value| value.get().clone());
    let username = field("username")
        .or_else(|| field("user"))
        .unwrap_or_default();
    let password = field("password").unwrap_or_default();
    Ok((username, password))
}

/// Resumen de una exportación o importación de la bóveda.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferSummary {
    pub format: String,
    pub path: String,
    pub entries: usize,
}

/// Exporta la bóveda abierta a JSON (fidelidad completa) o CSV (KeePassXC).
#[tauri::command]
pub async fn vault_export(
    state: State<'_, AppState>,
    format: String,
    path: String,
) -> CommandResult<TransferSummary> {
    let entries = {
        let mut session = lock_session(&state)?;
        let session = session.as_mut().ok_or_else(|| NO_SESSION.to_string())?;
        entries_to_rpc(session.vault.database())
    };
    let content = match format.as_str() {
        "json" => crate::transfer::entries_to_json(&entries)?,
        "csv" => crate::transfer::entries_to_csv(&entries)?,
        other => return Err(format!("formato no soportado: {other}")),
    };
    std::fs::write(&path, content)
        .map_err(|error| format!("no se pudo escribir el archivo: {error}"))?;
    Ok(TransferSummary {
        format,
        path,
        entries: entries.len(),
    })
}

/// Importa entradas desde JSON o CSV estilo KeePassXC y guarda la bóveda.
#[tauri::command]
pub async fn vault_import(
    app: AppHandle,
    state: State<'_, AppState>,
    format: String,
    path: String,
) -> CommandResult<TransferSummary> {
    let content = std::fs::read_to_string(&path)
        .map_err(|error| format!("no se pudo leer el archivo: {error}"))?;
    let writes = match format.as_str() {
        "json" => crate::transfer::json_to_entries(&content)?,
        "csv" => crate::transfer::csv_to_entries(&content)?,
        other => return Err(format!("formato no soportado: {other}")),
    };
    if writes.is_empty() {
        return Err("el archivo no contiene entradas importables".to_string());
    }
    let count = writes.len();
    {
        let mut session = lock_session(&state)?;
        let session = session.as_mut().ok_or_else(|| NO_SESSION.to_string())?;
        let db = session.vault.database_mut();
        let mut root = db.root_mut();
        for write in &writes {
            let mut created = root.add_entry();
            apply_write(&mut created, write);
        }
        backup_before_save(&app, &session.vault);
        session.vault.save().map_err(|error| error.to_string())?;
        state.watcher.note_saved();
    }
    Ok(TransferSummary {
        format,
        path,
        entries: count,
    })
}

/// Passkey enrolada, para la UI de ajustes.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PasskeyInfo {
    pub credential_id: String,
}

/// Arranca el enrolado de una passkey (requiere la bóveda abierta) y devuelve
/// la URL del navegador del sistema para la ceremonia WebAuthn.
#[tauri::command]
pub async fn passkey_enroll_start(
    app: AppHandle,
    state: State<'_, AppState>,
) -> CommandResult<String> {
    crate::passkey_server::start_enroll(&app, &state)
}

/// Arranca el diagnóstico PRF (create + get sobre la misma credencial) y
/// devuelve la URL del navegador del sistema. No requiere la bóveda abierta.
#[tauri::command]
pub async fn passkey_diagnose_start(
    app: AppHandle,
    state: State<'_, AppState>,
) -> CommandResult<String> {
    crate::passkey_server::start_diagnose(&app, &state)
}

/// Arranca el desbloqueo con passkey de un vault y devuelve la URL del
/// navegador del sistema para la ceremonia WebAuthn.
#[tauri::command]
pub async fn passkey_unlock_start(
    app: AppHandle,
    state: State<'_, AppState>,
    vault_path: String,
) -> CommandResult<String> {
    crate::passkey_server::start_unlock(&app, &state, Path::new(&vault_path))
}

/// Cancela el flujo WebAuthn en curso (el servidor loopback se cierra).
#[tauri::command]
pub async fn passkey_cancel(state: State<'_, AppState>) -> CommandResult<()> {
    state
        .passkey_cancel
        .store(true, std::sync::atomic::Ordering::SeqCst);
    Ok(())
}

/// Lista las passkeys enroladas de un vault (sidecar ausente → lista vacía).
#[tauri::command]
pub async fn passkey_list(vault_path: String) -> CommandResult<Vec<PasskeyInfo>> {
    let path = PasskeySidecar::sidecar_path(Path::new(&vault_path));
    if !path.exists() {
        return Ok(Vec::new());
    }
    let sidecar = PasskeySidecar::load(&path).map_err(|error| error.to_string())?;
    Ok(sidecar
        .credentials
        .iter()
        .map(|record| PasskeyInfo {
            credential_id: record.credential_id.clone(),
        })
        .collect())
}

/// Revoca una passkey; si no queda ninguna, elimina el sidecar.
#[tauri::command]
pub async fn passkey_revoke(vault_path: String, credential_id: String) -> CommandResult<()> {
    let path = PasskeySidecar::sidecar_path(Path::new(&vault_path));
    if !path.exists() {
        return Ok(());
    }
    let mut sidecar = PasskeySidecar::load(&path).map_err(|error| error.to_string())?;
    if sidecar.revoke(&credential_id) {
        if sidecar.credentials.is_empty() {
            std::fs::remove_file(&path).map_err(|error| error.to_string())?;
        } else {
            sidecar.save(&path).map_err(|error| error.to_string())?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn tray_set_enabled(app: AppHandle, enabled: bool) {
    crate::tray::set_enabled(&app, enabled);
}

#[tauri::command]
pub fn tray_set_menu(
    app: AppHandle,
    main: String,
    lock: String,
    quit: String,
    docs: String,
    settings: String,
) {
    crate::tray::set_menu(
        &app,
        crate::tray::TrayLabels {
            toggle: main,
            lock,
            quit,
            docs,
            settings,
        },
    );
}

/// Define si cerrar la ventana la minimiza en vez de salir (ajuste del frontend).
#[tauri::command]
pub fn window_set_close_behavior(minimize: bool, state: State<'_, AppState>) {
    if let Ok(mut flag) = state.close_minimize.lock() {
        *flag = minimize;
    }
}

/// Sincroniza los ajustes que se evalúan en Rust al minimizar la ventana
/// (WebKitGTK pausa el JS minimizado, el sondeo vive en un hilo nativo).
#[tauri::command]
pub fn window_set_minimize_behavior(hide: bool, lock: bool, state: State<'_, AppState>) {
    if let Ok(mut flag) = state.hide_on_minimize.lock() {
        *flag = hide;
    }
    if let Ok(mut flag) = state.lock_on_minimize.lock() {
        *flag = lock;
    }
}

fn parse_entry_id(id: &str) -> Result<EntryId, String> {
    Uuid::parse_str(id)
        .map(EntryId::from)
        .map_err(|_| INVALID_ENTRY_ID.to_string())
}

fn parse_group_id(id: &str) -> Result<GroupId, String> {
    Uuid::parse_str(id)
        .map(GroupId::from)
        .map_err(|_| INVALID_GROUP_ID.to_string())
}

#[tauri::command]
pub async fn groups_list(state: State<'_, AppState>) -> CommandResult<Vec<RpcGroup>> {
    let session = lock_session(&state)?;
    let session = session.as_ref().ok_or_else(|| NO_SESSION.to_string())?;
    Ok(groups_to_rpc(session.vault.database()))
}

/// Crea una carpeta (grupo KDBX) dentro de otra o en la raíz y guarda la bóveda.
#[tauri::command]
pub async fn group_create(
    app: AppHandle,
    state: State<'_, AppState>,
    name: String,
    parent: Option<String>,
) -> CommandResult<RpcGroup> {
    let name = name.trim().to_string();
    if name.is_empty() {
        return Err(GROUP_NAME_EMPTY.to_string());
    }
    let parent_id = parent.as_deref().map(parse_group_id).transpose()?;
    let mut session = lock_session(&state)?;
    let session = session.as_mut().ok_or_else(|| NO_SESSION.to_string())?;

    let rpc = {
        let db = session.vault.database_mut();
        let mut container = match parent_id {
            Some(parent_id) => db
                .group_mut(parent_id)
                .ok_or_else(|| GROUP_NOT_FOUND.to_string())?,
            None => db.root_mut(),
        };
        let mut created = container.add_group();
        created.name = name.clone();
        RpcGroup {
            id: created.id().uuid().to_string(),
            name,
            parent: parent_id.map(|parent_id| parent_id.uuid().to_string()),
        }
    };

    backup_before_save(&app, &session.vault);
    session.vault.save().map_err(|error| error.to_string())?;
    state.watcher.note_saved();
    Ok(rpc)
}

/// Crea una entrada en la carpeta pedida (o en la raíz) y guarda la bóveda.
#[tauri::command]
pub async fn entry_create(
    app: AppHandle,
    state: State<'_, AppState>,
    entry: EntryWrite,
) -> CommandResult<RpcEntry> {
    let mut session = lock_session(&state)?;
    let session = session.as_mut().ok_or_else(|| NO_SESSION.to_string())?;

    let db = session.vault.database_mut();
    let mut container = match entry.group.as_deref() {
        Some(group) => db
            .group_mut(parse_group_id(group)?)
            .ok_or_else(|| GROUP_NOT_FOUND.to_string())?,
        None => db.root_mut(),
    };
    let mut created = container.add_entry();
    apply_write(&mut created, &entry);
    let rpc = entry_to_rpc(created.as_ref());

    backup_before_save(&app, &session.vault);
    session.vault.save().map_err(|error| error.to_string())?;
    state.watcher.note_saved();
    Ok(rpc)
}

/// Reescribe los campos de una entrada existente y guarda la bóveda.
#[tauri::command]
pub async fn entry_update(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    entry: EntryWrite,
) -> CommandResult<RpcEntry> {
    let entry_id = parse_entry_id(&id)?;
    let mut session = lock_session(&state)?;
    let session = session.as_mut().ok_or_else(|| NO_SESSION.to_string())?;

    let root_id = session.vault.database().root().id();
    let db = session.vault.database_mut();
    let mut target = db
        .entry_mut(entry_id)
        .ok_or_else(|| ENTRY_NOT_FOUND.to_string())?;
    apply_write(&mut target, &entry);
    let desired = entry
        .group
        .as_deref()
        .map(parse_group_id)
        .transpose()?
        .unwrap_or(root_id);
    if target.parent_mut().id() != desired {
        target.move_to(desired).map_err(|error| error.to_string())?;
    }
    let rpc = entry_to_rpc(target.as_ref());

    backup_before_save(&app, &session.vault);
    session.vault.save().map_err(|error| error.to_string())?;
    state.watcher.note_saved();
    Ok(rpc)
}

/// Elimina una entrada de la base y guarda la bóveda.
#[tauri::command]
pub async fn entry_delete(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    permanent: Option<bool>,
) -> CommandResult<()> {
    let entry_id = parse_entry_id(&id)?;
    let mut session = lock_session(&state)?;
    let session = session.as_mut().ok_or_else(|| NO_SESSION.to_string())?;

    let db = session.vault.database_mut();
    let recycle = permanent != Some(true)
        && db.meta.recyclebin_enabled.unwrap_or(false)
        && !entry_in_recyclebin(db, entry_id);
    if recycle {
        let bin = match recyclebin_group_id(db) {
            Some(id) => id,
            None => {
                let mut root = db.root_mut();
                let mut created = root.add_group();
                created.name = RECYCLE_BIN_NAME.to_string();
                let id = created.id();
                db.meta.recyclebin_uuid = Some(id.uuid());
                db.meta.recyclebin_changed = Some(Utc::now().naive_utc());
                id
            }
        };
        let mut entry = db
            .entry_mut(entry_id)
            .ok_or_else(|| ENTRY_NOT_FOUND.to_string())?;
        let origin = entry.as_ref().parent().id();
        entry.set_unprotected(MARKER_RECYCLE_ORIGIN, origin.uuid().to_string().as_str());
        entry.move_to(bin).map_err(|error| error.to_string())?;
    } else {
        db.entry_mut(entry_id)
            .ok_or_else(|| ENTRY_NOT_FOUND.to_string())?
            .remove();
    }

    backup_before_save(&app, &session.vault);
    session.vault.save().map_err(|error| error.to_string())?;
    state.watcher.note_saved();
    Ok(())
}

/// Estado de la papelera de reciclaje (grupo especial de KDBX referenciado por los metadatos).
#[derive(Serialize)]
pub struct RecycleBinInfo {
    pub enabled: bool,
    pub id: Option<String>,
    pub name: Option<String>,
    pub count: usize,
}

const RECYCLEBIN_NOT_FOUND: &str = "la bóveda no tiene papelera de reciclaje";
const RECYCLE_BIN_NAME: &str = "Recycle bin";

/// Identificador del grupo de la papelera, si los metadatos lo referencian.
fn recyclebin_group_id(db: &Database) -> Option<GroupId> {
    db.meta.recyclebin_uuid.map(GroupId::from_uuid)
}

/// Recoge en `out` los ids de las entradas con `tag`, recorriendo el árbol en
/// modo de solo lectura.
fn collect_tagged_entry_ids(db: &Database, group_id: GroupId, tag: &str, out: &mut Vec<EntryId>) {
    let Some(group) = db.group(group_id) else {
        return;
    };
    for id in group.entry_ids() {
        if db
            .entry(id)
            .is_some_and(|entry| entry.tags.iter().any(|current| current == tag))
        {
            out.push(id);
        }
    }
    for child in group.group_ids() {
        collect_tagged_entry_ids(db, child, tag, out);
    }
}

/// Reemplaza `tag` por `replacement` (o la elimina si es `None`) en una lista de
/// tags. Devuelve `true` si la lista contenía la tag.
fn apply_tag_update(tags: &mut Vec<String>, tag: &str, replacement: Option<&str>) -> bool {
    if !tags.iter().any(|current| current == tag) {
        return false;
    }
    tags.retain(|current| current != tag);
    if let Some(new_tag) = replacement {
        tags.push(new_tag.to_string());
    }
    true
}

/// Renombra o elimina una tag en todas las entradas de la bóveda con una sola
/// escritura en disco. Devuelve cuántas entradas quedaron afectadas.
#[tauri::command]
pub async fn entries_update_tag(
    _app: AppHandle,
    state: State<'_, AppState>,
    tag: String,
    replacement: Option<String>,
) -> CommandResult<usize> {
    let mut session = lock_session(&state)?;
    let session = session.as_mut().ok_or_else(|| NO_SESSION.to_string())?;

    let root_id = session.vault.database().root().id();
    let mut ids = Vec::new();
    collect_tagged_entry_ids(session.vault.database(), root_id, &tag, &mut ids);

    let db = session.vault.database_mut();
    let mut affected = 0;
    for id in ids {
        let Some(mut entry) = db.entry_mut(id) else {
            continue;
        };
        if apply_tag_update(&mut entry.tags, &tag, replacement.as_deref()) {
            affected += 1;
        }
    }
    if affected > 0 {
        session.vault.save().map_err(|error| error.to_string())?;
    }
    Ok(affected)
}

/// `true` si la entrada vive dentro del grupo de la papelera.
fn entry_in_recyclebin(db: &Database, entry_id: EntryId) -> bool {
    let Some(bin) = recyclebin_group_id(db) else {
        return false;
    };
    db.entry(entry_id)
        .is_some_and(|entry| entry.parent().id() == bin)
}

/// Entradas y subgrupos directos de la papelera (lo que elimina «vaciar papelera»).
fn recyclebin_children(db: &Database) -> Option<(Vec<EntryId>, Vec<GroupId>)> {
    let group = db.group(recyclebin_group_id(db)?)?;
    Some((group.entry_ids().collect(), group.group_ids().collect()))
}

/// Devuelve el estado de la papelera del archivo abierto.
#[tauri::command]
pub async fn recyclebin_info(state: State<'_, AppState>) -> CommandResult<RecycleBinInfo> {
    let session = lock_session(&state)?;
    let session = session.as_ref().ok_or_else(|| NO_SESSION.to_string())?;
    let db = session.vault.database();
    let bin = recyclebin_group_id(db);
    let (name, count) = match bin.and_then(|id| db.group(id)) {
        Some(group) => (Some(group.name.clone()), group.entry_ids().count()),
        None => (None, 0),
    };
    Ok(RecycleBinInfo {
        enabled: db.meta.recyclebin_enabled.unwrap_or(false),
        id: bin.map(|id| id.to_string()),
        name,
        count,
    })
}

/// Devuelve una entrada de la papelera a su carpeta original (o a la raíz si no se conoce).
#[tauri::command]
pub async fn entry_restore(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    group: Option<String>,
) -> CommandResult<()> {
    let entry_id = parse_entry_id(&id)?;
    let mut session = lock_session(&state)?;
    let session = session.as_mut().ok_or_else(|| NO_SESSION.to_string())?;

    let db = session.vault.database_mut();
    let stored_origin = db
        .entry(entry_id)
        .and_then(|entry| entry.get(MARKER_RECYCLE_ORIGIN).map(str::to_owned));
    let destination = group
        .as_deref()
        .and_then(|raw| parse_group_id(raw).ok())
        .or_else(|| {
            stored_origin
                .as_deref()
                .and_then(|raw| parse_group_id(raw).ok())
        });
    let root_id = db.root().id();
    let destination = match destination {
        Some(group_id) if db.group(group_id).is_some() => group_id,
        _ => root_id,
    };
    let mut entry = db
        .entry_mut(entry_id)
        .ok_or_else(|| ENTRY_NOT_FOUND.to_string())?;
    entry
        .move_to(destination)
        .map_err(|error| error.to_string())?;
    entry.fields.remove(MARKER_RECYCLE_ORIGIN);

    backup_before_save(&app, &session.vault);
    session.vault.save().map_err(|error| error.to_string())?;
    state.watcher.note_saved();
    Ok(())
}

/// Vacía la papelera: borra sus entradas y subgrupos directos.
#[tauri::command]
pub async fn recyclebin_empty(app: AppHandle, state: State<'_, AppState>) -> CommandResult<()> {
    let mut session = lock_session(&state)?;
    let session = session.as_mut().ok_or_else(|| NO_SESSION.to_string())?;

    let db = session.vault.database_mut();
    let (entry_ids, group_ids) = recyclebin_children(db).ok_or(RECYCLEBIN_NOT_FOUND)?;
    for entry_id in entry_ids {
        if let Some(entry) = db.entry_mut(entry_id) {
            entry.remove();
        }
    }
    for group_id in group_ids {
        if let Some(group) = db.group_mut(group_id) {
            group.remove();
        }
    }

    backup_before_save(&app, &session.vault);
    session.vault.save().map_err(|error| error.to_string())?;
    state.watcher.note_saved();
    Ok(())
}

/// Cambia el nombre de una carpeta.
#[tauri::command]
pub async fn group_rename(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    name: String,
) -> CommandResult<()> {
    let group_id = parse_group_id(&id)?;
    let name = name.trim();
    if name.is_empty() {
        return Err(GROUP_NAME_EMPTY.to_string());
    }
    let mut session = lock_session(&state)?;
    let session = session.as_mut().ok_or_else(|| NO_SESSION.to_string())?;

    let db = session.vault.database_mut();
    let mut group = db
        .group_mut(group_id)
        .ok_or_else(|| GROUP_NOT_FOUND.to_string())?;
    group.name = name.to_string();

    backup_before_save(&app, &session.vault);
    session.vault.save().map_err(|error| error.to_string())?;
    state.watcher.note_saved();
    Ok(())
}

/// Elimina una carpeta con todo su contenido, como KeePassXC.
#[tauri::command]
pub async fn group_delete(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> CommandResult<()> {
    let group_id = parse_group_id(&id)?;
    let mut session = lock_session(&state)?;
    let session = session.as_mut().ok_or_else(|| NO_SESSION.to_string())?;

    let db = session.vault.database_mut();
    let group = db
        .group_mut(group_id)
        .ok_or_else(|| GROUP_NOT_FOUND.to_string())?;
    group.remove();

    backup_before_save(&app, &session.vault);
    session.vault.save().map_err(|error| error.to_string())?;
    state.watcher.note_saved();
    Ok(())
}

/// Clona una carpeta (con sus subcarpetas y entradas) junto a la original.
#[tauri::command]
pub async fn group_clone(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> CommandResult<()> {
    let group_id = parse_group_id(&id)?;
    let mut session = lock_session(&state)?;
    let session = session.as_mut().ok_or_else(|| NO_SESSION.to_string())?;

    let db = session.vault.database_mut();
    let parent_id = match db.group(group_id) {
        Some(group) => group.parent().map(|parent| parent.id()),
        None => None,
    }
    .ok_or_else(|| GROUP_NOT_FOUND.to_string())?;
    clone_group(db, group_id, parent_id)?;

    backup_before_save(&app, &session.vault);
    session.vault.save().map_err(|error| error.to_string())?;
    state.watcher.note_saved();
    Ok(())
}

/// Copia recursiva de una carpeta: nombre, subcarpetas, entradas y tags.
fn clone_group(
    db: &mut Database,
    source_id: GroupId,
    parent_id: GroupId,
) -> Result<GroupId, String> {
    let new_id = {
        let mut parent = db
            .group_mut(parent_id)
            .ok_or_else(|| GROUP_NOT_FOUND.to_string())?;
        parent.add_group().id()
    };
    let (name, child_groups, entry_ids) = {
        let source = db
            .group(source_id)
            .ok_or_else(|| GROUP_NOT_FOUND.to_string())?;
        (
            source.name.clone(),
            source.group_ids().collect::<Vec<GroupId>>(),
            source.entry_ids().collect::<Vec<EntryId>>(),
        )
    };
    {
        let mut copy = db
            .group_mut(new_id)
            .ok_or_else(|| GROUP_NOT_FOUND.to_string())?;
        copy.name = name;
    }
    for child in child_groups {
        clone_group(db, child, new_id)?;
    }
    for entry_id in entry_ids {
        let (fields, tags) = match db.entry(entry_id) {
            Some(entry) => (
                entry
                    .fields
                    .iter()
                    .map(|(key, value)| (key.clone(), value.clone()))
                    .collect::<Vec<(String, keepass::db::Value<String>)>>(),
                entry.tags.clone(),
            ),
            None => continue,
        };
        let mut parent = db
            .group_mut(new_id)
            .ok_or_else(|| GROUP_NOT_FOUND.to_string())?;
        let mut copy = parent.add_entry();
        for (key, value) in fields {
            copy.set(key, value);
        }
        copy.tags = tags;
    }
    Ok(new_id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use keepass::db::Database;

    #[test]
    fn apply_tag_update_renombrar_eliminar_y_sin_efecto() {
        let mut tags = vec!["dev".to_string(), "prod".to_string()];
        assert!(apply_tag_update(&mut tags, "dev", Some("devops")));
        assert_eq!(tags, vec!["prod".to_string(), "devops".to_string()]);
        assert!(apply_tag_update(&mut tags, "prod", None));
        assert_eq!(tags, vec!["devops".to_string()]);
        assert!(!apply_tag_update(&mut tags, "fantasma", Some("x")));
        assert_eq!(tags, vec!["devops".to_string()]);
    }

    #[test]
    fn la_papelera_detecta_sus_entradas_y_vaciar_elimina_sus_hijos() {
        let mut db = Database::new();
        let bin_id = {
            let mut root = db.root_mut();
            let mut bin = root.add_group();
            bin.name = "Recycle bin".to_string();
            bin.id()
        };
        db.meta.recyclebin_enabled = Some(true);
        db.meta.recyclebin_uuid = Some(bin_id.uuid());

        let entry_id = {
            let mut group = db.group_mut(bin_id).expect("papelera");
            group.add_entry().id()
        };

        assert!(entry_in_recyclebin(&db, entry_id));
        let (entries, groups) = recyclebin_children(&db).expect("hijos");
        assert_eq!(entries, vec![entry_id]);
        assert!(groups.is_empty());

        let root_id = db.root().id();
        db.entry_mut(entry_id)
            .expect("entrada")
            .move_to(root_id)
            .expect("mover");
        assert!(!entry_in_recyclebin(&db, entry_id));

        db.entry_mut(entry_id)
            .expect("entrada")
            .move_to(bin_id)
            .expect("mover");
        let (entries, groups) = recyclebin_children(&db).expect("hijos");
        for entry in entries {
            db.entry_mut(entry).expect("entrada").remove();
        }
        for group in groups {
            db.group_mut(group).expect("grupo").remove();
        }
        assert!(recyclebin_children(&db).expect("hijos").0.is_empty());
    }

    #[test]
    fn clonar_copia_nombre_hijos_y_entradas_y_eliminar_borra_sola_la_original() {
        let mut db = Database::new();
        let base = {
            let mut root = db.root_mut();
            let mut group = root.add_group();
            group.name = "Cikume".to_string();
            group.id()
        };
        let inner = {
            let mut parent = db.group_mut(base).expect("carpeta cikume");
            let mut group = parent.add_group();
            group.name = "srac".to_string();
            group.id()
        };
        {
            let mut group = db.group_mut(inner).expect("carpeta srac");
            let mut entry = group.add_entry();
            entry.set_unprotected(keepass::db::fields::TITLE, "A");
            entry.tags = vec!["dev".to_string()];
        }

        let root_id = db.root().id();
        let copy = clone_group(&mut db, base, root_id).expect("clonar");
        assert_eq!(db.group(copy).expect("copia").name, "Cikume");
        let copy_child = db
            .group(copy)
            .expect("copia")
            .group_ids()
            .next()
            .expect("subcarpeta");
        assert_eq!(db.group(copy_child).expect("subcarpeta").name, "srac");
        let copy_entry = db
            .group(copy_child)
            .expect("subcarpeta")
            .entry_ids()
            .next()
            .expect("entrada");
        let copied = db.entry(copy_entry).expect("entrada copiada");
        assert_eq!(copied.get(keepass::db::fields::TITLE), Some("A"));
        assert_eq!(copied.tags, vec!["dev".to_string()]);

        db.group_mut(base).expect("original").remove();
        assert!(db.group(base).is_none());
        assert!(db.group(copy).is_some());
        assert!(db.entry(copy_entry).is_some());
    }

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

    #[test]
    fn validate_backup_settings_acepta_los_valores_por_defecto() {
        assert!(validate_backup_settings(&BackupSettings::default()).is_ok());
    }

    #[test]
    fn validate_backup_settings_rechaza_formatos_y_directorios_invalidos() {
        assert!(
            validate_backup_settings(&BackupSettings {
                name_format: "  ".to_string(),
                ..BackupSettings::default()
            })
            .is_err()
        );

        assert!(
            validate_backup_settings(&BackupSettings {
                name_format: "a/b.kdbx".to_string(),
                ..BackupSettings::default()
            })
            .is_err()
        );

        assert!(
            validate_backup_settings(&BackupSettings {
                max_backups: 1001,
                ..BackupSettings::default()
            })
            .is_err()
        );

        assert!(
            validate_backup_settings(&BackupSettings {
                directory: "relativo".to_string(),
                ..BackupSettings::default()
            })
            .is_err()
        );

        assert!(
            validate_backup_settings(&BackupSettings {
                directory: "/tmp/backups".to_string(),
                ..BackupSettings::default()
            })
            .is_ok()
        );
    }
}

#[cfg(test)]
mod trash_tests {
    use super::trash_path;

    #[test]
    fn rejects_missing_non_kdbx_and_open_vault() {
        let dir = tempfile::tempdir().unwrap();
        let missing = dir.path().join("no-existe.kdbx");
        assert!(trash_path(&missing, None).is_err());

        let txt = dir.path().join("notas.txt");
        std::fs::write(&txt, "hola").unwrap();
        assert!(trash_path(&txt, None).is_err());

        let vault = dir.path().join("abierta.kdbx");
        std::fs::write(&vault, "kdbx").unwrap();
        assert!(trash_path(&vault, Some(&vault)).is_err());
        assert!(vault.exists());
    }

    #[test]
    fn moves_file_to_xdg_trash() {
        let dir = tempfile::tempdir().unwrap();
        let home = dir.path().join("home");
        std::fs::create_dir_all(&home).unwrap();
        let file = home.join("vieja.kdbx");
        std::fs::write(&file, "kdbx").unwrap();

        unsafe {
            std::env::set_var("HOME", &home);
            std::env::set_var("XDG_DATA_HOME", home.join(".local/share"));
        }
        let result = trash_path(&file, None);
        unsafe {
            std::env::remove_var("HOME");
            std::env::remove_var("XDG_DATA_HOME");
        }

        result.unwrap();
        assert!(!file.exists());
        let trash_files = home.join(".local/share/Trash/files/vieja.kdbx");
        let trash_info = home.join(".local/share/Trash/info/vieja.kdbx.trashinfo");
        assert!(trash_files.exists() || trash_info.exists());
    }
}
