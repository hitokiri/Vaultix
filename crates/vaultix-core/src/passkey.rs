//! Desbloqueo con passkey (v1): envuelve las credenciales que abren el KDBX
//! (contraseña y/o keyfile) con AES-256-GCM usando una KEK derivada del
//! resultado PRF de WebAuthn, y las guarda en un sidecar junto al vault
//! (`<vault>.vaultix`).
//!
//! La ceremonia WebAuthn (enrollment/unlock) ocurre fuera del core; este módulo
//! sólo posee el formato del sidecar, la derivación HKDF y el envoltorio, de
//! modo que todo es verificable sin hardware. Ver `spikes/webauthn-prf/README.md`.

use std::path::{Path, PathBuf};

use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Key, Nonce};
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use hkdf::Hkdf;
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use zeroize::{Zeroize, ZeroizeOnDrop, Zeroizing};

use crate::error::CoreError;
use crate::keys::MasterKey;

pub const SIDECAR_VERSION: u32 = 1;

const HKDF_INFO: &[u8] = b"vaultix-passkey-unwrap-v1";
const AAD_PREFIX: &str = "vaultix-passkey-v1";
const SALT_LEN: usize = 32;
const NONCE_LEN: usize = 12;

fn passkey_error(message: impl Into<String>) -> CoreError {
    CoreError::Passkey(message.into())
}

/// Credenciales que abren el KDBX, listas para ser envueltas por una passkey.
#[derive(Debug, Clone, Zeroize, ZeroizeOnDrop)]
pub struct VaultSecret {
    password: Option<Vec<u8>>,
    keyfile: Option<Vec<u8>>,
}

impl VaultSecret {
    pub fn new(password: Option<&str>, keyfile: Option<&[u8]>) -> Self {
        Self {
            password: password.map(|text| text.as_bytes().to_vec()),
            keyfile: keyfile.map(<[u8]>::to_vec),
        }
    }

    pub fn password(&self) -> Option<&str> {
        self.password
            .as_deref()
            .and_then(|bytes| std::str::from_utf8(bytes).ok())
    }

    pub fn keyfile(&self) -> Option<&[u8]> {
        self.keyfile.as_deref()
    }

    /// Serializa a JSON (`password`/`keyfile` en base64) para envolver.
    pub fn to_bytes(&self) -> Result<Vec<u8>, CoreError> {
        #[derive(Serialize)]
        struct Dump {
            #[serde(skip_serializing_if = "Option::is_none")]
            password: Option<String>,
            #[serde(skip_serializing_if = "Option::is_none")]
            keyfile: Option<String>,
        }

        let dump = Dump {
            password: self.password.as_deref().map(|bytes| STANDARD.encode(bytes)),
            keyfile: self.keyfile.as_deref().map(|bytes| STANDARD.encode(bytes)),
        };
        serde_json::to_vec(&dump).map_err(|error| passkey_error(format!("serialización: {error}")))
    }

    pub fn from_bytes(bytes: &[u8]) -> Result<Self, CoreError> {
        #[derive(Deserialize)]
        struct Dump {
            #[serde(default)]
            password: Option<String>,
            #[serde(default)]
            keyfile: Option<String>,
        }

        let dump: Dump = serde_json::from_slice(bytes)
            .map_err(|error| passkey_error(format!("JSON: {error}")))?;
        let decode = |text: Option<String>| -> Result<Option<Vec<u8>>, CoreError> {
            match text {
                Some(encoded) => STANDARD
                    .decode(encoded)
                    .map(Some)
                    .map_err(|error| passkey_error(format!("base64: {error}"))),
                None => Ok(None),
            }
        };
        Ok(Self {
            password: decode(dump.password)?,
            keyfile: decode(dump.keyfile)?,
        })
    }

    /// Reconstruye la [`MasterKey`] que abre el KDBX con estas credenciales.
    pub fn to_master_key(&self) -> Result<MasterKey, CoreError> {
        if self.password().is_none() && self.keyfile().is_none() {
            return Err(CoreError::EmptyKey);
        }
        let mut key = MasterKey::new();
        if let Some(password) = self.password() {
            key = MasterKey::password(password);
        }
        if let Some(keyfile) = self.keyfile() {
            key = key.with_keyfile(keyfile.to_vec());
        }
        Ok(key)
    }
}

/// Una passkey enrolada: su credencial WebAuthn y el secreto envuelto.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PasskeyRecord {
    /// Id de la credencial WebAuthn, en base64url sin padding.
    pub credential_id: String,
    /// Credencial WebAuthn serializada (JSON opaco para el core; el desktop la
    /// reconvierte en `Passkey` de webauthn-rs para autenticar).
    pub credential: String,
    /// `nonce (12) || ciphertext + tag`, en base64 estándar.
    pub wrapped: String,
}

