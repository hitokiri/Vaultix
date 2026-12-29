//! Agente SSH local (equivalente funcional a KeeAgent, v2): sirve por un
//! socket unix las claves SSH (ed25519, RSA, ECDSA) de la bóveda abierta,
//! incluidas las cifradas con passphrase indicada al arrancar el agente. El
//! usuario apunta `SSH_AUTH_SOCK` a la ruta devuelta por `ssh_agent_start`.

use std::io::{Read, Write};
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use signature::Signer as _;
use ssh_key::{Cipher, PrivateKey};
use tauri::{AppHandle, Manager};

use crate::state::AppState;

const REQUEST_VERSION: u8 = 5;
const REQUEST_IDENTITIES: u8 = 11;
const REQUEST_SIGN: u8 = 13;
const RESPONSE_IDENTITIES: u8 = 12;
const RESPONSE_SIGN: u8 = 2;
const RESPONSE_FAILURE: u8 = 5;
const RESPONSE_VERSION_2: u8 = 2;

const TEMPLATE_SSH: &str = "ssh-key";
const FIELD_PRIVATE_KEY: &str = "privateKey";
const FIELD_TEMPLATE: &str = "vaultix.template";
const FIELD_TITLE: &str = "Title";

/// Clave SSH lista para firmar: blob de identidad + clave privada parseada.
#[derive(Clone)]
pub struct SshKey {
    pub blob: Vec<u8>,
    pub comment: String,
    pub private: PrivateKey,
}

/// Suministro de claves para responder peticiones del agente.
pub type KeyProvider = Arc<dyn Fn() -> Vec<SshKey> + Send + Sync>;

/// Manejador del hilo del agente para poder detenerlo.
pub struct AgentHandle {
    stop: Arc<AtomicBool>,
}

impl AgentHandle {
    pub fn stop(&self) {
        self.stop.store(true, Ordering::Relaxed);
    }
}

pub fn socket_path(config_dir: &Path) -> PathBuf {
    config_dir.join("vaultix-agent.sock")
}

/// Arranca el listener en un hilo y devuelve el manejador para detenerlo.
/// `passphrase` descifra las claves cifradas de la bóveda.
pub fn spawn(
    app: &AppHandle,
    config_dir: PathBuf,
    passphrase: Option<String>,
) -> std::io::Result<AgentHandle> {
    let path = socket_path(&config_dir);
    if path.exists() {
        let _ = std::fs::remove_file(&path);
    }
    let listener = UnixListener::bind(&path)?;
    let stop = Arc::new(AtomicBool::new(false));
    let provider: KeyProvider = {
        let app = app.clone();
        Arc::new(move || session_keys(&app, passphrase.as_deref()))
    };
    std::thread::Builder::new()
        .name("ssh-agent".to_string())
        .spawn({
            let thread_stop = stop.clone();
            move || run(listener, provider, thread_stop, path)
        })
        .map_err(|error| std::io::Error::other(error.to_string()))?;
    Ok(AgentHandle { stop })
}

fn run(listener: UnixListener, provider: KeyProvider, stop: Arc<AtomicBool>, socket: PathBuf) {
    listener.set_nonblocking(true).ok();
    while !stop.load(Ordering::Relaxed) {
        match listener.accept() {
            Ok((stream, _)) => {
                let provider = provider.clone();
                std::thread::spawn(move || serve(stream, provider));
            }
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(250));
            }
            Err(_) => break,
        }
    }
    let _ = std::fs::remove_file(socket);
}

