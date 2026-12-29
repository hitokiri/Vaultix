//! Servidor loopback para las ceremonias WebAuthn (desbloqueo y enrolado con
//! passkey).
//!
//! El webview de Tauri no se puede confiar para WebAuthn, así que la app abre
//! el navegador del sistema en `http://localhost:<puerto-aleatorio>`: la página
//! corre la ceremonia (incluida la evaluación PRF) y envía el resultado a este
//! servidor con un token de un solo uso. `webauthn-rs` verifica la atestación
//! o la aserción; el output PRF viaja junto (la página y el callback comparten
//! origen y el servidor rechaza orígenes ajenos y tokens viejos).
//!
//! Diseño completo en `spikes/webauthn-prf/README.md`.

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::{Duration, Instant};

use base64::Engine;
use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use url::Url;
use uuid::Uuid;
use vaultix_core::Vault;
use vaultix_core::passkey::{self, PasskeySidecar, VaultSecret};
use webauthn_rs::prelude::*;

use crate::state::{AppState, Session};

pub const ENROLL_DONE_EVENT: &str = "passkey-enroll-done";
pub const UNLOCK_DONE_EVENT: &str = "passkey-unlock-done";
pub const DIAGNOSE_DONE_EVENT: &str = "passkey-diagnose-done";

const FLOW_TIMEOUT: Duration = Duration::from_secs(180);
const DIAGNOSE_TIMEOUT: Duration = Duration::from_secs(600);
const PAGE_HTML: &str = include_str!("passkey_page.html");
const PAGE_JS: &str = include_str!("passkey_page.js");
const PAGE_CSS: &str = include_str!("passkey_page.css");
const DIAG_PAGE_HTML: &str = include_str!("passkey_diag_page.html");
const DIAG_PAGE_JS: &str = include_str!("passkey_diag_page.js");
const DIAG_PAGE_CSS: &str = include_str!("passkey_diag_page.css");

const STATE_POISONED: &str = "el estado compartido de la aplicación está bloqueado";
const NO_SESSION: &str = "no hay ninguna bóveda abierta";

#[derive(Clone, Copy, PartialEq, Eq)]
enum Mode {
    Enroll,
    Unlock,
    Diagnose,
}

impl Mode {
    fn timeout(self) -> Duration {
        match self {
            Mode::Enroll | Mode::Unlock => FLOW_TIMEOUT,
            Mode::Diagnose => DIAGNOSE_TIMEOUT,
        }
    }

