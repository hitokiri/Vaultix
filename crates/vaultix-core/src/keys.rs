use std::io::Cursor;
use std::path::{Path, PathBuf};

use keepass::DatabaseKey;
use zeroize::{Zeroize, ZeroizeOnDrop};

use crate::error::CoreError;

/// Origen de los materiales de la llave maestra de una bóveda.
///
/// La Fase 2 agregará implementaciones para YubiKey (challenge-response) y
/// passkeys del sistema (WebAuthn PRF) sin cambiar el resto del core.
pub trait KeySource: Send + Sync {
    fn build(&self) -> Result<DatabaseKey, CoreError>;
}

/// Contraseña maestra, keyfile, o ambos (clave compuesta de KDBX).
#[derive(Debug, Clone, Zeroize, ZeroizeOnDrop)]
pub struct MasterKey {
    password: Option<String>,
    keyfile: Option<Vec<u8>>,
}

impl MasterKey {
    /// Llave vacía: `build` falla con `CoreError::EmptyKey`.
    pub fn new() -> Self {
        Self {
            password: None,
            keyfile: None,
        }
    }

    pub fn password(password: impl Into<String>) -> Self {
        Self {
            password: Some(password.into()),
            keyfile: None,
        }
    }

    pub fn with_keyfile(mut self, keyfile: Vec<u8>) -> Self {
        self.keyfile = Some(keyfile);
        self
    }

    /// Lee el keyfile del disco; la contraseña es opcional.
    pub fn from_files(password: Option<&str>, keyfile: Option<&Path>) -> Result<Self, CoreError> {
        let keyfile_bytes = match keyfile {
            Some(path) => Some(read_keyfile(path)?),
            None => None,
        };

        Ok(Self {
            password: password.map(str::to_owned),
            keyfile: keyfile_bytes,
        })
    }

    /// Como `from_files`, pero interpreta el contenido del keyfile como texto
    /// hexadecimal (p. ej. `deadbeef…`) y lo decodifica a bytes.
    pub fn from_hex_keyfile(
        password: Option<&str>,
        keyfile: Option<&Path>,
    ) -> Result<Self, CoreError> {
        let keyfile_bytes = match keyfile {
            Some(path) => {
                let raw = read_keyfile(path)?;
                Some(decode_hex_keyfile(&raw)?)
            }
            None => None,
        };

        Ok(Self {
            password: password.map(str::to_owned),
            keyfile: keyfile_bytes,
        })
    }

    pub fn from_auto_keyfile(
        password: Option<&str>,
        keyfile: Option<&Path>,
    ) -> Result<Self, CoreError> {
        let keyfile_bytes = match keyfile {
            Some(path) => {
                let raw = read_keyfile(path)?;
                Some(decode_hex_keyfile(&raw).unwrap_or(raw))
            }
            None => None,
        };

        Ok(Self {
            password: password.map(str::to_owned),
            keyfile: keyfile_bytes,
        })
    }
}

fn read_keyfile(path: &Path) -> Result<Vec<u8>, CoreError> {
    if !path.exists() {
        return Err(CoreError::KeyfileNotFound {
            path: path.to_path_buf(),
        });
    }
    std::fs::read(path).map_err(|e| CoreError::Io {
        path: path.to_path_buf(),
        source: e,
    })
}

/// Decodifica texto hexadecimal (con espacios sobrantes aceptados) a bytes.
pub fn decode_hex_keyfile(raw: &[u8]) -> Result<Vec<u8>, CoreError> {
    let text = std::str::from_utf8(raw).map_err(|_| CoreError::InvalidKeyfile)?;
    let text = text.trim();
    if text.is_empty() || !text.len().is_multiple_of(2) {
        return Err(CoreError::InvalidKeyfile);
    }

    let mut bytes = Vec::with_capacity(text.len() / 2);
    let mut iter = text.bytes();
    while let (Some(hi), Some(lo)) = (iter.next(), iter.next()) {
        let hi = char::from(hi)
            .to_digit(16)
            .ok_or(CoreError::InvalidKeyfile)?;
        let lo = char::from(lo)
            .to_digit(16)
            .ok_or(CoreError::InvalidKeyfile)?;
        bytes.push((hi * 16 + lo) as u8);
    }
    Ok(bytes)
}

impl Default for MasterKey {
    fn default() -> Self {
        Self::new()
    }
}

impl KeySource for MasterKey {
    fn build(&self) -> Result<DatabaseKey, CoreError> {
        let mut key = DatabaseKey::new();

        if let Some(password) = &self.password {
            key = key.with_password(password);
        }

        if let Some(bytes) = &self.keyfile {
            key = key
                .with_keyfile(&mut Cursor::new(bytes.clone()))
                .map_err(|e| CoreError::Io {
                    path: PathBuf::from("<keyfile en memoria>"),
                    source: e,
                })?;
        }

        if key.is_empty() {
            return Err(CoreError::EmptyKey);
        }

        Ok(key)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write_temp(name: &str, bytes: &[u8]) -> PathBuf {
        let path = std::env::temp_dir().join(format!("vaultix-keys-{name}"));
        std::fs::write(&path, bytes).unwrap();
        path
    }

    #[test]
    fn auto_keyfile_decodes_hex_content() {
        let path = write_temp("hex.kf", b"deadbeef");
        let key = MasterKey::from_auto_keyfile(Some("p"), Some(&path)).unwrap();
        assert_eq!(key.keyfile, Some(vec![0xde, 0xad, 0xbe, 0xef]));
        std::fs::remove_file(&path).ok();
    }

    #[test]
    fn auto_keyfile_falls_back_to_raw_bytes() {
        let path = write_temp("raw.kf", b"zz-not-hex");
        let key = MasterKey::from_auto_keyfile(Some("p"), Some(&path)).unwrap();
        assert_eq!(key.keyfile, Some(b"zz-not-hex".to_vec()));
        std::fs::remove_file(&path).ok();
    }
}