/// Sidecar `<vault>.vaultix`: una sal compartida por todas las credenciales y
/// un registro por passkey enrolada.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PasskeySidecar {
    pub version: u32,
    /// Identificador aleatorio del vault (el AAD lo liga a este sidecar); el
    /// crate KDBX no expone el UUID del header.
    pub vault_uuid: String,
    /// Salt PRF de 32 bytes, en base64 estándar; compartido por todas las
    /// credenciales para que el `eval` de PRF se conozca antes de la ceremonia.
    pub salt: String,
    pub credentials: Vec<PasskeyRecord>,
}

impl PasskeySidecar {
    pub fn new() -> Result<Self, CoreError> {
        let vault_uuid = random_hex(16)?;
        let salt = generate_salt()?;
        Ok(Self {
            version: SIDECAR_VERSION,
            vault_uuid,
            salt: STANDARD.encode(salt),
            credentials: Vec::new(),
        })
    }

    /// Salt PRF decodificado.
    pub fn salt_bytes(&self) -> Result<[u8; SALT_LEN], CoreError> {
        let bytes = STANDARD
            .decode(&self.salt)
            .map_err(|error| passkey_error(format!("salt ileible: {error}")))?;
        bytes
            .try_into()
            .map_err(|_| passkey_error("el salt del sidecar no mide 32 bytes"))
    }

    /// Ruta del sidecar de un vault: `<ruta del vault>.vaultix`.
    pub fn sidecar_path(vault_path: &Path) -> PathBuf {
        let mut name = vault_path.as_os_str().to_os_string();
        name.push(".vaultix");
        PathBuf::from(name)
    }

    pub fn load(path: &Path) -> Result<Self, CoreError> {
        let bytes = std::fs::read(path).map_err(|source| CoreError::Io {
            path: path.to_path_buf(),
            source,
        })?;
        let sidecar: Self = serde_json::from_slice(&bytes)
            .map_err(|error| passkey_error(format!("sidecar ilegible: {error}")))?;
        if sidecar.version != SIDECAR_VERSION {
            return Err(passkey_error(format!(
                "versión de sidecar no soportada: {}",
                sidecar.version
            )));
        }
        Ok(sidecar)
    }

    /// Escribe el sidecar de forma atómica (archivo temporal + rename).
    pub fn save(&self, path: &Path) -> Result<(), CoreError> {
        let bytes = serde_json::to_vec_pretty(self)
            .map_err(|error| passkey_error(format!("serialización: {error}")))?;
        let temp = format!("{}.tmp", path.display());
        std::fs::write(&temp, bytes).map_err(|source| CoreError::Io {
            path: PathBuf::from(&temp),
            source,
        })?;
        std::fs::rename(&temp, path).map_err(|source| CoreError::Io {
            path: path.to_path_buf(),
            source,
        })
    }

    pub fn add(&mut self, record: PasskeyRecord) {
        self.credentials.push(record);
    }

    /// Elimina la passkey con ese id; `true` si existía.
    pub fn revoke(&mut self, credential_id: &str) -> bool {
        let before = self.credentials.len();
        self.credentials
            .retain(|record| record.credential_id != credential_id);
        self.credentials.len() != before
    }
}

/// AAD que liga el blob envuelto al vault y a la credencial.
pub fn build_aad(vault_uuid: &str, credential_id: &str) -> Vec<u8> {
    format!("{AAD_PREFIX}:{vault_uuid}:{credential_id}").into_bytes()
}

/// Salt PRF aleatorio de 32 bytes.
pub fn generate_salt() -> Result<[u8; SALT_LEN], CoreError> {
    let mut salt = [0u8; SALT_LEN];
    getrandom::getrandom(&mut salt)
        .map_err(|error| passkey_error(format!("entropía insuficiente: {error}")))?;
    Ok(salt)
}