fn serve(stream: UnixStream, provider: KeyProvider) {
    let mut stream = stream;
    while let Ok(payload) = read_msg(&mut stream) {
        if payload.is_empty() {
            break;
        }
        match payload[0] {
            REQUEST_VERSION => {
                write_msg(&mut stream, &[RESPONSE_VERSION_2]).ok();
            }
            REQUEST_IDENTITIES => {
                let mut body = vec![RESPONSE_IDENTITIES];
                let keys = provider();
                push_u32(&mut body, keys.len() as u32);
                for key in &keys {
                    push_string(&mut body, &key.blob);
                    push_string(&mut body, key.comment.as_bytes());
                }
                write_msg(&mut stream, &body).ok();
            }
            REQUEST_SIGN => {
                let mut reader = Reader::new(&payload[1..]);
                let response = match (reader.string(), reader.string()) {
                    (Ok(blob), Ok(data)) => sign_response(&provider, blob, data),
                    _ => vec![RESPONSE_FAILURE],
                };
                write_msg(&mut stream, &response).ok();
            }
            _ => {
                write_msg(&mut stream, &[RESPONSE_FAILURE]).ok();
            }
        }
    }
}

fn sign_response(provider: &KeyProvider, blob: &[u8], data: &[u8]) -> Vec<u8> {
    let key = provider().into_iter().find(|key| key.blob == blob);
    let Some(key) = key else {
        return vec![RESPONSE_FAILURE];
    };
    let Ok(algorithm) = blob_algorithm(blob) else {
        return vec![RESPONSE_FAILURE];
    };
    let Ok(signature) = key.private.try_sign(data) else {
        return vec![RESPONSE_FAILURE];
    };
    let mut body = vec![RESPONSE_SIGN];
    push_string(&mut body, &algorithm);
    push_string(&mut body, signature.as_bytes());
    body
}

/// Primer campo del blob de identidad: el nombre del algoritmo en el cable.
fn blob_algorithm(blob: &[u8]) -> Result<Vec<u8>, String> {
    Reader::new(blob).string().map(<[u8]>::to_vec)
}

/// Claves SSH de la bóveda abierta (vacías si no hay sesión).
fn session_keys(app: &AppHandle, passphrase: Option<&str>) -> Vec<SshKey> {
    let state = app.state::<AppState>();
    let Ok(session) = state.session.lock() else {
        return Vec::new();
    };
    let Some(session) = session.as_ref() else {
        return Vec::new();
    };
    session
        .vault
        .database()
        .iter_all_entries()
        .filter_map(|entry| entry_key(&entry, passphrase))
        .collect()
}

fn entry_key(entry: &keepass::db::Entry, passphrase: Option<&str>) -> Option<SshKey> {
    let template = entry.fields.get(FIELD_TEMPLATE)?.get().clone();
    if template != TEMPLATE_SSH {
        return None;
    }
    let private = entry.fields.get(FIELD_PRIVATE_KEY)?.get().clone();
    let title = entry
        .fields
        .get(FIELD_TITLE)
        .map(|value| value.get().clone())
        .unwrap_or_default();
    let parsed = parse_private_key(&private, passphrase).ok()?;
    let blob = parsed.public_key().to_bytes().ok()?;
    Some(SshKey {
        blob,
        comment: title,
        private: parsed,
    })
}

/// Parsea una clave privada OpenSSH en PEM (ed25519, RSA, ECDSA); si está
/// cifrada la descifra con la passphrase indicada.
pub fn parse_private_key(text: &str, passphrase: Option<&str>) -> Result<PrivateKey, String> {
    let key = PrivateKey::from_openssh(text).map_err(|error| error.to_string())?;
    match key.cipher() {
        Cipher::None => Ok(key),
        _ => {
            let passphrase = passphrase
                .ok_or("la clave está cifrada con passphrase; indícala al arrancar el agente")?;
            key.decrypt(passphrase)
                .map_err(|_| "passphrase incorrecta o clave corrupta".to_string())
        }
    }
}

struct Reader<'a> {
    bytes: &'a [u8],
    pos: usize,
}

impl<'a> Reader<'a> {
    fn new(bytes: &'a [u8]) -> Self {
        Reader { bytes, pos: 0 }
    }

    fn take(&mut self, count: usize) -> Result<&'a [u8], String> {
        if self.pos + count > self.bytes.len() {
            return Err("mensaje SSH truncado".to_string());
        }
        let slice = &self.bytes[self.pos..self.pos + count];
        self.pos += count;
        Ok(slice)
    }

    fn u32(&mut self) -> Result<u32, String> {
        let slice = self.take(4)?;
        Ok(u32::from_be_bytes([slice[0], slice[1], slice[2], slice[3]]))
    }

    fn string(&mut self) -> Result<&'a [u8], String> {
        let length = self.u32()? as usize;
        if length > 1 << 20 {
            return Err("campo SSH demasiado grande".to_string());
        }
        self.take(length)
    }
}

