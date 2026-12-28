use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::TrayIconBuilder;
use tauri::{App, Emitter, Manager};

use crate::session_lock;

/// Construye el icono de la bandeja del sistema con su menú.
/// Best-effort: en entornos sin bandeja (headless, shells sin SNI) el
/// fallo se registra y la app sigue funcionando con ventana sola.
pub fn spawn(app: &App) -> tauri::Result<()> {
    let show = MenuItemBuilder::with_id("toggle", "Mostrar u ocultar Vaultix").build(app)?;
    let lock = MenuItemBuilder::with_id("lock", "Bloquear la bóveda").build(app)?;
    let quit = MenuItemBuilder::with_id("quit", "Salir").build(app)?;
    let menu = MenuBuilder::new(app).items(&[&show, &lock, &quit]).build()?;

    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "toggle" => toggle_window(app),
            "lock" => {
                let _ = app.emit(session_lock::SESSION_LOCK_EVENT, serde_json::json!({ "locked": true }));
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

    builder.build(app)?;
    *app.state::<crate::state::AppState>().tray_active.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = true;
    Ok(())
}

fn toggle_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if window.is_visible().unwrap_or(false) {
            let _ = window.hide();
        } else {
            let _ = window.show();
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
    }
}