fn random_hex(byte_len: usize) -> Result<String, CoreError> {
    let mut bytes = vec![0u8; byte_len];
    getrandom::getrandom(&mut bytes)
        .map_err(|error| passkey_error(format!("entropía insuficiente: {error}")))?;
    Ok(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
}

/// KEK: `HKDF-SHA256(prf_output, salt, info)` de 32 bytes.
pub fn derive_kek(prf_output: &[u8], salt: &[u8]) -> Result<Zeroizing<[u8; 32]>, CoreError> {
    let hkdf = Hkdf::<Sha256>::new(Some(salt), prf_output);
    let mut okm = Zeroizing::new([0u8; 32]);
    hkdf.expand(HKDF_INFO, okm.as_mut())
        .map_err(|_| passkey_error("HKDF no pudo derivar la KEK"))?;
    Ok(okm)
}

/// Envuelve el secreto para una credencial nueva y devuelve su registro.
///
/// `credential_id` llega ya codificado en base64url (como se guarda) y
/// `credential_json` es la credencial WebAuthn serializada, opaca para el core.
pub fn wrap_record(
    credential_id: &str,
    credential_json: &str,
    prf_output: &[u8],
    salt: &[u8],
    vault_uuid: &str,
    secret: &VaultSecret,
) -> Result<PasskeyRecord, CoreError> {
    let aad = build_aad(vault_uuid, credential_id);
    let okm = derive_kek(prf_output, salt)?;
    let cipher = Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(okm.as_slice()));
    let mut nonce_bytes = [0u8; NONCE_LEN];
    getrandom::getrandom(&mut nonce_bytes)
        .map_err(|error| passkey_error(format!("entropía insuficiente: {error}")))?;
    let plaintext = secret.to_bytes()?;
    let ciphertext = cipher
        .encrypt(
            Nonce::from_slice(&nonce_bytes),
            Payload {
                msg: &plaintext,
                aad: aad.as_slice(),
            },
        )
        .map_err(|_| passkey_error("el cifrado AES-GCM falló"))?;

    let mut wrapped = Vec::with_capacity(NONCE_LEN + ciphertext.len());
    wrapped.extend_from_slice(&nonce_bytes);
    wrapped.extend_from_slice(&ciphertext);

    Ok(PasskeyRecord {
        credential_id: credential_id.to_string(),
        credential: credential_json.to_string(),
        wrapped: STANDARD.encode(wrapped),
    })
}

