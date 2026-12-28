//! Agente SSH local (equivalente funcional a KeeAgent, v1): sirve por un socket
//! unix las claves SSH ed25519 de la bóveda abierta. El usuario apunta
//! `SSH_AUTH_SOCK` a la ruta devuelta por `ssh_agent_start`.
//!
//! v1: solo ed25519 en formato OpenSSH sin cifrar (PEM); el resto de tipos
//! de clave y las claves con passphrase responden error claro.

use std::io::{Read, Write};
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use ring::signature::Ed25519KeyPair;
#[cfg(test)]
use ring::signature::{ED25519, UnparsedPublicKey};
use tauri::{AppHandle, Manager};

use crate::state::AppState;

const REQUEST_VERSION: u8 = 5;
const REQUEST_IDENTITIES: u8 = 11;
const REQUEST_SIGN: u8 = 13;
const RESPONSE_IDENTITIES: u8 = 12;
const RESPONSE_SIGN: u8 = 2;
const RESPONSE_FAILURE: u8 = 5;
const RESPONSE_VERSION_2: u8 = 2;

const KEY_TYPE: &str = "ssh-ed25519";
const OPENSSH_MAGIC: &[u8] = b"openssh-key-v1\0";
const PEM_HEADER: &str = "-----BEGIN OPENSSH PRIVATE KEY-----";
const PEM_FOOTER: &str = "-----END OPENSSH PRIVATE KEY-----";
const TEMPLATE_SSH: &str = "ssh-key";
const FIELD_PRIVATE_KEY: &str = "privateKey";
const FIELD_TEMPLATE: &str = "vaultix.template";
const FIELD_TITLE: &str = "Title";

/// Clave ed25519 lista para firmar: blob de identidad + semilla privada.
#[derive(Clone)]
pub struct SshKey {
    pub blob: Vec<u8>,
    pub comment: String,
    pub seed: Vec<u8>,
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
pub fn spawn(app: &AppHandle, config_dir: PathBuf) -> std::io::Result<AgentHandle> {
    let path = socket_path(&config_dir);
    if path.exists() {
        let _ = std::fs::remove_file(&path);
    }
    let listener = UnixListener::bind(&path)?;
    let stop = Arc::new(AtomicBool::new(false));
    let provider: KeyProvider = {
        let app = app.clone();
        Arc::new(move || session_keys(&app))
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
        };
    }
}

fn sign_response(provider: &KeyProvider, blob: &[u8], data: &[u8]) -> Vec<u8> {
    let key = provider().into_iter().find(|key| key.blob == blob);
    let Some(key) = key else {
        return vec![RESPONSE_FAILURE];
    };
    let Ok(pair) = Ed25519KeyPair::from_seed_unchecked(&key.seed) else {
        return vec![RESPONSE_FAILURE];
    };
    let signature = pair.sign(data);
    let mut body = vec![RESPONSE_SIGN];
    push_string(&mut body, KEY_TYPE.as_bytes());
    push_string(&mut body, signature.as_ref());
    body
}

/// Claves ed25519 de la bóveda abierta (vacías si no hay sesión).
fn session_keys(app: &AppHandle) -> Vec<SshKey> {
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
        .filter_map(|entry| entry_key(&entry))
        .collect()
}

fn entry_key(entry: &keepass::db::Entry) -> Option<SshKey> {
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
    let parsed = parse_openssh_ed25519(&private).ok()?;
    let mut blob = Vec::new();
    push_string(&mut blob, KEY_TYPE.as_bytes());
    push_string(&mut blob, &parsed.public);
    Some(SshKey {
        blob,
        comment: title,
        seed: parsed.seed,
    })
}

#[derive(Debug)]
pub struct ParsedKey {
    pub public: Vec<u8>,
    pub seed: Vec<u8>,
}

