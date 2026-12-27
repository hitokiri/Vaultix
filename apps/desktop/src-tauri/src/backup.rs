use std::path::{Path, PathBuf};
use std::time::SystemTime;

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

/// Ajustes de copias de seguridad, persistidos en el directorio de
/// configuración de la aplicación.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupSettings {
    pub enabled: bool,
    pub directory: String,
    pub max_backups: u32,
    pub name_format: String,
}

impl Default for BackupSettings {
    /// Directorio vacío = mismo directorio que la bóveda; formato con los
    /// placeholders `{name}`, `{date}`, `{time}` y `{ext}`.
    fn default() -> Self {
        Self {
            enabled: true,
            directory: String::new(),
            max_backups: 5,
            name_format: "{name}.{date}-{time}.kdbx".to_string(),
        }
    }
}

pub fn store_path(config_dir: &Path) -> PathBuf {
    config_dir.join("backups.json")
}

pub fn load(config_dir: &Path) -> BackupSettings {
    std::fs::read_to_string(store_path(config_dir))
        .ok()
        .and_then(|raw| serde_json::from_str::<BackupSettings>(&raw).ok())
        .unwrap_or_default()
}

pub fn save(config_dir: &Path, settings: &BackupSettings) -> Result<(), String> {
    let json = serde_json::to_string_pretty(settings).map_err(|error| error.to_string())?;
    std::fs::write(store_path(config_dir), json).map_err(|error| error.to_string())
}

pub fn backup_directory(vault_path: &Path, settings: &BackupSettings) -> PathBuf {
    let configured = settings.directory.trim();
    if configured.is_empty() {
        return vault_path
            .parent()
            .map(Path::to_path_buf)
            .unwrap_or_else(|| PathBuf::from("."));
    }
    PathBuf::from(configured)
}

fn render_name(vault_path: &Path, settings: &BackupSettings, now: DateTime<Utc>) -> String {
    let stem = vault_path
        .file_stem()
        .map(|stem| stem.to_string_lossy().into_owned())
        .unwrap_or_else(|| "vault".to_string());
    let extension = vault_path
        .extension()
        .map(|extension| extension.to_string_lossy().into_owned())
        .unwrap_or_else(|| "kdbx".to_string());
    settings
        .name_format
        .replace("{name}", &stem)
        .replace("{date}", &now.format("%Y-%m-%d").to_string())
        .replace("{time}", &now.format("%H-%M-%S").to_string())
        .replace("{ext}", &extension)
}

/// Copia `vault_path` al directorio de backups y rota las copias más viejas.
/// Devuelve el archivo creado, o `None` si no pudo hacerse (el llamador
/// trata los backups como best-effort: nunca bloquean el guardado).
pub fn create_backup(vault_path: &Path, settings: &BackupSettings) -> Option<PathBuf> {
    if !settings.enabled || !vault_path.exists() {
        return None;
    }
    let directory = backup_directory(vault_path, settings);
    std::fs::create_dir_all(&directory).ok()?;

    let base = render_name(vault_path, settings, Utc::now());
    let target = unique_path(&directory, &base);
    std::fs::copy(vault_path, &target).ok()?;

    rotate(&directory, vault_path, settings.max_backups);
    Some(target)
}

fn unique_path(directory: &Path, base: &str) -> PathBuf {
    let path = Path::new(base);
    let (Some(stem), Some(extension)) = (path.file_stem(), path.extension()) else {
        return directory.join(base);
    };
    let stem = stem.to_string_lossy();
    let extension = extension.to_string_lossy();
    let mut counter = 2;
    loop {
        let candidate = if counter == 2 {
            directory.join(format!("{stem}.{extension}"))
        } else {
            directory.join(format!("{stem}-{counter}.{extension}"))
        };
        if !candidate.exists() {
            return candidate;
        }
        counter += 1;
    }
}

