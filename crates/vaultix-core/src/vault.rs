use std::path::{Path, PathBuf};

use argon2::Version as Argon2Version;
use keepass::{DatabaseKey, DatabaseVersion, config::KdfConfig, db::Database};

use crate::{error::CoreError, keys::KeySource};

/// Parámetros del KDF Argon2id usados al crear una bóveda.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct KdfParams {
    pub iterations: u64,
    pub memory_bytes: u64,
    pub parallelism: u32,
}

impl Default for KdfParams {
    /// Argon2id con 64 MiB y 2 iteraciones (defaults de KeePassXC), pero
    /// repartiendo el trabajo entre hasta 4 lanes: el costo total de memoria
    /// es el mismo y el header guarda los parámetros, así que KeePassXC y el
    /// resto de clientes KDBX siguen pudiendo abrir la bóveda.
    fn default() -> Self {
        Self {
            iterations: 2,
            memory_bytes: 64 * 1024 * 1024,
            parallelism: std::thread::available_parallelism()
                .map(|lanes| lanes.get().min(4) as u32)
                .unwrap_or(1),
        }
    }
}

impl KdfParams {
    pub fn into_kdf_config(self) -> KdfConfig {
        KdfConfig::Argon2id {
            iterations: self.iterations,
            memory: self.memory_bytes,
            parallelism: self.parallelism,
            version: Argon2Version::Version13,
        }
    }
}

/// Bóveda KDBX 4.1 abierta y lista para editar y guardar.
pub struct Vault {
    path: PathBuf,
    db: Database,
    key: DatabaseKey,
    dirty: bool,
}

impl Vault {
    /// Abre un KDBX 4.1 existente en `path`.
    pub fn open(path: &Path, key_source: &dyn KeySource) -> Result<Self, CoreError> {
        let bytes = std::fs::read(path).map_err(|e| CoreError::Io {
            path: path.to_path_buf(),
            source: e,
        })?;

        let key = key_source.build()?;
        let db = Database::parse(&bytes, key.clone())
            .map_err(|e| CoreError::from_open_error(e, path))?;

        if !matches!(db.config.version, DatabaseVersion::KDB4(_)) {
            return Err(CoreError::UnsupportedVersion {
                version: format!("{:?}", db.config.version),
            });
        }

        Ok(Self {
            path: path.to_path_buf(),
            db,
            key,
            dirty: false,
        })
    }

    /// Reabre el archivo desde disco reutilizando la llave ya derivada (sin
    /// volver a pedir contraseña ni a correr el KDF); lo usa la recarga
    /// automática ante cambios externos.
    pub fn reopen(&self) -> Result<Self, CoreError> {
        let bytes = std::fs::read(&self.path).map_err(|e| CoreError::Io {
            path: self.path.clone(),
            source: e,
        })?;

        let db = Database::parse(&bytes, self.key.clone())
            .map_err(|e| CoreError::from_open_error(e, &self.path))?;

        if !matches!(db.config.version, DatabaseVersion::KDB4(_)) {
            return Err(CoreError::UnsupportedVersion {
                version: format!("{:?}", db.config.version),
            });
        }

        Ok(Self {
            path: self.path.clone(),
            db,
            key: self.key.clone(),
            dirty: false,
        })
    }

    /// Crea una bóveda KDBX 4.1 nueva. No escribe en disco hasta `save`.
    pub fn create(
        path: &Path,
        key_source: &dyn KeySource,
        kdf: KdfParams,
    ) -> Result<Self, CoreError> {
        let mut db = Database::new();
        db.config.version = DatabaseVersion::KDB4(1);
        db.config.kdf_config = kdf.into_kdf_config();
        db.meta.generator = Some("Vaultix".to_owned());

        let key = key_source.build()?;

        Ok(Self {
            path: path.to_path_buf(),
            db,
            key,
            dirty: true,
        })
    }

    /// Guarda en el path de la bóveda, de forma atómica (tmp + rename).
    pub fn save(&mut self) -> Result<(), CoreError> {
        let path = self.path.clone();
        self.save_to(&path)
    }

    /// Guarda en `path` y hace que ese sea el path de la bóveda.
    pub fn save_as(&mut self, path: &Path) -> Result<(), CoreError> {
        self.db
            .upgrade()
            .map_err(|err| CoreError::UnsupportedVersion {
                version: format!("{} (objetivo {})", err.from_version, err.to_version),
            })?;
        let mut bytes = Vec::new();
        self.db
            .save(&mut bytes, self.key.clone())
            .map_err(CoreError::Save)?;

        let mut tmp = path.as_os_str().to_os_string();
        tmp.push(".tmp");
        let tmp = PathBuf::from(tmp);

        std::fs::write(&tmp, &bytes).map_err(|e| CoreError::Io {
            path: tmp.clone(),
            source: e,
        })?;

        if let Err(e) = std::fs::rename(&tmp, path) {
            let _ = std::fs::remove_file(&tmp);
            return Err(CoreError::Io {
                path: path.to_path_buf(),
                source: e,
            });
        }

        self.path = path.to_path_buf();
        self.dirty = false;
        Ok(())
    }

    fn save_to(&mut self, path: &Path) -> Result<(), CoreError> {
        self.save_as(path)
    }

    /// Re-deriva la llave de cifrado con nuevos parámetros KDF y vuelve a
    /// guardar el archivo con la misma materia prima (contraseña/keyfile).
    /// Si el guardado falla, se restauran los parámetros originales.
    pub fn transform_key(&mut self, params: KdfParams) -> Result<(), CoreError> {
        let previous = self.db.config.kdf_config.clone();
        self.db.config.kdf_config = params.into_kdf_config();
        match self.save() {
            Ok(()) => Ok(()),
            Err(error) => {
                self.db.config.kdf_config = previous;
                Err(error)
            }
        }
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    pub fn database(&self) -> &Database {
        &self.db
    }

    /// Mutación directa de la base de datos; recuerda `mark_dirty` después.
    pub fn database_mut(&mut self) -> &mut Database {
        self.dirty = true;
        &mut self.db
    }

    pub fn mark_dirty(&mut self) {
        self.dirty = true;
    }

    pub fn is_dirty(&self) -> bool {
        self.dirty
    }
}
