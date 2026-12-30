# Arquitectura técnica de Vaultix

**Versión:** 0.1.0 (Fase 1) · **Audiencia:** desarrollo y mantenimiento

Documento de referencia técnica: workspace, puentes, modelo de datos, decisiones de
seguridad, flujos y pruebas. El manual de usuario está en
[MANUAL-USUARIO.md](MANUAL-USUARIO.md) / [MANUAL-USUARIO-EN.md](MANUAL-USUARIO-EN.md);
el plan y su backlog, en [PLAN-FASE-1.md](PLAN-FASE-1.md); la verificación contra
clientes externos, en [INTEROP-MATRIZ.md](INTEROP-MATRIZ.md).

---

## 1. Resumen

Vaultix es una app desktop **Tauri 2** (frontend React + TypeScript + Vite, backend
Rust) sobre archivos **KDBX 4.1** reales: AES-256 con llave derivada por Argon2id,
leída y escrita con el crate [`keepass`](https://docs.rs/keepass) 0.18.9. No hay modo
web ni backend propio: la app es local-first y todo el estado vive en el archivo
`.kdbx` del usuario más un pequeño directorio de configuración de la app.

Principios rectores (de [PLAN-FASE-1.md](PLAN-FASE-1.md)):

- **El formato manda:** KDBX 4.1 estricto; la interoperabilidad con KeePassXC /
  KeePassDX es criterio de aceptación, no un extra.
- **Rust para lo crítico:** cifrado, parseo y persistencia en `vaultix-core`; el
  frontend nunca toca el archivo directamente.
- **Traits ante hardcodeo:** la fuente de llave es un trait (`KeySource`) para que el
  adaptador YubiKey/challenge-response de la Fase 2 se enchufe sin tocar el resto.

## 2. Workspace

```text
Cargo workspace (resolver 3)          npm workspace (@vaultix/desktop)
├── crates/vaultix-core/              └── apps/desktop/
│   └── core KDBX: open/create/save,        ├── src/            React + TS + Vite
│       keyfiles, KDF, errores              ├── src-tauri/      backend Rust (app)
└── apps/desktop/src-tauri/            └── package.json
    └── comandos Tauri, mapping,
        backups, WiFi, keychain, watch
spikes/ (excluidos del workspace)      kdbx-roundtrip, yubikey-mock,
                                       webauthn-prf, browser-extension,
                                       sync-conflict
```

- **`crates/vaultix-core`** — núcleo sin UI ni Tauri: `vault.rs` (`Vault`,
  `KdfParams`), `keys.rs` (`KeySource`, `MasterKey`), `passkey.rs` (`VaultSecret`,
  `PasskeySidecar`, envoltura AES-256-GCM con clave HKDF-SHA256 derivada de la salida
  PRF de WebAuthn), `error.rs` (`CoreError`).
  Tests: `roundtrip.rs`, `error_matrix.rs`, `large_vault.rs`,
  `real_vault_probe.rs`.
- **`apps/desktop/src-tauri`** — la app: `commands.rs` (RPC), `mapping.rs`
  (KDBX ↔ UI), `backup.rs`, `recent.rs`, `keychain.rs`, `file_watch.rs`,
  `session_lock.rs`, `wifi.rs`, `state.rs`, `lib.rs`/`main.rs`.
- **`apps/desktop/src`** — frontend: `App.tsx`, `components/`, `lib/`, `data/`.
- **`spikes/`** — experimentos descartables que alimentaron decisiones (round-trip
  KDBX, challenge-response YubiKey); no compilan con el workspace.

## 3. Backend Rust (src-tauri)

### 3.1 Estado y ciclo de vida

`lib.rs` construye la app con:

- `AppState { session: Mutex<Option<Session>>, watcher: Arc<FileWatcher> }` —
  `Session` guarda la `Vault` abierta; el mutex serializa el acceso y cada comando
  pasa por `lock_session` (`commands.rs:95`).
- `setup()` lanza dos hilos/monitores: `session_lock::spawn` (bloqueo de sesión del
  sistema, Linux) y `file_watch::spawn` (cambios externos del archivo), registra el
  hotkey global de Auto-Type (`CommandOrControl+Alt+A`, best-effort: si el SO lo
  rechaza la app sigue funcionando), y construye el icono de la bandeja del sistema
  (`tray.rs`, best-effort: sin bandeja disponible la app sigue solo con ventana).
- `invoke_handler` registra los 40 comandos de la tabla siguiente.

### 3.2 Comandos Tauri (RPC frontend ↔ backend)

| Comando | Responsabilidad |
| --- | --- |
| `vault_open` | Abre un `.kdbx` con `MasterKey` (contraseña + keyfile opcional raw/hex); en `spawn_blocking` (KDF CPU-bound); registra el reciente y apunta el watcher. |
| `vault_create` | Crea bóveda nueva (Argon2id por defecto, hasta 4 lanes); ídem recientes/watcher. |
| `vault_save` | Backup best-effort + guardado atómico (`Vault::save`). |
| `vault_close` | Descarta la sesión (llave derivada fuera de memoria) y limpia el watcher. |
| `vault_kdf_info` | Parámetros KDF actuales leídos de `db.config.kdf_config`. |
| `vault_transform_kdf` | Re-deriva la llave con nuevos parámetros (ver flujo §7.3). |
| `backup_settings_get/set` | Lee/escribe `backups.json` del dir de configuración, con validación. |
| `entries_list` | Serializa todas las entradas a `RpcEntry` vía `mapping::entries_to_rpc`. |
| `entry_create/update/delete` | CRUD sobre la base en memoria + backup + guardado atómico por operación. |
| `recent_list` | Últimos 8 archivos (`recent.json`). |
| `wifi_connect` | Conecta la red de una entrada Wi-Fi con la herramienta nativa del SO (§5.4). |
| `keychain_available/store/read/delete` | CRUD sobre el keychain del sistema (crate `keyring` v4, servicio `vaultix`). |
| `file_trash` | Mueve un `.kdbx` a la papelera del SO (crate `trash`); rechaza inexistentes, extensiones distintas y la bóveda abierta. |
| `custom_templates_list/save` | Lee/escribe `custom_templates.json` del dir de configuración (plantillas del diseñador; upsert por id, solo prefijo `custom-`). |
| `tray_active` | Indica si el icono de la bandeja del sistema se construyó (`AppState.tray_active`). |
| `tray_set_enabled/set_menu` | Activa o desactiva la visibilidad del icono (ajuste `trayIcon`) y reemplaza las etiquetas del menú al cambiar de idioma. |
| `ssh_agent_start/stop/status` | Agente SSH local (unix): arranca/detiene el listener y devuelve `{ running, socket }`; sirve las claves ed25519 de la bóveda abierta. |
| `auto_type` | Auto-Type (v1): tras 700 ms lee `username`/`user` + `password` de la entrada y las inyecta en la ventana enfocada; errores por el evento `auto-type-error`. |
| `vault_export` | Exporta la bóveda abierta a JSON (`RpcEntry` completo) o CSV KeePassXC (`Title,Username,Password,URL,Notes`) en la ruta elegida. |
| `vault_import` | Importa JSON o CSV a payloads `EntryWrite`, los añade en la raíz, hace backup y guarda; devuelve `{ format, path, entries }`. |
| `passkey_enroll_start` | Arranca la ceremonia WebAuthn de registro (passkey_server loopback) con la sesión abierta; devuelve la URL local a abrir en el navegador del sistema. |
| `passkey_diagnose_start` | Ceremonia de diagnóstico PRF (create + get de prueba, timeout de 600 s): reporta si el proveedor expone `hmac-secret` sin tocar el sidecar; devuelve la URL local a abrir en el navegador del sistema. |
| `passkey_unlock_start` | Arranca la ceremonia de authentication contra el sidecar `<vault>.vaultix`; la salida PRF desenvuelve `VaultSecret` y abre la bóveda. |
| `passkey_cancel` | Marca la cancelación del flujo en curso (`AppState.passkey_cancel`); el servidor la aborta y emite el evento con error. |
| `passkey_list` | Lista las credenciales del sidecar (`credentialId`); sidecar ausente → lista vacía. |
| `passkey_revoke` | Elimina una credencial del sidecar; si no queda ninguna, borra el sidecar. |
| `azure_status` | Estado de la integración opcional con Azure Key Vault: si está instalado `az` y la sesión (`az account show` → cuenta, suscripción, tenant). |
| `azure_login` | Ejecuta `az login` (abre el navegador del sistema y bloquea hasta completar la autenticación) y devuelve el nuevo estado. |
| `azure_logout` | Cierra la sesión de Azure CLI (`az logout`) para iniciar con otra cuenta; devuelve el nuevo estado. |
| `azure_subscriptions` | Suscripciones de la cuenta (`az account list`). |
| `azure_vaults_list` | Key Vaults accesibles de una suscripción (`az keyvault list --subscription`); sin parámetro → suscripción actual. |
| `azure_secrets_list` | Metadatos de los secretos de un vault (`az keyvault secret list`): nombre, enabled y contentType — sin valores. |
| `azure_secret_get` | Valor y metadatos de un secreto (`az keyvault secret show`): tags, content type, fechas (created/updated/activation/expires) e identificador; se usa al importar y al actualizar. |
| `azure_secret_set` | Crea/actualiza un secreto (`az keyvault secret set --file` con temporal 0600: el valor nunca pasa por argv). Lo invoca el formulario de edición (`EntryEdit`) cuando la plantilla es `azkv` («Subir a Azure Key Vault»). |

### 3.3 Eventos Tauri (backend → frontend)

| Evento | Emisor | Consumidor |
| --- | --- | --- |
| `vault-file-changed` | `file_watch.rs` (poll de mtime cada 2 s; los guardados propios se absorben con `note_saved`) | `lib/vaultFileChange.ts` → toast |
| `system-session-lock` | `session_lock.rs` (Linux: sondea `LockedHint` de logind vía D-Bus cada 2 s; macOS: notificaciones distribuidas `com.apple.screenIsLocked/Unlocked`; Windows: notificaciones WTS de sesión en una ventana oculta) | `lib/sessionLock.ts` → mismo `handleLock` del timeout |
| `passkey-enroll-done` | `passkey_server.rs` (fin de la ceremonia de registro: `{ ok, error?, vaultName?, entryCount? }`) | `App.tsx` → toast + refresh de la lista de passkeys |
| `passkey-unlock-done` | `passkey_server.rs` (fin de la ceremonia de desbloqueo, mismo payload) | `App.tsx` → resuelve la espera del flujo y abre la bóveda |
| `passkey-diagnose-done` | `passkey_server.rs` (fin de la ceremonia de diagnóstico: `{ ok, error?, create_prf?, assert_prf? }`) | `App.tsx` → toast con el veredicto |

### 3.4 Módulos de apoyo

- **`mapping.rs`** — frontera de datos KDBX ↔ UI (§5).
- **`backup.rs`** — `BackupSettings { enabled, directory, maxBackups, format }`,
  render de nombre con `{name}/{date}/{time}/{ext}`, `unique_path` anti-colisión y
  `rotate` que borra las más viejas con prefijo `<stem>.` excluyendo el original
  (límite 0 = ilimitado). Best-effort: un fallo de copia no bloquea el guardado.
- **`recent.rs`** — `recent.json` (máx. 8, dedup por path, más nuevo primero);
  archivo ausente/corrupto = lista vacía; errores de disco ignorados.
- **`keychain.rs`** — `keyring` v4: Secret Service (Linux), Keychain (macOS),
  Credential Manager (Windows). Test de integración round-trip contra el keychain
  real, que se saltea en entornos sin keychain (CI).
- **`wifi.rs`** — `connect(ssid, password, security)` → `WifiStatus::{Connected,
  AlreadyConfigured}`; implementación por plataforma con `nmcli` (Linux),
  `networksetup -setairportnetwork` (macOS) y `netsh` (Windows); detecta si la red ya
  está configurada antes de reconectar.
- **`custom_templates.rs`** — JSON de las plantillas del diseñador
  (`custom_templates.json`): `load` tolera basura, `upsert` reemplaza por id y solo
  acepta ids con prefijo `custom-`, `save` escribe pretty-print.
- **`tray.rs`** — icono de la bandeja del sistema (feature `tray-icon` de Tauri) con
  menú mostrar/ocultar, bloquear la bóveda (reutiliza el evento
  `system-session-lock`), abrir ajustes y documentación (evento `tray-command`) y
  salir; best-effort, con `set_visible`/`set_menu` para el ajuste `trayIcon` y el i18n;
  su estado en `AppState.tray`/`tray_active`.
- **`ssh_agent.rs`** (unix) — agente SSH local: listener unix en el dir de
  configuración, protocolo agent2 (version/identities/sign) y claves ed25519 PEM
  OpenSSH sin passphrase de la bóveda abierta (crate `ring` para firmar); se detiene
  al bloquear; su manejador vive en `AppState.ssh_agent`.
- **`auto_type.rs`** — Auto-Type (v1): `sequence()` arma usuario + Tab + contraseña,
  `inject()` despacha a SendInput unicode (Windows), CGEvent unicode (macOS) o XTest
  con `x11_keymap` ASCII US (Linux X11; Wayland → error claro). El hotkey global
  `CommandOrControl+Alt+A` llega vía `tauri-plugin-global-shortcut` y emite
  `auto-type-request`; el frontend responde con el diálogo `AutoTypeModal`.
- **`transfer.rs`** — importación/exportación (v1): funciones puras sobre
  `RpcEntry`/`EntryWrite` — `entries_to_json`/`entries_to_csv` (crate `csv`, cita
  comas/comillas/saltos) y `json_to_entries`/`csv_to_entries` (plantilla `login` por
  defecto, columna `Title` obligatoria en CSV, filas sin título se ignoran). Los
  comandos `vault_export`/`vault_import` solo mueven bytes y persisten.
- **`passkey_server.rs`** — desbloqueo/enrolado/diagnóstico con passkey (WebAuthn
  PRF): servidor HTTP loopback efímero (127.0.0.1, puerto aleatorio, token de un solo
  uso, chequeo de `Origin`, timeout de 180 s — 600 s en diagnóstico) que sirve la
  página de la ceremonia (`passkey_page.html`/`passkey_page.js`, o
  `passkey_diag_page.*` en el modo `Diagnose`, CSP estricta) y orquesta `webauthn-rs`
  0.6 (registro/authentication con `extensions.prf.eval`; el modo diagnóstico prueba
  create + get vía `/step` y reporta `create_prf`/`assert_prf`). La salida PRF viaja
  por `vaultix-core::passkey`: HKDF-SHA256 → AES-256-GCM sobre `VaultSecret`
  (contraseña + keyfile) con AAD ligado a UUID de bóveda + credencial; el blob vive
  en el sidecar `<vault>.vaultix`. Emite `passkey-enroll-done`/`passkey-unlock-done`/
  `passkey-diagnose-done`; `passkey_cancel` aborta el flujo en curso.
- **`azure.rs`** — integración opcional con Azure Key Vault vía Azure CLI: la sesión la
  gestiona `az login` (Vaultix no guarda credenciales de Azure); `status`/`login`/`logout`/
  `subscriptions`/`vaults_list`/`secrets_list`/`secret_get`/`secret_set` con parseo puro
  testeable (fixtures del JSON real de `az` 2.94) y fallback `az`→`az.cmd` en Windows;
  los valores de secretos se escriben con `--file` desde un temporal 0600 borrado al
  soltarlo y los errores nunca ecoean el stdout de `az` cuando puede contener un valor.
  Test e2e de solo lectura opt-in (`VAULTIX_AZURE_E2E=1`). Comandos `azure_*` (async +
  `spawn_blocking`) registrados en el `invoke_handler`.

## 4. Frontend (src)

- **`App.tsx`** — orquesta todo: estado de bóveda/entrada/selección, atajos
  (`onKeyDown`), `handleRealUnlock`, `handleLock`, `handleSaveEntry`,
  `handleDeleteEntry` (con confirmación), `handleEntryDoubleClick`, i18n/tema,
  `useIdleLock` + `useSystemSessionLock`, escucha de `vault-file-changed`,
  comprobación de actualizaciones (`UpdateBanner`).
- **`components/`** — `LockScreen` (recientes, keychain, creación), `CreateFileModal`,
  `Sidebar`, `EntryList`, `EntryHero`/`EntryDetail`/`FieldValue` (tarjeta, reveal,
  copiar, TOTP), `EntryEdit` (editor con datalists de sugerencias), `NewEntryModal`/
  `TemplateModal` (plantillas + diseñador), `SettingsModal` (7 pestañas),
  `AzurePanel` (integración opcional con Azure Key Vault vía az CLI),
  `SecurityMenu` (timeout de inactividad), `WifiPanel` (QR + conectar),
  `GeneratorSettings` (opciones del generador), `Toast`, `UpdateBanner`.
- **`lib/`** — `tauri.ts` (puente `invoke` tipado), `vaultMapping.ts` (RpcEntry ↔
  modelo UI), `settings.ts` (preferencias + `formatShortcut`/`shortcutMatches`),
  `idleLock.ts` (hook + `vaultix.idleLockMinutes`), `sessionLock.ts`,
  `vaultFileChange.ts`, `suggestions.ts` (valores no sensibles por clave),
  `passwordGenerator.ts` (`crypto.getRandomValues` sin sesgo de módulo), `wifiQr.ts`
  (payload `WIFI:`), `i18n.tsx`/`strings.en.ts`, `theme.tsx`, `updater.ts`,
  `format.ts`, `id.ts`.
- **`data/`** — `templates.ts` (17 plantillas built-in + 5 categorías), `mockVault.ts`
  y `files.ts` (fixtures **solo de tests**; la app real no tiene camino mock).

Claves de `localStorage`: `vaultix.settings`, `vaultix.lang`, `vaultix.theme`,
`vaultix.idleLockMinutes`. En el dir de configuración del sistema: `recent.json`,
`backups.json`.

## 5. Modelo de datos KDBX y mapeo

### 5.1 De la base a la UI (`mapping.rs`)

Cada `Entry` de KDBX se serializa a `RpcEntry { id, title, tags, favorite, template,
fields: RpcField[] }`:

- **Campos normales** → `RpcField { key, label?, value, sensitive }`. Los campos
  marcados `protect_in_database` en KDBX viajan como `sensitive: true` y la UI los
  enmascara.
- **Marcadores** `vaultix.template` y `vaultix.favorite` se guardan como **campos
  comunes** (no custom data del formato) para evitar la ambigüedad de base64 del
  parseo de custom data; `mapping.rs` los extrae y los excluye de `fields`. En
  KeePassXC/KeePassDX se ven como campos personalizados inofensivos.
- **Plantilla:** si no hay marcador `vaultix.template`, el frontend la infiere por
  campos característicos (`detectTemplateId`, case-insensitive) — SSID/BSSID → Wi-Fi,
  `KPEX_PASSKEY_*` → passkey, etc. Al escribir, el marcador se regenera.
- **Escritura** (`apply_write`): reconstruye campos, marcadores y etiquetas a partir
  de `EntryWrite`; los campos sensible se marcan protegidos en KDBX.

### 5.2 Convenciones de campos

- **Etiquetas slugificadas:** una etiqueta legible se guarda como clave estable
  (`Teléfono de respaldo` → `telefono-de-respaldo`) y se regenera con `humanizeKey`
  al leer. Usar la etiqueta legible como clave quedó como mejora futura de interop
  (ver `docs/INTEROP-MATRIZ.md`).
- **TOTP:** campo `totp` (secreto u `otpauth://`); en KDBX se escribe como
  `TOTP Seed` para que KeePassXC/KeePassDX generen el código.
- **Passkeys:** campos `KPEX_PASSKEY_*`, el formato que KeePassXC y KeePassDX 4.2+
  tratan como passkey nativa.
- **Límites de la fase:** los campos del crate `keepass` 0.18.9 son `Value<String>`;
  custom data binario y adjuntos quedan fuera (Fase 3+).

### 5.3 Criptografía del archivo

- **KDBX 4.1**, cifrado AES-256, integridad HMAC del formato.
- **KDF:** Argon2id v1.3 (`KdfConfig::Argon2id` en `vaultix-core`); los parámetros
  (iteraciones, memoria, paralelismo) viven en el header del archivo. Las bóvedas
  nuevas usan `KdfParams::default` (hasta 4 lanes; rust-argon2 reparte los 64 MiB
  entre lanes con crossbeam activo). Las existentes conservan las de su header hasta
  una re-derivación explícita.
- **Llave compuesta:** contraseña + keyfile opcional (raw o hex, `decode_hex_keyfile`
  valida y decodifica), detrás del trait `KeySource` para poder enchufar después
  challenge-response de KeePassXC (el `LocalChallenge` del crate es incompatible con
  KeePassXC: sin padding PKCS#7 a 64 bytes y hash distinto).

### 5.4 Wi-Fi

`wifi_connect` recibe ssid/contraseña/seguridad de la entrada y delega en la
herramienta nativa: `nmcli device wifi connect` (Linux, con detección de conexiones
existentes vía `nmcli -t connection show`), `networksetup -setairportnetwork`
(macOS, interfaz detectada con `-listallhardwareports`) o `netsh` (Windows). El QR
`WIFI:` del frontend (`wifiQr.ts`) cubre el aprovisionamiento de teléfonos.

## 6. Decisiones de seguridad

1. **Nada de secretos en claro fuera del archivo.** La contraseña maestra solo puede
   persistir en el keychain del sistema y sólo con consentimiento explícito
   (checkbox). Recientes y backups guardan *rutas y copias cifradas*, nunca secretos.
2. **Guardado atómico siempre.** `Vault::save_as` serializa a `<path>.tmp` y hace
   `rename`; un fallo a mitad deja el archivo anterior intacto (y borra el tmp).
3. **Persistencia por operación.** Cada comando mutante (create/update/delete/save)
   guarda antes de responder: no existe estado "sin guardar" que un autoguardado
   deba rescatar.
4. **Backups best-effort con rotación.** Una copia antes de cada guardado; el fallo
   de copia no bloquea el guardado; la rotación nunca toca el original.
5. **Re-derivación de KDF con red de seguridad.** Copia timestamped
   (`.kdbx.bak-<stamp>`) antes de re-cifrar; `transform_key` restaura los parámetros
   originales si el guardado falla; el watcher se pausa para no emitir falsos avisos.
6. **Bloqueo = descarte de llave.** `vault_close` suelta la sesión; la llave derivada
   vive solo en memoria durante la sesión. Bloqueo por inactividad (frontend), por
   sesión del sistema (Linux, D-Bus) y manual por atajo.
7. **Campos sensibles protegidos en el formato.** Los campos `sensitive` se marcan
   `protect_in_database` en KDBX: KeePassXC no los indexa en búsqueda; Vaultix los
   enmascara y los excluye de sugerencias.
8. **Aleatoriedad criptográfica.** El generador de contraseñas usa
   `crypto.getRandomValues` con rechazo de sesgo de módulo.
9. **Sin telemetría ni red propia.** La única salida de red es la del SO para Wi-Fi
   y el update banner de Tauri (formatos con soporte de updater: AppImage/MSI/NSIS/
   app/dmg; `deb`/`rpm`/`pacman` excluidos a propósito).
10. **Cadena de verificación continua.** CI ejecuta fmt/clippy/test de Rust, tests,
    typecheck y build del frontend, y un job de seguridad con OSV-Scanner (OSV.dev
    cubre npm y cargo; los advisories marcados como informativos no fallan el gate),
    cargo-audit (RustSec, fuente oficial de Rust) y semgrep. El hook pre-push exige el
    quality gate de SonarQube y al commitear pasa un escaneo de secretos. Dependabot
    abre PRs semanales de actualización para npm, cargo y github-actions.

## 7. Flujos

### 7.1 Desbloqueo con keychain

```mermaid
flowchart TD
    A["Pantalla de bloqueo"] --> B{"Origen del archivo"}
    B -->|"Reciente"| C["recent.json → ruta"]
    B -->|"Examinar…"| D["Diálogo nativo de archivos"]
    B -->|"Con contraseña recordada"| E["keychain_read (servicio vaultix) → precarga"]
    C --> F["Contraseña maestra + keyfile opcional (raw/hex)"]
    D --> F
    E --> F
    F --> G["vault_open: MasterKey → Argon2id del header (spawn_blocking)"]
    G -->|"Falla"| H["Error: contraseña o keyfile incorrectos"]
    G -->|"Éxito"| I{"Checkbox 'Recordar contraseña'?"}
    I -->|"Marcada"| J["keychain_store: ruta → contraseña"]
    I -->|"Desmarcada y había recordada"| K["keychain_delete"]
    I -->|"Desmarcada"| L["Sesión abierta (AppState.session)"]
    J --> L
    K --> L
    L --> M["entries_list → UI · record_recent · file_watch.set_path"]
```

### 7.2 Guardado con backup y rotación

```mermaid
flowchart TD
    A["Operación mutante: vault_save / entry_create / entry_update / entry_delete"] --> B["backup_before_save (best-effort)"]
    B --> C{"¿Backups habilitados?"}
    C -->|"Sí"| D["create_backup: copia al directorio con nombre renderizado + rotate (nunca borra el original)"]
    C -->|"No"| E["Vault::save: serializa KDBX 4.1 en memoria"]
    D --> E
    E --> F["Escribe <path>.tmp"]
    F --> G{"¿rename exitoso?"}
    G -->|"No"| H["Borra .tmp + CoreError::Io (archivo anterior intacto)"]
    G -->|"Sí"| I["Reemplazo atómico + watcher.note_saved()"]
    I --> J["dirty = false → respuesta a la UI"]
```

### 7.3 Re-derivación de KDF

```mermaid
flowchart TD
    A["Ajustes → General → Re-derivar llave…"] --> B["vault_transform_kdf(iterations, memory_mib, parallelism)"]
    B --> C{"¿Valores válidos? (1–1e6 / 1–4096 / 1–64)"}
    C -->|"No"| Z["Error de validación"]
    C -->|"Sí"| D["Saca la vault de la sesión + watcher.clear()"]
    D --> E["spawn_blocking: copia .kdbx.bak-<stamp> junto al archivo"]
    E --> F["Vault::transform_key: nuevo KdfConfig en el header + re-cifra con la misma materia prima"]
    F --> G{"¿Guardado exitoso?"}
    G -->|"No"| R["Restaura los parámetros originales + error"]
    G -->|"Sí"| H["Sesión restaurada + watcher.set_path()"]
    H --> I["KdfInfo actualizado a Ajustes"]
```

### 7.4 Aviso de cambios externos

```mermaid
sequenceDiagram
    participant FW as file_watch (hilo, cada 2 s)
    participant T as Eventos Tauri
    participant UI as App.tsx (useVaultFileChange)
    Note over FW: watcher.set_path al abrir la bóveda
    loop cada 2 s
        FW->>FW: poll(): compara mtime con last_mtime
    end
    alt guardado propio
        FW->>FW: note_saved() absorbe el cambio (sin evento)
    else cambio externo
        FW->>T: emit vault-file-changed (path)
        T->>UI: listener
        alt sin cambios sin guardar y sin edición en curso
            UI->>UI: vault_reload (reutiliza la llave derivada)
            UI->>UI: entriesList + toast "se recargó tras un cambio externo"
        else dirty o editando
            UI->>UI: toast de aviso, no recarga
        end
    end
```

### 7.5 Bloqueo (inactividad y sesión del sistema)

```mermaid
flowchart TD
    L["handleLock: vault_close (sesión y llave derivada fuera de memoria)"] --> M["Pantalla de bloqueo"]
    A["Inactividad > timeout (menú Seguridad; default 15 min, 0 = desactivado)"] --> L
    B["Atajo mod+shift+l (configurable en Ajustes → Atajos)"] --> L
    C["Linux: session_lock sondea LockedHint de logind vía D-Bus cada 2 s"] --> D["emit system-session-lock"]
    D --> E["useSystemSessionLock → handleLock"]
    E --> L
```

## 8. Interoperabilidad

Resumen operativo; el procedimiento completo y los comportamientos conocidos están en
[INTEROP-MATRIZ.md](INTEROP-MATRIZ.md):

- Archivos KDBX 4.1 estándar: AES-256 + Argon2id (o AES-KDF en bóvedas ajenas),
  legibles por KeePassXC ≥ 2.7 y KeePassDX ≥ 4.2.
- Lo específico de Vaultix (`vaultix.template`, `vaultix.favorite`) viaja como campos
  comunes: visibles en otros clientes, ignorados al releer, sin romper la apertura.
- Verificación manual con KeePassXC/KeePassDX: pendiente en la máquina del usuario
  (`keepassxc-cli` no disponible en el entorno de desarrollo); decisión de 2026-12-26
  de no bloquear el cierre de fase por ello.

## 9. Rendimiento y pruebas

**Rendimiento** (medido con `large_vault.rs` y `real_vault_probe.rs`, release):

- Argon2id de producción (64 MiB): ~0.6–1 s por open/save según parámetros del
  header; el crate `keepass` re-deriva en cada open/save (no cachea la llave).
- 10 000 entradas: creación+llenado 18 ms, guardado 243 ms (archivo 1.0 MiB
  comprimido), apertura 228 ms; RSS ~95–125 MiB (buffer fijo de Argon2).
- `vault_open`/`vault_create`/`vault_transform_kdf` corren en `spawn_blocking`: el
  KDF no starva el runtime async.
- El perfil dev fija `opt-level = 3` por paquete para vaultix-core/src-tauri (en
  debug puro el KDF tardaba ~10 s).

**Pruebas:**

```bash
cargo test --workspace   # core (roundtrip, error_matrix, large_vault, probe real)
                         # + src-tauri (mapping, backup, commands, wifi, keychain)
npm test                 # UI (Vitest + jsdom, renderWithProviders)
npm run typecheck
```

Los tests de keychain se saltean automáticamente sin keychain del sistema (CI);
`real_vault_probe.rs` usa una bóveda real de prueba con parámetros de producción.

## 10. Deuda conocida y fases posteriores

- ~~`LocalChallenge` del crate `keepass` incompatible con KeePassXC → adaptador propio o parche
  en Fase 2 (el trait `KeySource` ya está listo).~~ **Resuelto por investigación (2026-12-29):
  KeePassXC 2.8 solo ejecuta challenge-response en KDBX3 (`Kdbx3Reader.cpp:56` y
  `Kdbx3Writer.cpp:49` llaman a `Database::challengeMasterSeed`; `Kdbx4Reader.cpp` y
  `Kdbx4Writer.cpp` no lo hacen), y Vaultix escribe KDBX 4.1 exclusivo, así que no existe
  contraparte en KeePassXC con la que un adaptador pudiera ser compatible. La YubiKey se atiende
  en M3 (segundo factor WebAuthn/PRF, ver `docs/PLAN-FASE-2.md`); el trait `KeySource` queda
  listo por si se reintenta.**
- Custom data binario / adjuntos: el crate solo expone `Value<String>` → Fase 3+.
- ~~Recarga automática tras cambios externos: hoy solo hay aviso.~~ **Hecho (M4,
  2026-12-29): `vault_reload` relee con la llave ya derivada (`Vault::reopen`, sin
  KDF); pospone con aviso si hay cambios sin guardar o una edición en curso.**
- Bloqueo por sesión del sistema: Linux, macOS y Windows (FFI crudo de CoreFoundation
  y user32/wtsapi32; el crate `zbus` queda gateado a Linux).
- YubiKey/llaves de hardware: la pestaña de bloqueo reutiliza la ceremonia WebAuthn/PRF
  de las passkeys del teléfono (webauthn-rs sin restricción de `authenticator_attachment`;
  la página evalúa PRF en `create()` y `get()`). Validada end-to-end con Google Password
  Manager; la verificación con YubiKey 5 física queda pendiente (M3).