/// Borra las copias más viejas del vault que excedan `max_backups` (0 = sin
/// límite). Solo toca archivos con prefijo `<stem>.` y nunca el original.
fn rotate(directory: &Path, vault_path: &Path, max_backups: u32) {
    if max_backups == 0 {
        return;
    }
    let Some(prefix) = vault_path
        .file_stem()
        .map(|stem| format!("{}.", stem.to_string_lossy()))
    else {
        return;
    };
    let Ok(entries) = std::fs::read_dir(directory) else {
        return;
    };
    let mut backups: Vec<(SystemTime, PathBuf)> = entries
        .filter_map(|entry| entry.ok())
        .map(|entry| entry.path())
        .filter(|path| path.is_file() && path != vault_path)
        .filter(|path| {
            path.file_name()
                .map(|name| name.to_string_lossy().starts_with(&prefix))
                .unwrap_or(false)
        })
        .filter_map(|path| {
            std::fs::metadata(&path)
                .ok()
                .and_then(|meta| meta.modified().ok())
                .map(|time| (time, path))
        })
        .collect();
    backups.sort_by_key(|(time, _)| *time);
    let excess = backups.len().saturating_sub(max_backups as usize);
    for (_, path) in backups.iter().take(excess) {
        let _ = std::fs::remove_file(path);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write_vault(dir: &Path, name: &str) -> PathBuf {
        let path = dir.join(name);
        std::fs::write(&path, b"data").expect("write vault");
        path
    }

    #[test]
    fn create_backup_copia_en_el_directorio_de_la_boveda_con_nombre_del_formato() {
        let dir = tempfile::tempdir().expect("tempdir");
        let vault_path = write_vault(dir.path(), "personal.kdbx");

        let backup = create_backup(&vault_path, &BackupSettings::default()).expect("backup");

        let name = backup
            .file_name()
            .expect("file name")
            .to_string_lossy()
            .into_owned();
        assert!(name.starts_with("personal."), "unexpected name: {name}");
        assert!(name.ends_with(".kdbx"));
        assert_eq!(std::fs::read(&backup).expect("read"), b"data");
    }

    #[test]
    fn create_backup_respeta_el_directorio_configurado() {
        let dir = tempfile::tempdir().expect("tempdir");
        let vault_path = write_vault(dir.path(), "personal.kdbx");
        let backups_dir = dir.path().join("backups");
        let settings = BackupSettings {
            directory: backups_dir.to_string_lossy().into_owned(),
            ..BackupSettings::default()
        };

        let backup = create_backup(&vault_path, &settings).expect("backup");

        assert_eq!(backup.parent(), Some(backups_dir.as_path()));
    }

    #[test]
    fn create_backup_deshabilitado_no_crea_nada() {
        let dir = tempfile::tempdir().expect("tempdir");
        let vault_path = write_vault(dir.path(), "personal.kdbx");
        let settings = BackupSettings {
            enabled: false,
            ..BackupSettings::default()
        };

        assert!(create_backup(&vault_path, &settings).is_none());
        assert_eq!(std::fs::read_dir(dir.path()).expect("read_dir").count(), 1);
    }

    #[test]
    fn rotate_conserva_solo_las_ultimas_y_nunca_borra_el_archivo_original() {
        let dir = tempfile::tempdir().expect("tempdir");
        let vault_path = write_vault(dir.path(), "personal.kdbx");
        let settings = BackupSettings {
            max_backups: 3,
            ..BackupSettings::default()
        };

        for _ in 0..6 {
            create_backup(&vault_path, &settings).expect("backup");
        }

        assert!(vault_path.exists(), "el archivo original no debe borrarse");
        let remaining = std::fs::read_dir(dir.path())
            .expect("read_dir")
            .filter_map(|entry| entry.ok())
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .filter(|name| name.starts_with("personal.") && name != "personal.kdbx")
            .count();
        assert_eq!(remaining, 3);
    }

    #[test]
    fn rotate_con_limite_cero_no_borra_nada() {
        let dir = tempfile::tempdir().expect("tempdir");
        let vault_path = write_vault(dir.path(), "personal.kdbx");
        let settings = BackupSettings {
            max_backups: 0,
            ..BackupSettings::default()
        };

        for _ in 0..3 {
            create_backup(&vault_path, &settings).expect("backup");
        }

        let remaining = std::fs::read_dir(dir.path())
            .expect("read_dir")
            .filter_map(|entry| entry.ok())
            .filter(|entry| {
                let name = entry.file_name().to_string_lossy().into_owned();
                name.starts_with("personal.") && name != "personal.kdbx"
            })
            .count();
        assert_eq!(remaining, 3);
    }

    #[test]
    fn load_y_save_hacen_round_trip() {
        let dir = tempfile::tempdir().expect("tempdir");
        let settings = BackupSettings {
            enabled: false,
            directory: "/tmp/backups".to_string(),
            max_backups: 9,
            name_format: "{name}.bak".to_string(),
        };

        save(dir.path(), &settings).expect("save");
        assert_eq!(load(dir.path()), settings);

        std::fs::write(store_path(dir.path()), "{basura").expect("write garbage");
        assert_eq!(load(dir.path()), BackupSettings::default());
    }
}
