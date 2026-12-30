use tauri::menu::{Menu, MenuBuilder, MenuItemBuilder};
use tauri::tray::TrayIconBuilder;
use tauri::{App, Emitter, Manager, Runtime};

use crate::session_lock;
use crate::state::AppState;

/// Evento con el que el menú de la bandeja pide al frontend abrir un modal.
pub const TRAY_COMMAND_EVENT: &str = "tray-command";

/// Etiquetas del menú de la bandeja, ya traducidas por el frontend.
pub struct TrayLabels {
    pub toggle: String,
    pub lock: String,
    pub quit: String,
    pub docs: String,
    pub settings: String,
}

pub fn default_labels() -> TrayLabels {
    TrayLabels {
        toggle: "Mostrar u ocultar Vaultix".to_string(),
        lock: "Bloquear la bóveda".to_string(),
        quit: "Salir".to_string(),
        docs: "Documentación".to_string(),
        settings: "Ajustes".to_string(),
    }
}

pub fn build_menu<R: Runtime, M: Manager<R>>(
    manager: &M,
    labels: &TrayLabels,
) -> tauri::Result<Menu<R>> {
    let show = MenuItemBuilder::with_id("toggle", &labels.toggle).build(manager)?;
    let lock = MenuItemBuilder::with_id("lock", &labels.lock).build(manager)?;
    let docs = MenuItemBuilder::with_id("docs", &labels.docs).build(manager)?;
    let settings = MenuItemBuilder::with_id("settings", &labels.settings).build(manager)?;
    let quit = MenuItemBuilder::with_id("quit", &labels.quit).build(manager)?;
    MenuBuilder::new(manager)
        .items(&[&show, &lock, &settings, &docs, &quit])
        .build()
}

/// Construye el icono de la bandeja del sistema con su menú.
/// Best-effort: en entornos sin bandeja (headless, shells sin SNI) el
/// fallo se registra y la app sigue funcionando con ventana sola.
pub fn spawn(app: &App) -> tauri::Result<()> {
    let menu = build_menu(app, &default_labels())?;

    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "toggle" => toggle_window(app),
            "lock" => {
                let _ = app.emit(
                    session_lock::SESSION_LOCK_EVENT,
                    serde_json::json!({ "locked": true }),
                );
            }
            "docs" => {
                let _ = app.emit(TRAY_COMMAND_EVENT, serde_json::json!({ "action": "docs" }));
            }
            "settings" => {
                let _ = app.emit(
                    TRAY_COMMAND_EVENT,
                    serde_json::json!({ "action": "settings" }),
                );
            }
            "quit" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.destroy();
                }
            }
            _ => {}
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    let tray = builder.build(app)?;
    let state = app.state::<AppState>();
    *state
        .tray
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner()) = Some(tray);
    *state
        .tray_active
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner()) = true;
    Ok(())
}

/// Activa o desactiva la visibilidad del icono (ajuste `trayIcon`).
pub fn set_enabled(app: &tauri::AppHandle, enabled: bool) {
    let state = app.state::<AppState>();
    let built = {
        let tray = state
            .tray
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if let Some(icon) = tray.as_ref() {
            let _ = icon.set_visible(enabled);
        }
        tray.is_some()
    };
    *state
        .tray_active
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner()) = built && enabled;
}

/// Reemplaza las etiquetas del menú (cambio de idioma en el frontend).
pub fn set_menu(app: &tauri::AppHandle, labels: TrayLabels) {
    let state = app.state::<AppState>();
    let tray = state
        .tray
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let Some(icon) = tray.as_ref() else {
        return;
    };
    if let Ok(menu) = build_menu(app, &labels) {
        let _ = icon.set_menu(Some(menu));
    }
}

fn toggle_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if window.is_visible().unwrap_or(false) {
            let _ = window.hide();
        } else {
            // unminimize primero: si no, el hilo de «ocultar al minimizar»
            // podría volver a ocultar la ventana entre show y unminimize.
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
        }
    }
}