/// Parsea una clave privada OpenSSH (`openssh-key-v1`) sin cifrar de ed25519,
/// en formato PEM.
pub fn parse_openssh_ed25519(text: &str) -> Result<ParsedKey, String> {
    let text = text.trim();
    let bytes: Vec<u8> = if text.starts_with(PEM_HEADER) {
        let start = text
            .find(PEM_HEADER)
            .map(|at| at + PEM_HEADER.len())
            .ok_or("PEM OpenSSH incompleto")?;
        let end = text.find(PEM_FOOTER).ok_or("PEM OpenSSH incompleto")?;
        let body: String = text[start..end]
            .chars()
            .filter(|c| !c.is_whitespace())
            .collect();
        base64_decode(&body)?
    } else {
        return Err(
            "pega la clave privada en formato PEM OpenSSH (-----BEGIN OPENSSH PRIVATE KEY-----)"
                .to_string(),
        );
    };

    let mut reader = Reader::new(&bytes);
    let magic = reader.take(OPENSSH_MAGIC.len())?;
    if magic != OPENSSH_MAGIC {
        return Err("no es una clave privada OpenSSH".to_string());
    }
    let cipher = reader.string()?.to_vec();
    if cipher != b"none" {
        return Err(
            "la clave está cifrada con passphrase; el agente solo admite claves sin cifrar"
                .to_string(),
        );
    }
    let kdf = reader.string()?.to_vec();
    if kdf != b"none" {
        return Err("el agente solo admite claves con kdf none".to_string());
    }
    let _kdf_options = reader.string()?;
    let key_count = reader.u32()?;
    if key_count != 1 {
        return Err("el agente solo admite una clave por archivo".to_string());
    }
    let public_blob = reader.string()?.to_vec();
    let mut public_reader = Reader::new(&public_blob);
    let public_type = public_reader.string()?.to_vec();
    if public_type != KEY_TYPE.as_bytes() {
        return Err(format!(
            "el agente solo admite {KEY_TYPE}; la clave es {}",
            String::from_utf8_lossy(&public_type)
        ));
    }
    let public = public_reader.string()?.to_vec();

    let check_one = reader.u32()?;
    let check_two = reader.u32()?;
    if check_one != check_two {
        return Err("sección privada corrupta".to_string());
    }
    let key_type = reader.string()?.to_vec();
    if key_type != KEY_TYPE.as_bytes() {
        return Err("la sección privada no es ed25519".to_string());
    }
    let _public = reader.string()?;
    let private = reader.string()?.to_vec();
    if private.len() != 64 {
        return Err("sección privada ed25519 de tamaño inesperado".to_string());
    }
    if private[32..] != public[..] {
        return Err("la clave pública no corresponde a la privada".to_string());
    }
    Ok(ParsedKey {
        public,
        seed: private[..32].to_vec(),
    })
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

const BASE64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

fn base64_decode(input: &str) -> Result<Vec<u8>, String> {
    let mut table = [255u8; 256];
    for (index, character) in BASE64.iter().enumerate() {
        table[*character as usize] = index as u8;
    }
    let mut out = Vec::new();
    let mut accumulator = 0u32;
    let mut bits = 0u32;
    for character in input.bytes() {
        if character == b'=' {
            break;
        }
        let value = table[character as usize];
        if value == 255 {
            return Err("base64 inválido".to_string());
        }
        accumulator = (accumulator << 6) | value as u32;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((accumulator >> bits) as u8);
        }
    }
    Ok(out)
}

