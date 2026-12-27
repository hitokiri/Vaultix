use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime};

use tauri::{AppHandle, Emitter};

pub const VAULT_FILE_CHANGED_EVENT: &str = "vault-file-changed";
const POLL_INTERVAL: Duration = Duration::from_secs(2);

#[derive(Default)]
pub struct FileWatcher {
    inner: Mutex<WatcherInner>,
}

#[derive(Default)]
struct WatcherInner {
    path: Option<PathBuf>,
    last_mtime: Option<SystemTime>,
}

fn modified_time(path: &Path) -> Option<SystemTime> {
    std::fs::metadata(path)
        .and_then(|meta| meta.modified())
        .ok()
}

impl FileWatcher {
    pub fn set_path(&self, path: &Path) {
        let mut inner = self.lock_inner();
        inner.last_mtime = modified_time(path);
        inner.path = Some(path.to_path_buf());
    }

    pub fn clear(&self) {
        let mut inner = self.lock_inner();
        inner.path = None;
        inner.last_mtime = None;
    }

    pub fn note_saved(&self) {
        let mut inner = self.lock_inner();
        if let Some(path) = inner.path.as_ref() {
            inner.last_mtime = modified_time(path);
        }
    }

    pub fn poll(&self) -> Option<PathBuf> {
        let mut inner = self.lock_inner();
        let path = inner.path.clone()?;
        let mtime = modified_time(&path)?;
        if inner.last_mtime.is_none() || inner.last_mtime == Some(mtime) {
            inner.last_mtime = Some(mtime);
            return None;
        }
        inner.last_mtime = Some(mtime);
        Some(path)
    }

    fn lock_inner(&self) -> std::sync::MutexGuard<'_, WatcherInner> {
        self.inner.lock().unwrap_or_else(|error| error.into_inner())
    }
}

pub fn spawn(app: AppHandle, watcher: Arc<FileWatcher>) {
    std::thread::Builder::new()
        .name("vault-file-watch".to_string())
        .spawn(move || {
            loop {
                std::thread::sleep(POLL_INTERVAL);
                if let Some(path) = watcher.poll() {
                    let _ = app.emit(
                        VAULT_FILE_CHANGED_EVENT,
                        serde_json::json!({ "path": path.display().to_string() }),
                    );
                }
            }
        })
        .expect("no se pudo iniciar el monitor de cambios del archivo");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::File;
    use std::time::UNIX_EPOCH;

    fn bump_mtime(path: &Path) {
        let file = File::options()
            .write(true)
            .open(path)
            .expect("abrir archivo");
        file.set_modified(UNIX_EPOCH + Duration::from_secs(1_000))
            .expect("actualizar mtime");
    }

    #[test]
    fn poll_no_senala_nada_mientras_el_archivo_no_cambia() {
        let dir = tempfile::tempdir().expect("directorio temporal");
        let path = dir.path().join("vault.kdbx");
        std::fs::write(&path, b"contenido").expect("escribir archivo");
        let watcher = FileWatcher::default();
        watcher.set_path(&path);

        assert!(watcher.poll().is_none());
        assert!(watcher.poll().is_none());
    }

    #[test]
    fn poll_senala_un_cambio_externo_solo_una_vez() {
        let dir = tempfile::tempdir().expect("directorio temporal");
        let path = dir.path().join("vault.kdbx");
        std::fs::write(&path, b"contenido").expect("escribir archivo");
        let watcher = FileWatcher::default();
        watcher.set_path(&path);
        bump_mtime(&path);

        assert_eq!(watcher.poll().as_deref(), Some(path.as_path()));
        assert!(watcher.poll().is_none());
    }

    #[test]
    fn note_saved_absorbe_el_cambio_propio() {
        let dir = tempfile::tempdir().expect("directorio temporal");
        let path = dir.path().join("vault.kdbx");
        std::fs::write(&path, b"contenido").expect("escribir archivo");
        let watcher = FileWatcher::default();
        watcher.set_path(&path);
        bump_mtime(&path);

        watcher.note_saved();
        assert!(watcher.poll().is_none());
    }

    #[test]
    fn clear_deja_de_senalar_cambios() {
        let dir = tempfile::tempdir().expect("directorio temporal");
        let path = dir.path().join("vault.kdbx");
        std::fs::write(&path, b"contenido").expect("escribir archivo");
        let watcher = FileWatcher::default();
        watcher.set_path(&path);
        watcher.clear();
        bump_mtime(&path);

        assert!(watcher.poll().is_none());
    }

    #[test]
    fn poll_sin_sesion_o_sin_archivo_no_falla() {
        let watcher = FileWatcher::default();
        assert!(watcher.poll().is_none());

        let dir = tempfile::tempdir().expect("directorio temporal");
        watcher.set_path(&dir.path().join("fantasma.kdbx"));
        assert!(watcher.poll().is_none());
    }
}