fn read_msg(stream: &mut UnixStream) -> std::io::Result<Vec<u8>> {
    let mut length = [0u8; 4];
    stream.read_exact(&mut length)?;
    let length = u32::from_be_bytes(length) as usize;
    if length > 1 << 20 {
        return Err(std::io::Error::other("mensaje SSH demasiado grande"));
    }
    let mut payload = vec![0u8; length];
    stream.read_exact(&mut payload)?;
    Ok(payload)
}

fn write_msg(stream: &mut UnixStream, payload: &[u8]) -> std::io::Result<()> {
    let mut framed = Vec::with_capacity(payload.len() + 4);
    push_u32(&mut framed, payload.len() as u32);
    framed.extend_from_slice(payload);
    stream.write_all(&framed)
}

fn push_u32(out: &mut Vec<u8>, value: u32) {
    out.extend_from_slice(&value.to_be_bytes());
}

fn push_string(out: &mut Vec<u8>, value: &[u8]) {
    push_u32(out, value.len() as u32);
    out.extend_from_slice(value);
}

#[cfg(test)]
mod tests {
    use super::*;
    use ssh_key::{Algorithm, EcdsaCurve, HashAlg, LineEnding, PrivateKey};
    use std::os::unix::net::UnixStream as StdStream;

    struct SystemRng;

    impl ssh_key::rand_core::TryRng for SystemRng {
        type Error = std::convert::Infallible;

        fn try_next_u32(&mut self) -> Result<u32, Self::Error> {
            let mut bytes = [0u8; 4];
            getrandom::getrandom(&mut bytes).expect("entropía del sistema");
            Ok(u32::from_be_bytes(bytes))
        }

        fn try_next_u64(&mut self) -> Result<u64, Self::Error> {
            let mut bytes = [0u8; 8];
            getrandom::getrandom(&mut bytes).expect("entropía del sistema");
            Ok(u64::from_be_bytes(bytes))
        }

        fn try_fill_bytes(&mut self, dst: &mut [u8]) -> Result<(), Self::Error> {
            getrandom::getrandom(dst).expect("entropía del sistema");
            Ok(())
        }
    }

    impl ssh_key::rand_core::TryCryptoRng for SystemRng {}

    fn generated(algorithm: Algorithm) -> PrivateKey {
        PrivateKey::random(&mut SystemRng, algorithm).expect("keygen")
    }

    fn to_ssh_key(private: PrivateKey, comment: &str) -> SshKey {
        let blob = private.public_key().to_bytes().expect("blob");
        SshKey {
            blob,
            comment: comment.to_string(),
            private,
        }
    }

    fn to_pem(private: &PrivateKey) -> String {
        private.to_openssh(LineEnding::LF).expect("PEM").to_string()
    }

    #[test]
    fn parsea_ed25519_rsa_y_ecdsa_sin_passphrase() {
        for algorithm in [
            Algorithm::Ed25519,
            Algorithm::Rsa { hash: None },
            Algorithm::Ecdsa {
                curve: EcdsaCurve::NistP256,
            },
        ] {
            let private = generated(algorithm);
            let parsed = parse_private_key(&to_pem(&private), None).expect("parseo");
            assert_eq!(
                parsed.public_key().to_bytes().expect("blob"),
                private.public_key().to_bytes().expect("blob")
            );
        }
    }

    #[test]
    fn exige_passphrase_para_claves_cifradas() {
        let private = generated(Algorithm::Ed25519);
        let encrypted = private.encrypt(&mut SystemRng, "secreto").expect("cifrado");
        let pem = to_pem(&encrypted);
        assert!(parse_private_key(&pem, None).is_err());
        assert!(parse_private_key(&pem, Some("mala")).is_err());
        let parsed = parse_private_key(&pem, Some("secreto")).expect("descifrado");
        assert_eq!(
            parsed.public_key().to_bytes().expect("blob"),
            private.public_key().to_bytes().expect("blob")
        );
    }

