use std::sync::Mutex;

use vaultix_core::Vault;

/// Bóveda abierta con su llave maestra, lista para leer y guardar.
pub struct Session {
    pub vault: Vault,
}

/// Estado compartido de la aplicación Tauri.
#[derive(Default)]
pub struct AppState {
    pub session: Mutex<Option<Session>>,
}