/// Verifica una firma ed25519 (la usan los tests de protocolo).
#[cfg(test)]
pub fn verify_ed25519(public: &[u8], message: &[u8], signature: &[u8]) -> bool {
    UnparsedPublicKey::new(&ED25519, public)
        .verify(message, signature)
        .is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use ring::signature::KeyPair as _;
    use std::os::unix::net::UnixStream as StdStream;

    /// Clave de fixture: archivo OpenSSH (bytes), SshKey y pública.
    fn fixture() -> (Vec<u8>, SshKey, Vec<u8>) {
        let mut seed = [0u8; 32];
        for (index, byte) in seed.iter_mut().enumerate() {
            *byte = (index * 7 + 3) as u8;
        }
        let pair = Ed25519KeyPair::from_seed_unchecked(&seed).expect("semilla válida");
        let public = pair.public_key().as_ref().to_vec();

        let mut file = Vec::new();
        file.extend_from_slice(OPENSSH_MAGIC);
        push_string(&mut file, b"none");
        push_string(&mut file, b"none");
        push_string(&mut file, b"");
        push_u32(&mut file, 1);
        let mut public_blob = Vec::new();
        push_string(&mut public_blob, KEY_TYPE.as_bytes());
        push_string(&mut public_blob, &public);
        push_string(&mut file, &public_blob);
        let mut section = Vec::new();
        push_u32(&mut section, 0x1234_5678);
        push_u32(&mut section, 0x1234_5678);
        push_string(&mut section, KEY_TYPE.as_bytes());
        push_string(&mut section, &public);
        let mut private = seed.to_vec();
        private.extend_from_slice(&public);
        push_string(&mut section, &private);
        push_string(&mut section, b"fixture");
        while section.len() % 8 != 0 {
            section.push(section.len() as u8);
        }
        file.extend_from_slice(&section);

        let mut blob = Vec::new();
        push_string(&mut blob, KEY_TYPE.as_bytes());
        push_string(&mut blob, &public);
        (
            file,
            SshKey {
                blob,
                comment: "fixture".to_string(),
                seed: seed.to_vec(),
            },
            public,
        )
    }

    fn base64_encode(input: &[u8]) -> String {
        let mut out = String::new();
        for chunk in input.chunks(3) {
            let mut buffer = [0u8; 3];
            buffer[..chunk.len()].copy_from_slice(chunk);
            let value = u32::from_be_bytes([0, buffer[0], buffer[1], buffer[2]]);
            for index in 0..4 {
                let shift = 18 - index * 6;
                let character = BASE64[(value >> shift & 0x3F) as usize] as char;
                out.push(character);
            }
        }
        let padding = (3 - input.len() % 3) % 3;
        out.truncate(out.len() - padding);
        for _ in 0..padding {
            out.push('=');
        }
        out
    }

    fn to_pem(file: &[u8]) -> String {
        let body = base64_encode(file);
        format!(
            "{PEM_HEADER}\n{}\n{PEM_FOOTER}\n",
            body.as_bytes()
                .chunks(64)
                .map(|chunk| String::from_utf8_lossy(chunk))
                .collect::<String>()
        )
    }

    #[test]
    fn parsea_la_clave_openssh_en_pem() {
        let (file, _key, public) = fixture();
        let parsed_pem = parse_openssh_ed25519(&to_pem(&file)).expect("PEM válido");
        assert_eq!(parsed_pem.public, public);
        assert_eq!(parsed_pem.seed.len(), 32);
        let error = parse_openssh_ed25519("no-es-pem").expect_err("crudo falla");
        assert!(error.contains("PEM"), "{error}");
    }

    #[test]
    fn rechaza_claves_cifradas_y_tipos_distintos() {
        let (file, _key, _public) = fixture();
        // ciphername "none" (4+4 bytes) → "aes256-ctr" (4+10 bytes).
        let mut rewritten = Vec::new();
        rewritten.extend_from_slice(OPENSSH_MAGIC);
        push_string(&mut rewritten, b"aes256-ctr");
        rewritten.extend_from_slice(&file[OPENSSH_MAGIC.len() + 8..]);
        let error = parse_openssh_ed25519(&to_pem(&rewritten)).expect_err("cifrada falla");
        assert!(error.contains("cifrada"), "{error}");
    }

    #[test]
    fn el_protocolo_responde_identidades_firma_y_fallos() {
        let (_file, key, public) = fixture();
        let directory = tempfile::tempdir().expect("tempdir");
        let path = directory.path().join("agent.sock");
        let listener = UnixListener::bind(&path).expect("bind");
        let stop = Arc::new(AtomicBool::new(false));
        let provider: KeyProvider = {
            let keys = vec![key.clone()];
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
            1
        );
        let mut reader = Reader::new(&payload[5..]);
        assert_eq!(reader.string().expect("blob").to_vec(), key.blob);
        assert_eq!(reader.string().expect("comentario"), b"fixture");

        let message = b"mensaje de prueba";
        let mut request = vec![REQUEST_SIGN];
        push_string(&mut request, &key.blob);
        push_string(&mut request, message);
        write_msg(&mut stream, &request).expect("firma");
        let payload = read_msg(&mut stream).expect("firma");
        assert_eq!(payload[0], RESPONSE_SIGN);
        let mut reader = Reader::new(&payload[1..]);
        assert_eq!(reader.string().expect("tipo"), KEY_TYPE.as_bytes());
        let signature = reader.string().expect("sig").to_vec();
        assert!(verify_ed25519(&public, message, &signature));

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
