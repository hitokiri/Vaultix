use keyring::v1::{Entry, Error};

type CommandResult<T> = Result<T, String>;

const KEYCHAIN_SERVICE: &str = "vaultix";
const KEYCHAIN_TASK_FAILED: &str = "la tarea del keychain del sistema falló";

fn entry_for(path: &str) -> Result<Entry, String> {
    Entry::new(KEYCHAIN_SERVICE, path).map_err(|error| error.to_string())
}

fn keychain_error(error: Error) -> String {
    format!("no se pudo usar el keychain del sistema: {error}")
}

#[tauri::command]
pub async fn keychain_available() -> bool {
    tauri::async_runtime::spawn_blocking(|| Entry::store_status().is_ok())
        .await
        .unwrap_or(false)
}

#[tauri::command]
pub async fn keychain_store(path: String, password: String) -> CommandResult<()> {
    tauri::async_runtime::spawn_blocking(move || {
        let entry = entry_for(&path)?;
        entry.set_password(&password).map_err(keychain_error)
    })
    .await
    .map_err(|_| KEYCHAIN_TASK_FAILED.to_string())??;
    Ok(())
}

#[tauri::command]
pub async fn keychain_read(path: String) -> CommandResult<Option<String>> {
    tauri::async_runtime::spawn_blocking(move || {
        let entry = entry_for(&path)?;
        entry.get_password().map(Some).map_err(keychain_error)
    })
    .await
    .map_err(|_| KEYCHAIN_TASK_FAILED.to_string())?
}

#[tauri::command]
pub async fn keychain_delete(path: String) -> CommandResult<()> {
    tauri::async_runtime::spawn_blocking(move || {
        let entry = entry_for(&path)?;
        entry.delete_credential().map_err(keychain_error)
    })
    .await
    .map_err(|_| KEYCHAIN_TASK_FAILED.to_string())??;
    Ok(())
}