/// Desenvuelve el secreto de un registro con el PRF output de su credencial.
pub fn unwrap_record(
    record: &PasskeyRecord,
    prf_output: &[u8],
    salt: &[u8],
    vault_uuid: &str,
) -> Result<VaultSecret, CoreError> {
    let wrapped = STANDARD
        .decode(&record.wrapped)
        .map_err(|error| passkey_error(format!("blob envuelto ileible: {error}")))?;
    if wrapped.len() <= NONCE_LEN {
        return Err(passkey_error("el blob envuelto está truncado"));
    }
    let (nonce_bytes, ciphertext) = wrapped.split_at(NONCE_LEN);
    let aad = build_aad(vault_uuid, &record.credential_id);
    let okm = derive_kek(prf_output, salt)?;
    let cipher = Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(okm.as_slice()));
    let plaintext = cipher
        .decrypt(
            Nonce::from_slice(nonce_bytes),
            Payload {
                msg: ciphertext,
                aad: aad.as_slice(),
            },
        )
        .map_err(|_| passkey_error("la passkey no corresponde a este vault o credencial"))?;
    VaultSecret::from_bytes(&plaintext)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn secret() -> VaultSecret {
        VaultSecret::new(Some("contraseña-secreta"), Some(b"keyfile-bytes"))
    }

    fn prf() -> [u8; 32] {
        let mut output = [0u8; 32];
        getrandom::getrandom(&mut output).expect("entropía");
        output
    }

    fn temp_path(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!(
            "vaultix-passkey-{}-{}-{name}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .expect("reloj")
                .as_nanos()
        ))
    }

    fn sidecar_with_salt() -> (PasskeySidecar, [u8; SALT_LEN]) {
        let sidecar = PasskeySidecar::new().expect("sidecar");
        let salt = sidecar.salt_bytes().expect("salt");
        (sidecar, salt)
    }

    #[test]
    fn el_envoltorio_hace_ida_y_vuelta_con_ambos_factores() {
        let (sc, salt) = sidecar_with_salt();
        let output = prf();
        let record =
            wrap_record("cred-1", "{}", &output, &salt, &sc.vault_uuid, &secret()).expect("wrap");
        let unwrapped = unwrap_record(&record, &output, &salt, &sc.vault_uuid).expect("unwrap");
        assert_eq!(unwrapped.password(), Some("contraseña-secreta"));
        assert_eq!(unwrapped.keyfile(), Some(&b"keyfile-bytes"[..]));
    }

    #[test]
    fn el_secreto_acepta_solo_contraseña_o_solo_keyfile() {
        let (sc, salt) = sidecar_with_salt();
        let output = prf();
        let only_password = VaultSecret::new(Some("abc"), None);
        let record = wrap_record(
            "cred-2",
            "{}",
            &output,
            &salt,
            &sc.vault_uuid,
            &only_password,
        )
        .expect("wrap");
        let unwrapped = unwrap_record(&record, &output, &salt, &sc.vault_uuid).expect("unwrap");
        assert_eq!(unwrapped.password(), Some("abc"));
        assert_eq!(unwrapped.keyfile(), None);

        let only_keyfile = VaultSecret::new(None, Some(b"\x00\xff"));
        let record = wrap_record(
            "cred-3",
            "{}",
            &output,
            &salt,
            &sc.vault_uuid,
            &only_keyfile,
        )
        .expect("wrap");
        let unwrapped = unwrap_record(&record, &output, &salt, &sc.vault_uuid).expect("unwrap");
        assert_eq!(unwrapped.password(), None);
        assert_eq!(unwrapped.keyfile(), Some(&[0x00, 0xff][..]));
    }

    #[test]
    fn un_prf_incorrecto_no_desenvuelve() {
        let (sc, salt) = sidecar_with_salt();
        let record =
            wrap_record("cred-4", "{}", &prf(), &salt, &sc.vault_uuid, &secret()).expect("wrap");
        assert!(unwrap_record(&record, &prf(), &salt, &sc.vault_uuid).is_err());
    }

    #[test]
    fn el_aad_liga_el_blob_al_uuid_del_vault() {
        let (sc, salt) = sidecar_with_salt();
        let output = prf();
        let record =
            wrap_record("cred-5", "{}", &output, &salt, &sc.vault_uuid, &secret()).expect("wrap");
        assert!(unwrap_record(&record, &output, &salt, "otro-uuid").is_err());
    }

    #[test]
    fn la_derivacion_es_determinista_y_depende_del_salt() {
        let output = prf();
        let salt_a = generate_salt().expect("salt");
        let salt_b = generate_salt().expect("salt");
        assert_ne!(salt_a, salt_b);
        assert_eq!(
            derive_kek(&output, &salt_a).expect("kek").as_slice(),
            derive_kek(&output, &salt_a).expect("kek").as_slice()
        );
        assert_ne!(
            derive_kek(&output, &salt_a).expect("kek").as_slice(),
            derive_kek(&output, &salt_b).expect("kek").as_slice()
        );
    }

    #[test]
    fn el_secreto_serializa_y_deserializa_en_base64() {
        let bytes = secret().to_bytes().expect("to_bytes");
        let round = VaultSecret::from_bytes(&bytes).expect("from_bytes");
        assert_eq!(round.password(), Some("contraseña-secreta"));
        assert!(VaultSecret::from_bytes(b"{no-json}").is_err());
        assert!(String::from_utf8_lossy(&bytes).contains("password"));
    }

    #[test]
    fn el_sidecar_guarda_carga_y_revoca() {
        let path = temp_path("sidecar.json");
        let output = prf();
        let mut sidecar = PasskeySidecar::new().expect("sidecar");
        let salt = sidecar.salt_bytes().expect("salt");
        let uuid = sidecar.vault_uuid.clone();
        sidecar.add(
            wrap_record(
                "cred-6",
                "{\"fake\":true}",
                &output,
                &salt,
                &uuid,
                &secret(),
            )
            .expect("wrap"),
        );
        sidecar.save(&path).expect("save");

        let mut loaded = PasskeySidecar::load(&path).expect("load");
        assert_eq!(loaded.version, SIDECAR_VERSION);
        assert_eq!(loaded.vault_uuid, uuid);
        assert_eq!(loaded.credentials.len(), 1);
        assert_eq!(loaded.credentials[0].credential, "{\"fake\":true}");
        let salt = loaded.salt_bytes().expect("salt");
        assert!(unwrap_record(&loaded.credentials[0], &output, &salt, &uuid).is_ok());

        let credential_id = loaded.credentials[0].credential_id.clone();
        assert!(loaded.revoke(&credential_id));
        assert!(loaded.credentials.is_empty());
        assert!(!loaded.revoke(&credential_id));
        std::fs::remove_file(&path).ok();
    }

    #[test]
    fn el_sidecar_rechaza_versiones_desconocidas() {
        let path = temp_path("version.json");
        let salt = STANDARD.encode([0u8; 32]);
        std::fs::write(
            &path,
            format!(r#"{{"version":99,"vaultUuid":"x","salt":"{salt}","credentials":[]}}"#),
        )
        .expect("write");
        assert!(PasskeySidecar::load(&path).is_err());
        std::fs::remove_file(&path).ok();
    }

    #[test]
    fn la_ruta_del_sidecar_se_deriva_del_vault() {
        let path = PasskeySidecar::sidecar_path(Path::new("/home/hiko/trabajo.kdbx"));
        assert_eq!(path, PathBuf::from("/home/hiko/trabajo.kdbx.vaultix"));
    }

    #[test]
    fn el_blob_truncado_falla_claro() {
        let record = PasskeyRecord {
            credential_id: "abc".to_string(),
            credential: "{}".to_string(),
            wrapped: STANDARD.encode([7u8; 4]),
        };
        assert!(unwrap_record(&record, &[0u8; 32], &[0u8; 32], "uuid").is_err());
    }
}