    #[test]
    fn el_protocolo_responde_identidades_firma_y_fallos() {
        let keys: Vec<SshKey> = [
            Algorithm::Ed25519,
            Algorithm::Rsa { hash: None },
            Algorithm::Ecdsa {
                curve: EcdsaCurve::NistP256,
            },
        ]
        .into_iter()
        .map(|algorithm| to_ssh_key(generated(algorithm), "fixture"))
        .collect();
        let directory = tempfile::tempdir().expect("tempdir");
        let path = directory.path().join("agent.sock");
        let listener = UnixListener::bind(&path).expect("bind");
        let stop = Arc::new(AtomicBool::new(false));
        let provider: KeyProvider = {
            let keys = keys.clone();
            Arc::new(move || keys.clone())
        };
        let thread_provider = provider.clone();
        let socket = path.clone();
        let thread_stop = stop.clone();
        std::thread::spawn(move || run(listener, thread_provider, thread_stop, socket));

        let mut stream = StdStream::connect(&path).expect("connect");

        write_msg(&mut stream, &[REQUEST_VERSION]).expect("versión");
        assert_eq!(
            read_msg(&mut stream).expect("versión"),
            vec![RESPONSE_VERSION_2]
        );

        write_msg(&mut stream, &[REQUEST_IDENTITIES]).expect("identidades");
        let payload = read_msg(&mut stream).expect("identidades");
        assert_eq!(payload[0], RESPONSE_IDENTITIES);
        assert_eq!(
            u32::from_be_bytes([payload[1], payload[2], payload[3], payload[4]]),
            3
        );
        let mut reader = Reader::new(&payload[5..]);
        for key in &keys {
            assert_eq!(reader.string().expect("blob").to_vec(), key.blob);
            assert_eq!(reader.string().expect("comentario"), b"fixture");
        }

        let message = b"mensaje de prueba";
        for key in &keys {
            let mut request = vec![REQUEST_SIGN];
            push_string(&mut request, &key.blob);
            push_string(&mut request, message);
            write_msg(&mut stream, &request).expect("firma");
            let payload = read_msg(&mut stream).expect("firma");
            assert_eq!(payload[0], RESPONSE_SIGN);
            let mut reader = Reader::new(&payload[1..]);
            let algorithm = reader.string().expect("tipo").to_vec();
            let signature = reader.string().expect("sig").to_vec();
            assert!(!signature.is_empty());
            let expected = Reader::new(&key.blob)
                .string()
                .expect("tipo del blob")
                .to_vec();
            assert_eq!(algorithm, expected);
            match key.private.public_key().algorithm() {
                Algorithm::Ecdsa { .. } => {
                    let signed = key
                        .private
                        .sign("vaultix-test", HashAlg::Sha256, message)
                        .expect("sshsig");
                    assert!(
                        key.private
                            .public_key()
                            .verify("vaultix-test", message, &signed)
                            .is_ok()
                    );
                }
                _ => {
                    let resign = key.private.try_sign(message).expect("resign");
                    assert_eq!(resign.as_bytes(), signature.as_slice());
                }
            }
        }

        let mut unknown_blob_request = vec![REQUEST_SIGN];
        push_string(&mut unknown_blob_request, b"blob-desconocido");
        push_string(&mut unknown_blob_request, message);
        write_msg(&mut stream, &unknown_blob_request).expect("firma desconocida");
        assert_eq!(
            read_msg(&mut stream).expect("fallo"),
            vec![RESPONSE_FAILURE]
        );

        write_msg(&mut stream, &[99]).expect("desconocido");
        assert_eq!(
            read_msg(&mut stream).expect("fallo"),
            vec![RESPONSE_FAILURE]
        );

        stop.store(true, Ordering::Relaxed);
        drop(stream);
        for _ in 0..40 {
            if !path.exists() {
                break;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        assert!(!path.exists(), "el socket se elimina al detener");
    }
}
