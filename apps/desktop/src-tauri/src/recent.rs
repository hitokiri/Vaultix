use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// Archivo de vault abierto recientemente, persistido entre sesiones.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentFile {
    pub path: String,
    pub name: String,
    pub opened_at: String,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RecentStore {
    files: Vec<RecentFile>,
}

pub const MAX_RECENTS: usize = 8;

pub fn store_path(config_dir: &Path) -> PathBuf {
    config_dir.join("recent.json")
}

/// Lee los recientes; un archivo ausente o corrupto se trata como lista vacía.
pub fn load(path: &Path) -> Vec<RecentFile> {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<RecentStore>(&raw).ok())
        .map(|store| store.files)
        .unwrap_or_default()
}

/// Registra un vault como abierto recientemente: deduplica por path,
/// mueve el más nuevo al frente y recorta a `MAX_RECENTS`.
/// Best-effort: los errores de disco se ignoran, los recientes no son críticos.
pub fn record(store_path: &Path, vault_path: &str, opened_at: &str) {
    let mut files = load(store_path);
    files.retain(|file| file.path != vault_path);
    files.insert(
        0,
        RecentFile {
            path: vault_path.to_owned(),
            name: file_name(vault_path),
            opened_at: opened_at.to_owned(),
        },
    );
    files.truncate(MAX_RECENTS);

    let store = RecentStore { files };
    if let Some(parent) = store_path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(&store) {
        let _ = std::fs::write(store_path, json);
    }
}

fn file_name(vault_path: &str) -> String {
    Path::new(vault_path)
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_else(|| vault_path.to_owned())
}

#[cfg(test)]
mod tests {
    use std::path::{Path, PathBuf};

    use super::{MAX_RECENTS, load, record, store_path};

    fn temp_store(tag: &str) -> PathBuf {
        let mut path = std::env::temp_dir();
        path.push(format!("vaultix-recent-{tag}-{}.json", std::process::id()));
        let _ = std::fs::remove_file(&path);
        path
    }

    #[test]
    fn load_missing_file_is_empty() {
        let store = temp_store("missing");
        assert!(load(&store).is_empty());
    }

    #[test]
    fn record_dedupes_moves_newest_first_and_caps() {
        let store = temp_store("record");

        record(&store, "/vaults/a.kdbx", "2026-12-25T10:00:00+00:00");
        record(&store, "/vaults/b.kdbx", "2026-12-25T10:01:00+00:00");
        record(&store, "/vaults/a.kdbx", "2026-12-25T10:02:00+00:00");

        let files = load(&store);
        assert_eq!(files.len(), 2);
        assert_eq!(files[0].path, "/vaults/a.kdbx");
        assert_eq!(files[0].name, "a.kdbx");
        assert_eq!(files[0].opened_at, "2026-12-25T10:02:00+00:00");
        assert_eq!(files[1].path, "/vaults/b.kdbx");

        for index in 0..(MAX_RECENTS + 4) {
            record(
                &store,
                &format!("/vaults/v{index}.kdbx"),
                "2026-12-25T11:00:00+00:00",
            );
        }

        let files = load(&store);
        assert_eq!(files.len(), MAX_RECENTS);
        assert_eq!(files[0].path, format!("/vaults/v{}.kdbx", MAX_RECENTS + 3));

        let _ = std::fs::remove_file(&store);
    }

    #[test]
    fn store_path_joins_recent_json() {
        let path = store_path(Path::new("/tmp/config"));
        assert_eq!(path, PathBuf::from("/tmp/config/recent.json"));
    }
}
