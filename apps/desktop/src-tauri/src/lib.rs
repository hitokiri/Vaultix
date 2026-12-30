mod auto_type;
mod azure;
mod backup;
mod commands;
mod custom_templates;
mod file_watch;
mod keychain;
mod mapping;
mod passkey_server;
mod recent;
mod session_lock;
#[cfg(unix)]
mod ssh_agent;
mod state;
mod transfer;
mod tray;
mod wifi;

use std::sync::{Arc, Mutex};

use tauri::{Emitter, Manager};

use file_watch::FileWatcher;
use state::AppState;

pub fn run() {
    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_opener::init());

    // VAULTIX_DISABLE_UPDATER=1 desactiva las actualizaciones automáticas (kill switch)
    if std::env::var("VAULTIX_DISABLE_UPDATER").is_err() {
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    }

    builder
        .manage(AppState {
            session: Mutex::new(None),
            watcher: Arc::new(FileWatcher::default()),
            tray_active: Mutex::new(false),
            tray: Mutex::new(None),
            #[cfg(unix)]
            ssh_agent: Mutex::new(None),
            passkey_cancel: Arc::new(std::sync::atomic::AtomicBool::new(false)),
        })
        .setup(|app| {
            session_lock::spawn(app.handle().clone());
            let watcher = app.state::<AppState>().watcher.clone();
            file_watch::spawn(app.handle().clone(), watcher);
            if let Err(error) = tray::spawn(app) {
                eprintln!("la bandeja del sistema no está disponible en este entorno: {error}");
            }
            use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
            if let Err(error) = app.global_shortcut().on_shortcut(
                auto_type::AUTO_TYPE_SHORTCUT,
                move |app, _, event| {
                    if event.state == ShortcutState::Pressed {
                        let _ = app.emit(auto_type::AUTO_TYPE_REQUEST_EVENT, ());
                    }
                },
            ) {
                eprintln!("el hotkey global de Auto-Type no está disponible: {error}");
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::vault_open,
            commands::vault_create,
            commands::vault_save,
            commands::vault_reload,
            commands::vault_close,
            commands::vault_kdf_info,
            commands::vault_transform_kdf,
            commands::backup_settings_get,
            commands::backup_settings_set,
            commands::entries_list,
            commands::entry_create,
            commands::entry_update,
            commands::entry_delete,
            commands::recent_list,
            commands::wifi_connect,
            commands::file_trash,
            commands::custom_templates_list,
            commands::custom_templates_save,
            commands::tray_active,
            commands::tray_set_enabled,
            commands::tray_set_menu,
            commands::ssh_agent_start,
            commands::ssh_agent_stop,
            commands::ssh_agent_status,
            commands::auto_type,
            commands::vault_export,
            commands::vault_import,
            commands::passkey_enroll_start,
            commands::passkey_diagnose_start,
            commands::passkey_unlock_start,
            commands::passkey_cancel,
            commands::passkey_list,
            commands::passkey_revoke,
            keychain::keychain_available,
            keychain::keychain_store,
            keychain::keychain_read,
            keychain::keychain_delete,
            azure::azure_status,
            azure::azure_login,
            azure::azure_logout,
            azure::azure_subscriptions,
            azure::azure_vaults_list,
            azure::azure_secrets_list,
            azure::azure_secret_get,
            azure::azure_secret_set,
            azure::azure_secret_set_attributes
        ])
        .run(tauri::generate_context!())
        .expect("error al iniciar Vaultix");
}