    fn name(self) -> &'static str {
        match self {
            Mode::Enroll => "enroll",
            Mode::Unlock => "unlock",
            Mode::Diagnose => "diagnose",
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct StatePayload<'a> {
    mode: &'a str,
    token: &'a str,
    /// Salt PRF en base64url, para el `eval` de la página.
    salt: String,
    options: serde_json::Value,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct FinishPayload {
    token: String,
    credential: serde_json::Value,
    prf_output: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct DonePayload {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    vault_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    entry_count: Option<usize>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DiagnoseStepRequest {
    token: String,
    stage: String,
    credential: serde_json::Value,
    #[serde(default)]
    prf_enabled: Option<bool>,
    #[serde(default)]
    prf_first: Option<bool>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct DiagnoseSummary {
    create_prf: bool,
    create_prf_enabled: Option<bool>,
    assert_prf: bool,
    assert_prf_enabled: Option<bool>,
    assert_user_verified: bool,
    assert_backup_state: bool,
    assert_backup_eligible: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DiagnoseStepResponse {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    next: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    options: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    summary: Option<DiagnoseSummary>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct DiagnoseDonePayload {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    create_prf: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    assert_prf: Option<bool>,
}

#[derive(Clone, Copy)]
struct DiagnosePrf {
    enabled: Option<bool>,
    first: bool,
}

struct Flow {
    mode: Mode,
    expected_origin: String,
    webauthn: Webauthn,
    token: String,
    salt_b64: String,
    sidecar: Option<PasskeySidecar>,
    sidecar_path: Option<PathBuf>,
    secret: Option<VaultSecret>,
    vault_path: Option<PathBuf>,
    registration: Option<PasskeyRegistration>,
    authentication: Option<PasskeyAuthentication>,
    diagnose_create: Option<DiagnosePrf>,
}

/// Enrolla una passkey para la bóveda abierta; devuelve la URL a abrir.
pub fn start_enroll(app: &AppHandle, state: &AppState) -> Result<String, String> {
    let (secret, vault_path) = {
        let guard = state
            .session
            .lock()
            .map_err(|_| STATE_POISONED.to_string())?;
        let session = guard.as_ref().ok_or(NO_SESSION)?;
        (session.secret.clone(), session.vault.path().to_path_buf())
    };
    let sidecar_path = PasskeySidecar::sidecar_path(&vault_path);
    let sidecar = if sidecar_path.exists() {
        PasskeySidecar::load(&sidecar_path).map_err(|error| error.to_string())?
    } else {
        PasskeySidecar::new().map_err(|error| error.to_string())?
    };
    start_flow(
        app,
        state,
        Mode::Enroll,
        Some(secret),
        None,
        Some(sidecar),
        Some(sidecar_path),
    )
}

/// Arranca el diagnóstico PRF: una ceremonia `create()` seguida de una
/// `get()` sobre la misma credencial, para ver si el autenticador devuelve
/// PRF en cada tiempo. No toca el sidecar ni exige la bóveda abierta.
pub fn start_diagnose(app: &AppHandle, state: &AppState) -> Result<String, String> {
    start_flow(app, state, Mode::Diagnose, None, None, None, None)
}

/// Desbloquea un vault con una de sus passkeys; devuelve la URL a abrir.
pub fn start_unlock(
    app: &AppHandle,
    state: &AppState,
    vault_path: &Path,
) -> Result<String, String> {
    let sidecar_path = PasskeySidecar::sidecar_path(vault_path);
    if !sidecar_path.exists() {
        return Err("este vault no tiene passkeys registradas".to_string());
    }
    let sidecar = PasskeySidecar::load(&sidecar_path).map_err(|error| error.to_string())?;
    if sidecar.credentials.is_empty() {
        return Err("este vault no tiene passkeys registradas".to_string());
    }
    for record in &sidecar.credentials {
        serde_json::from_str::<Passkey>(&record.credential)
            .map_err(|error| format!("la credencial del sidecar está corrupta: {error}"))?;
    }
    start_flow(
        app,
        state,
        Mode::Unlock,
        None,
        Some(vault_path.to_path_buf()),
        Some(sidecar),
        Some(sidecar_path),
    )
}

fn build_webauthn(port: u16) -> Result<Webauthn, String> {
    let origin =
        Url::parse(&format!("http://localhost:{port}")).map_err(|error| error.to_string())?;
    WebauthnBuilder::new("localhost", &origin)
        .map_err(|error| error.to_string())?
        .allow_any_port(true)
        .timeout(FLOW_TIMEOUT)
        .rp_name("Vaultix")
        .build()
        .map_err(|error| error.to_string())
}

fn random_token() -> Result<String, String> {
    let mut bytes = [0u8; 16];
    getrandom::getrandom(&mut bytes).map_err(|error| error.to_string())?;
    Ok(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
}

fn start_flow(
    app: &AppHandle,
    state: &AppState,
    mode: Mode,
    secret: Option<VaultSecret>,
    vault_path: Option<PathBuf>,
    sidecar: Option<PasskeySidecar>,
    sidecar_path: Option<PathBuf>,
) -> Result<String, String> {
    let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(|error| error.to_string())?;
    let port = listener
        .local_addr()
        .map_err(|error| error.to_string())?
        .port();
    let expected_origin = format!("http://localhost:{port}");
    let webauthn = build_webauthn(port)?;
    let salt = match &sidecar {
        Some(sidecar) => sidecar.salt_bytes().map_err(|error| error.to_string())?,
        None => passkey::generate_salt().map_err(|error| error.to_string())?,
    };
    let salt_b64 = URL_SAFE_NO_PAD.encode(salt);
    let token = random_token()?;

    let (options, registration, authentication) = match mode {
        Mode::Enroll | Mode::Diagnose => {
            let (challenge, registration) = webauthn
                .start_passkey_registration(Uuid::new_v4(), "vaultix", "Vaultix", None)
                .map_err(|error| error.to_string())?;
            let options = serde_json::to_value(&challenge).map_err(|error| error.to_string())?;
            (options, Some(registration), None)
        }
        Mode::Unlock => {
            let sidecar = sidecar.as_ref().ok_or("el flujo de desbloqueo expiró")?;
            let passkeys = sidecar
                .credentials
                .iter()
                .map(|record| {
                    serde_json::from_str::<Passkey>(&record.credential)
                        .map_err(|error| error.to_string())
                })
                .collect::<Result<Vec<Passkey>, String>>()?;
            let (challenge, authentication) = webauthn
                .start_passkey_authentication(&passkeys)
                .map_err(|error| error.to_string())?;
            let options = serde_json::to_value(&challenge).map_err(|error| error.to_string())?;
            (options, None, Some(authentication))
        }
    };

    state.passkey_cancel.store(false, Ordering::SeqCst);
    let cancel = state.passkey_cancel.clone();
    let flow = Flow {
        mode,
        expected_origin,
        webauthn,
        token,
        salt_b64,
        sidecar,
        sidecar_path,
        secret,
        vault_path,
        registration,
        authentication,
        diagnose_create: None,
    };

    let app = app.clone();
    thread::spawn(move || serve(app, listener, flow, options, cancel));
    Ok(format!("http://localhost:{port}/"))
}

fn ceremony_over(
    app: &AppHandle,
    mode: Mode,
    started: Instant,
    timeout: Duration,
    cancel: &AtomicBool,
) -> bool {
    let cancelled = cancel.load(Ordering::SeqCst);
    if cancelled || started.elapsed() > timeout {
        let reason = if cancelled {
            "el flujo fue cancelado"
        } else {
            "tiempo de la ceremonia agotado"
        };
        if mode == Mode::Diagnose {
            emit_diagnose(
                app,
                &DiagnoseDonePayload {
                    ok: false,
                    error: Some(reason.to_string()),
                    create_prf: None,
                    assert_prf: None,
                },
            );
        } else {
            emit_done(
                app,
                &mode,
                &DonePayload {
                    ok: false,
                    error: Some(reason.to_string()),
                    vault_name: None,
                    entry_count: None,
                },
            );
        }
        true
    } else {
        false
    }
}

fn serve(
    app: AppHandle,
    listener: TcpListener,
    mut flow: Flow,
    options: serde_json::Value,
    cancel: Arc<AtomicBool>,
) {
    let started = Instant::now();
    let timeout = flow.mode.timeout();
    listener.set_nonblocking(true).ok();

    loop {
        if ceremony_over(&app, flow.mode, started, timeout, &cancel) {
            break;
        }
        match listener.accept() {
            Ok((mut stream, _)) => {
                stream.set_read_timeout(Some(Duration::from_secs(5))).ok();
                if handle_connection(&app, &mut flow, &options, &mut stream) {
                    break;
                }
            }
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                thread::sleep(Duration::from_millis(100));
            }
            Err(_) => break,
        }
    }
}

fn handle_connection(
    app: &AppHandle,
    flow: &mut Flow,
    options: &serde_json::Value,
    stream: &mut TcpStream,
) -> bool {
    let Some((method, path, origin, body)) = read_request(stream) else {
        return false;
    };
    if origin
        .as_deref()
        .is_some_and(|origin| origin != flow.expected_origin)
    {
        respond(
            stream,
            "403 Forbidden",
            "text/plain",
            b"origen no permitido",
        );
        return false;
    }
    match (method.as_str(), path.as_str()) {
        ("GET", "/") => {
            let html = if flow.mode == Mode::Diagnose {
                DIAG_PAGE_HTML
            } else {
                PAGE_HTML
            };
            respond(
                stream,
                "200 OK",
                "text/html; charset=utf-8",
                html.as_bytes(),
            );
            false
        }
        ("GET", "/page.js") => {
            respond(
                stream,
                "200 OK",
                "application/javascript; charset=utf-8",
                PAGE_JS.as_bytes(),
            );
            false
        }
        ("GET", "/page.css") => {
            respond(
                stream,
                "200 OK",
                "text/css; charset=utf-8",
                PAGE_CSS.as_bytes(),
            );
            false
        }
        ("GET", "/diag.js") if flow.mode == Mode::Diagnose => {
            respond(
                stream,
                "200 OK",
                "application/javascript; charset=utf-8",
                DIAG_PAGE_JS.as_bytes(),
            );
            false
        }
        ("GET", "/diag.css") if flow.mode == Mode::Diagnose => {
            respond(
                stream,
                "200 OK",
                "text/css; charset=utf-8",
                DIAG_PAGE_CSS.as_bytes(),
            );
            false
        }
        ("GET", "/state") => {
            let payload = StatePayload {
                mode: flow.mode.name(),
                token: &flow.token,
                salt: flow.salt_b64.clone(),
                options: options.clone(),
            };
            match serde_json::to_vec(&payload) {
                Ok(bytes) => respond(stream, "200 OK", "application/json", &bytes),
                Err(_) => respond(
                    stream,
                    "500 Internal Server Error",
                    "text/plain",
                    "serialización".as_bytes(),
                ),
            }
            false
        }
        ("POST", "/step") if flow.mode == Mode::Diagnose => {
            let (payload, done) = diagnose_step(flow, &body);
            let bytes = serde_json::to_vec(&payload).unwrap_or_else(|_| {
                r#"{"ok":false,"error":"serialización del resultado"}"#
                    .as_bytes()
                    .to_vec()
            });
            let status = if payload.ok {
                "200 OK"
            } else {
                "400 Bad Request"
            };
            respond(stream, status, "application/json", &bytes);
            if done {
                let summary = payload.summary.as_ref();
                emit_diagnose(
                    app,
                    &DiagnoseDonePayload {
                        ok: payload.ok,
                        error: payload.error.clone(),
                        create_prf: summary.map(|entry| entry.create_prf),
                        assert_prf: summary.map(|entry| entry.assert_prf),
                    },
                );
            }
            done
        }
        ("POST", "/finish") => {
            let payload = finish(flow, app, &body);
            let bytes = serde_json::to_vec(&payload).unwrap_or_else(|_| {
                r#"{"ok":false,"error":"serialización del resultado"}"#
                    .as_bytes()
                    .to_vec()
            });
            let status = if payload.ok {
                "200 OK"
            } else {
                "400 Bad Request"
            };
            respond(stream, status, "application/json", &bytes);
            emit_done(app, &flow.mode, &payload);
            true
        }
        _ => {
            respond(stream, "404 Not Found", "text/plain", b"no encontrado");
            false
        }
    }
}

fn emit_done(app: &AppHandle, mode: &Mode, payload: &DonePayload) {
    let event = if *mode == Mode::Enroll {
        ENROLL_DONE_EVENT
    } else {
        UNLOCK_DONE_EVENT
    };
    let _ = app.emit(event, payload);
}

fn emit_diagnose(app: &AppHandle, payload: &DiagnoseDonePayload) {
    let _ = app.emit(DIAGNOSE_DONE_EVENT, payload);
}

fn finish(flow: &Flow, app: &AppHandle, body: &[u8]) -> DonePayload {
    let result = run_finish(flow, app, body);
    match result {
        Ok(payload) => payload,
        Err(error) => DonePayload {
            ok: false,
            error: Some(error),
            vault_name: None,
            entry_count: None,
        },
    }
}

fn run_finish(flow: &Flow, app: &AppHandle, body: &[u8]) -> Result<DonePayload, String> {
    let payload: FinishPayload = serde_json::from_slice(body).map_err(|_| "payload inválido")?;
    if payload.token != flow.token {
        return Err("token inválido".to_string());
    }
    let prf_output = STANDARD
        .decode(payload.prf_output.trim())
        .map_err(|_| "el output PRF no es base64 válido")?;
    match flow.mode {
        Mode::Enroll => finish_enroll(flow, &prf_output, &payload.credential),
        Mode::Unlock => finish_unlock(flow, app, &prf_output, &payload.credential),
        Mode::Diagnose => Err("el diagnóstico usa el endpoint /step".to_string()),
    }
}

fn finish_enroll(
    flow: &Flow,
    prf_output: &[u8],
    credential: &serde_json::Value,
) -> Result<DonePayload, String> {
    let registration = flow
        .registration
        .as_ref()
        .ok_or("el flujo de enrolado expiró")?;
    let register: RegisterPublicKeyCredential = serde_json::from_value(credential.clone())
        .map_err(|error| format!("la atestación es ilegible: {error}"))?;
    let passkey = flow
        .webauthn
        .finish_passkey_registration(&register, registration)
        .map_err(|error| format!("la atestación no verificó: {error}"))?;
    let credential_id = URL_SAFE_NO_PAD.encode(passkey.cred_id().as_slice());
    let credential_json = serde_json::to_string(&passkey).map_err(|error| error.to_string())?;
    let secret = flow.secret.as_ref().ok_or(NO_SESSION)?;
    let sidecar = flow.sidecar.as_ref().ok_or("el flujo de enrolado expiró")?;
    let salt = sidecar.salt_bytes().map_err(|error| error.to_string())?;
    let record = passkey::wrap_record(
        &credential_id,
        &credential_json,
        prf_output,
        &salt,
        &sidecar.vault_uuid,
        secret,
    )
    .map_err(|error| error.to_string())?;
    let mut updated = sidecar.clone();
    updated.add(record);
    let sidecar_path = flow
        .sidecar_path
        .as_ref()
        .ok_or("la ruta del sidecar está ausente")?;
    updated
        .save(sidecar_path)
        .map_err(|error| error.to_string())?;
    Ok(DonePayload {
        ok: true,
        error: None,
        vault_name: None,
        entry_count: None,
    })
}

fn finish_unlock(
    flow: &Flow,
    app: &AppHandle,
    prf_output: &[u8],
    credential: &serde_json::Value,
) -> Result<DonePayload, String> {
    let authentication = flow
        .authentication
        .as_ref()
        .ok_or("el flujo de desbloqueo expiró")?;
    let public_key: PublicKeyCredential = serde_json::from_value(credential.clone())
        .map_err(|error| format!("la aserción es ilegible: {error}"))?;
    let result = flow
        .webauthn
        .finish_passkey_authentication(&public_key, authentication)
        .map_err(|error| format!("la aserción no verificó: {error}"))?;

    let credential_id = URL_SAFE_NO_PAD.encode(public_key.raw_id.as_slice());
    let sidecar = flow
        .sidecar
        .as_ref()
        .ok_or("el flujo de desbloqueo expiró")?;
    let sidecar_path = flow
        .sidecar_path
        .as_ref()
        .ok_or("la ruta del sidecar está ausente")?;
    let salt = sidecar.salt_bytes().map_err(|error| error.to_string())?;
    let vault_uuid = sidecar.vault_uuid.clone();
    let index = sidecar
        .credentials
        .iter()
        .position(|record| record.credential_id == credential_id)
        .ok_or("esa credencial no está registrada en este vault")?;

    let mut passkey: Passkey = serde_json::from_str(&sidecar.credentials[index].credential)
        .map_err(|error| error.to_string())?;
    if result.needs_update() && passkey.update_credential(&result) == Some(true) {
        let mut updated = sidecar.clone();
        updated.credentials[index].credential =
            serde_json::to_string(&passkey).map_err(|error| error.to_string())?;
        updated
            .save(sidecar_path)
            .map_err(|error| error.to_string())?;
    }

    let secret =
        passkey::unwrap_record(&sidecar.credentials[index], prf_output, &salt, &vault_uuid)
            .map_err(|error| error.to_string())?;
    let master_key = secret.to_master_key().map_err(|error| error.to_string())?;
    let vault_path = flow.vault_path.clone().ok_or("ruta del vault ausente")?;
    let vault = Vault::open(&vault_path, &master_key).map_err(|error| error.to_string())?;

    let name = vault_path
        .file_stem()
        .map(|stem| stem.to_string_lossy().into_owned())
        .unwrap_or_default();
    let entry_count = vault.database().iter_all_entries().count();
    let state = app.state::<AppState>();
    {
        let mut session = state
            .session
            .lock()
            .map_err(|_| STATE_POISONED.to_string())?;
        *session = Some(Session {
            vault,
            secret: secret.clone(),
        });
    }
    state.watcher.set_path(&vault_path);
    Ok(DonePayload {
        ok: true,
        error: None,
        vault_name: Some(name),
        entry_count: Some(entry_count),
    })
}

fn diagnose_step(flow: &mut Flow, body: &[u8]) -> (DiagnoseStepResponse, bool) {
    match diagnose_run(flow, body) {
        Ok(response) => {
            let done = response.next.is_none();
            (response, done)
        }
        Err(error) => (
            DiagnoseStepResponse {
                ok: false,
                error: Some(error),
                next: None,
                options: None,
                summary: None,
            },
            true,
        ),
    }
}

fn diagnose_run(flow: &mut Flow, body: &[u8]) -> Result<DiagnoseStepResponse, String> {
    let payload: DiagnoseStepRequest =
        serde_json::from_slice(body).map_err(|_| "payload inválido")?;
    if payload.token != flow.token {
        return Err("token inválido".to_string());
    }
    match payload.stage.as_str() {
        "create" => {
            let registration = flow
                .registration
                .as_ref()
                .ok_or("el paso 1 del diagnóstico expiró")?;
            let register: RegisterPublicKeyCredential =
                serde_json::from_value(payload.credential.clone())
                    .map_err(|error| format!("la atestación es ilegible: {error}"))?;
            let passkey = flow
                .webauthn
                .finish_passkey_registration(&register, registration)
                .map_err(|error| format!("la atestación no verificó: {error}"))?;
            flow.diagnose_create = Some(DiagnosePrf {
                enabled: payload.prf_enabled,
                first: payload.prf_first.unwrap_or(false),
            });
            let (challenge, authentication) = flow
                .webauthn
                .start_passkey_authentication(std::slice::from_ref(&passkey))
                .map_err(|error| error.to_string())?;
            flow.authentication = Some(authentication);
            let options = serde_json::to_value(&challenge).map_err(|error| error.to_string())?;
            Ok(DiagnoseStepResponse {
                ok: true,
                error: None,
                next: Some("assert".to_string()),
                options: Some(options),
                summary: None,
            })
        }
        "assert" => {
            let public_key: PublicKeyCredential =
                serde_json::from_value(payload.credential.clone())
                    .map_err(|error| format!("la aserción es ilegible: {error}"))?;
            let authentication = flow
                .authentication
                .as_ref()
                .ok_or("el paso 2 del diagnóstico expiró")?;
            let result = flow
                .webauthn
                .finish_passkey_authentication(&public_key, authentication)
                .map_err(|error| format!("la aserción no verificó: {error}"))?;
            let create = flow.diagnose_create.unwrap_or(DiagnosePrf {
                enabled: None,
                first: false,
            });
            Ok(DiagnoseStepResponse {
                ok: true,
                error: None,
                next: None,
                options: None,
                summary: Some(DiagnoseSummary {
                    create_prf: create.first,
                    create_prf_enabled: create.enabled,
                    assert_prf: payload.prf_first.unwrap_or(false),
                    assert_prf_enabled: payload.prf_enabled,
                    assert_user_verified: result.user_verified(),
                    assert_backup_state: result.backup_state(),
                    assert_backup_eligible: result.backup_eligible(),
                }),
            })
        }
        _ => Err("etapa de diagnóstico desconocida".to_string()),
    }
}

fn read_request(stream: &mut TcpStream) -> Option<(String, String, Option<String>, Vec<u8>)> {
    let mut buf = Vec::new();
    let mut chunk = [0u8; 4096];
    loop {
        if buf.windows(4).any(|window| window == b"\r\n\r\n") {
            break;
        }
        match stream.read(&mut chunk) {
            Ok(0) | Err(_) => return None,
            Ok(read) => buf.extend_from_slice(&chunk[..read]),
        }
    }
    let head_end = buf.windows(4).position(|window| window == b"\r\n\r\n")? + 4;
    let head = String::from_utf8_lossy(&buf[..head_end]).into_owned();
    let mut lines = head.lines();
    let request_line = lines.next()?.to_string();
    let mut content_length = 0usize;
    let mut origin = None;
    for line in lines {
        let Some((name, value)) = line.split_once(':') else {
            continue;
        };
        let value = value.trim();
        if name.trim().eq_ignore_ascii_case("content-length") {
            content_length = value.parse().unwrap_or(0);
        } else if name.trim().eq_ignore_ascii_case("origin") {
            origin = Some(value.to_string());
        }
    }
    let mut body = buf[head_end..].to_vec();
    while body.len() < content_length {
        match stream.read(&mut chunk) {
            Ok(0) | Err(_) => break,
            Ok(read) => body.extend_from_slice(&chunk[..read]),
        }
    }
    body.truncate(content_length);
    let mut parts = request_line.split_whitespace();
    let method = parts.next()?.to_string();
    let path = parts.next()?.to_string();
    Some((method, path, origin, body))
}

fn respond(stream: &mut TcpStream, status: &str, content_type: &str, body: &[u8]) {
    let _ = write!(
        stream,
        "HTTP/1.1 {status}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(body);
    let _ = stream.flush();
}
