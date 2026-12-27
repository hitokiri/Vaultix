use std::time::Duration;

use tauri::AppHandle;

pub const SESSION_LOCK_EVENT: &str = "system-session-lock";
const POLL_INTERVAL: Duration = Duration::from_secs(2);

pub fn spawn(app: AppHandle) {
    #[cfg(target_os = "linux")]
    std::thread::Builder::new()
        .name("session-lock-monitor".to_string())
        .spawn(move || linux::monitor(app))
        .expect("no se pudo iniciar el monitor de sesión");
    #[cfg(not(target_os = "linux"))]
    let _ = app;
}

#[cfg(target_os = "linux")]
mod linux {
    use super::{POLL_INTERVAL, SESSION_LOCK_EVENT};
    use tauri::{AppHandle, Emitter};
    use zbus::blocking::{Connection, Proxy};
    use zbus::zvariant::OwnedObjectPath;

    pub fn monitor(app: AppHandle) {
        let Ok(connection) = Connection::system() else {
            return;
        };
        let Some(session_path) = discover_session(&connection) else {
            return;
        };
        let Ok(session) = Proxy::new(
            &connection,
            "org.freedesktop.login1",
            session_path.as_str(),
            "org.freedesktop.login1.Session",
        ) else {
            return;
        };
        let mut last_locked: Option<bool> = None;
        loop {
            std::thread::sleep(POLL_INTERVAL);
            let Ok(locked) = session.get_property::<bool>("LockedHint") else {
                continue;
            };
            if last_locked == Some(locked) {
                continue;
            }
            last_locked = Some(locked);
            let _ = app.emit(SESSION_LOCK_EVENT, serde_json::json!({ "locked": locked }));
        }
    }

    fn discover_session(connection: &Connection) -> Option<String> {
        let manager = Proxy::new(
            connection,
            "org.freedesktop.login1",
            "/org/freedesktop/login1",
            "org.freedesktop.login1.Manager",
        )
        .ok()?;
        let session: Result<OwnedObjectPath, _> =
            manager.call("GetSessionByPID", &std::process::id());
        if let Ok(path) = session {
            return Some(path.to_string());
        }
        session_path_from_env()
    }

    fn session_path_from_env() -> Option<String> {
        let id = std::env::var("XDG_SESSION_ID").ok()?;
        if id.is_empty() || !id.chars().all(|char| char.is_ascii_alphanumeric()) {
            return None;
        }
        Some(format!("/org/freedesktop/login1/session/{id}"))
    }
}
