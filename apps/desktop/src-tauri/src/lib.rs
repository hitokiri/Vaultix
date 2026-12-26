mod commands;
mod mapping;
mod recent;
mod state;
mod wifi;

use std::sync::Mutex;

use state::AppState;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState {
            session: Mutex::new(None),
        })
        .invoke_handler(tauri::generate_handler![
            commands::vault_open,
            commands::vault_create,
            commands::vault_save,
            commands::vault_close,
            commands::entries_list,
            commands::entry_create,
            commands::entry_update,
            commands::entry_delete,
            commands::recent_list,
            commands::wifi_connect
        ])
        .run(tauri::generate_context!())
        .expect("error al iniciar Vaultix");
}
