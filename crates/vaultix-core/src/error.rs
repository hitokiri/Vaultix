use std::path::{Path, PathBuf};

use thiserror::Error;

#[derive(Debug, Error)]
#[non_exhaustive]
pub enum CoreError {
    #[error("no se pudo acceder a {path}: {source}")]
    Io {
        path: PathBuf,
        source: std::io::Error,
    },

    #[error("la llave maestra está vacía: se necesita contraseña o keyfile")]
    EmptyKey,

    #[error("contraseña o keyfile incorrectos")]
    IncorrectKey,

    #[error("el keyfile no existe: {path}")]
    KeyfileNotFound { path: PathBuf },

    #[error(
        "el keyfile hexadecimal es inválido: se esperaba texto hexadecimal con una cantidad par de dígitos"
    )]
    InvalidKeyfile,

    #[error("versión de base de datos no soportada: {version}")]
    UnsupportedVersion { version: String },

    #[error("el archivo no parece una bóveda KDBX válida ({path}): {source}")]
    CorruptedFile {
        path: PathBuf,
        #[source]
        source: keepass::db::DatabaseOpenError,
    },

    #[error("no se pudo abrir la bóveda: {0}")]
    Open(#[from] keepass::db::DatabaseOpenError),

    #[error("no se pudo guardar la bóveda: {0}")]
    Save(#[from] keepass::db::DatabaseSaveError),

    #[error("error con la llave: {0}")]
    Key(#[from] keepass::error::DatabaseKeyError),

    #[error("passkey inválida: {0}")]
    Passkey(String),
}

impl CoreError {
    pub(crate) fn from_open_error(err: keepass::db::DatabaseOpenError, path: &Path) -> Self {
        use keepass::db::DatabaseOpenError;
        use keepass::error::DatabaseKeyError;

        match err {
            DatabaseOpenError::Key(DatabaseKeyError::IncorrectKey) => CoreError::IncorrectKey,
            DatabaseOpenError::Io(_) => CoreError::Open(err),
            DatabaseOpenError::UnsupportedVersion => CoreError::UnsupportedVersion {
                version: "no identificada".to_string(),
            },
            other => CoreError::CorruptedFile {
                path: path.to_path_buf(),
                source: other,
            },
        }
    }
}
