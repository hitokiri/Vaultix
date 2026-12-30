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
    /// `true` cuando cerrar la ventana debe minimizarla en vez de salir
    /// (ajuste «Minimizar en vez de salir al cerrar la ventana»).
    pub close_minimize: Mutex<bool>,
    /// Ajustes que deben evaluarse en Rust: WebKitGTK pausa el JS cuando la
    /// ventana está minimizada, así que el sondeo vive en un hilo nativo.
    /// `hide_on_minimize`: ocultar la ventana al minimizarla;
    /// `lock_on_minimize`: bloquear la bóveda al minimizarla.
    pub hide_on_minimize: Mutex<bool>,
    pub lock_on_minimize: Mutex<bool>,
}
