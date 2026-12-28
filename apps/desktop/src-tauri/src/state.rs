use std::sync::{Arc, Mutex, atomic::AtomicBool};

use tauri::tray::TrayIcon;
use vaultix_core::{Vault, VaultSecret};

use crate::file_watch::FileWatcher;

/// Bóveda abierta con su llave maestra, lista para leer y guardar.
pub struct Session {
    pub vault: Vault,
    /// Credenciales originales con las que se abrió la bóveda; disponibles
    /// para envolver con passkeys (ver `passkey_server`).
    pub secret: VaultSecret,
}

/// Estado compartido de la aplicación Tauri.
#[derive(Default)]
pub struct AppState {
    pub session: Mutex<Option<Session>>,
    pub watcher: Arc<FileWatcher>,
    /// `true` cuando el icono de la bandeja del sistema se construyó con éxito.
    pub tray_active: Mutex<bool>,
    /// Icono de la bandeja cuando está disponible (para cambiar menú y visibilidad).
    pub tray: Mutex<Option<TrayIcon<tauri::Wry>>>,
    /// Agente SSH en ejecución, si el usuario lo arrancó (solo Linux/macOS).
    #[cfg(unix)]
    pub ssh_agent: Mutex<Option<crate::ssh_agent::AgentHandle>>,
    /// Se pone a `true` para cancelar un flujo WebAuthn en curso.
    pub passkey_cancel: Arc<AtomicBool>,
}
