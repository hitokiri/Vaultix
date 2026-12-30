# Plan — Fase 1: Core Rust + Tauri + KDBX reales

Estado: **completada** — M1–M5 cerrados. Decisión explícita (2026-12-29): la Fase 1 se cierra con la verificación de interop contra KeePassXC 2.8.0 (12/13 escenarios, `docs/INTEROP-MATRIZ.md`); KeePassDX queda como verificación opcional en el dispositivo del usuario y no bloquea la Fase 2.

## 1. Punto de partida

- Prototipo React 19 + TypeScript + Vite funcionando con bóveda y archivos KDBX mock (`apps/desktop/src/data/`).
- `npm test` (12 tests UI), `npm run typecheck` y `npm run build` en verde.
- Spikes completos: `kdbx-roundtrip` (crate `keepass` 0.18.9, round-trip KDBX 4.1 verificado) y `yubikey-mock` (algoritmo KeePassXC documentado).
- Spikes en diseño: `webauthn-prf`, `browser-extension`, `sync-conflict` (no bloquean esta fase).

## 2. Objetivo de la Fase 1

Reemplazar los mocks de bóveda y archivos por un core Rust real: abrir, crear y guardar archivos KDBX 4.1 legibles por KeePassXC/KeePassDX, integrados en la app desktop vía Tauri 2.

**No objetivos (quedan para fases posteriores):** YubiKey/passkey nativos (Fase 2), keychain del sistema, sync, extensión de navegador, importación/exportación de otros formatos (Fase 3+).

## 3. Arquitectura propuesta

### 3.1 Workspace Rust

```text
Cargo.toml (workspace)
crates/
  vaultix-core/        Librería: KDBX, clave compuesta, modelo de datos
apps/
  desktop/
    src-tauri/         Binario Tauri 2: comandos IPC + estado de la bóveda
```

Responsabilidades de `vaultix-core` (sin dependencia de Tauri, testeable sola):

- `vault::open(path, credentials) -> Vault` / `vault::save(&mut Vault, path)` / `vault::create(path, master_key, kdf_params)`.
- Clave compuesta: contraseña + keyfile opcional. La ruta de clave se diseña detrás de un trait (`KeySource`) para que el adaptador de challenge-response de KeePassXC (Fase 2) se enchufe sin tocar el resto.
- KDF: Argon2id por defecto al escribir (KDBX 4.1); al leer soportar los parámetros que traiga el archivo (Argon2id/Argon2d/AES-KDF) para compatibilidad.
- Mapeo modelo dinámico ↔ KDBX: plantillas de Vaultix como custom fields (protegidos los sensibles), `KPEX_PASSKEY_*` para passkeys, tags y custom data (string y binario) preservados en round-trip.

### 3.2 Puente Tauri

- Estado gestionado (`Mutex<Vault>` en Tauri state): la bóveda abierta vive en el proceso Rust; el frontend no recibe la bóveda completa en cada llamada.
- Comandos IPC iniciales:
  - `vault_open(path, password, keyfile?)`, `vault_create(path, password, keyfile?, kdf?)`, `vault_save(path)`, `vault_close()`
  - `entries_list(filter?)`, `entries_get(id)`, `entry_upsert(entry)`, `entry_delete(id)`
  - Recientes: `recent_list()`, `recent_add(path)` — JSON simple en el dir de datos de la app.
- Diálogos de archivo abiertos/guardar vía plugins oficiales de Tauri.
- Errores tipados (contraseña incorrecta, archivo corrupto, KDF no soportado) serializados como eventos/códigos estables para la UI.

### 3.3 Frontend

- Nuevo cliente `apps/desktop/src/lib/tauri.ts` con detección de entorno: con Tauri usa IPC; sin Tauri (tests de Vitest/jsdom) cae a un adaptador mock existente.
- `src/data/files.ts` y `mockVault.ts` quedan solo como backend de tests; la app real lee/escribe disco.
- **Decisión:** no existe modo web puro como modo soportado; la app corre solo sobre Tauri + Rust. Los mocks existen únicamente para los tests.

## 4. Decisiones técnicas ya tomadas (de los spikes)

1. **KDBX 4.1 obligatorio**, crate `keepass` 0.18.9 con feature `save_kdbx4`.
2. **No usar `LocalChallenge` del crate**: es incompatible con KeePassXC (sin padding PKCS#7 a 64 bytes y hash distinto). La Fase 2 llevará un adaptador propio o parche del crate; por eso `KeySource` es un trait desde el día uno.
3. Semántica KeePassXC documentada y portada en el spike `yubikey-mock` (SHA-256(elementos estáticos || SHA-256(respuesta)); en KDBX4+ el challenge entra antes del KDF).
4. Round-trip verificado para: campos protegidos, custom fields, tags, custom data de entrada y meta, metadatos de base de datos.

## 5. Milestones

### M1 — Core Rust con round-trip real ✅ (completado)
Portar `spikes/kdbx-roundtrip` a `crates/vaultix-core` con fixtures:
- Abrir un `.kdbx` real, editar, guardar, reabrir.
- Tests: round-trip de campos protegidos/custom/tags/custom data; error en contraseña incorrecta; creación de vault nuevo.
- Criterio: `cargo test` verde en CI. Fixtures generados en runtime (temp dir); la verificación con un `.kdbx` creado por KeePassXC real se ejecutó en la matriz de interop de M5 (2026-12-29, KeePassXC 2.8.0 vía flatpak + `keepassxc-cli`); el recurso real quedó como fixture de regresión en `crates/vaultix-core/tests/resources/interop_kdbx40.kdbx`.

### M2 — Scaffold Tauri 2 + apertura/guardado desde la UI ✅ (completado)
- `apps/desktop/src-tauri` con comandos `vault_open/create/save/close` (+ `entries_list` de solo lectura, `recent_list` y `wifi_connect`).
- Login de la app apunta a archivos reales del disco (diálogos de Tauri), reemplazando `files.ts` mock en runtime.
- Archivos recientes: el login muestra el último vault abierto y una lista de recientes (`recent_list`, JSON en el dir de datos de la app).
- Criterio: crear un vault desde Vaultix, abrirlo en KeePassXC con la misma contraseña, y viceversa.

Notas de cierre:
- El modo real se detecta con `isTauri()`; en Vitest/jsdom la app sigue usando mocks (22 tests verdes).
- Extensión entregada: plantilla Wi-Fi con panel "Compartir y conectar" — QR estándar `WIFI:T:...;S:...;P:...;H:...;;` (escaneable desde el teléfono), descarga del QR en SVG, e inferencia de plantilla por campo `ssid`.
- Comando `wifi_connect` para conectar el equipo anfitrión sin duplicar conexiones: Linux (`nmcli`, chequea perfiles `802-11-wireless` existentes), macOS (`networksetup -setairportnetwork`, chequea redes preferidas), Windows (`netsh wlan add profile` con perfil XML + `netsh wlan connect`; WPA3-SAE no soportado por netsh → error claro). Parsers y constructor XML con tests unitarios; la ruta Windows no se pudo ejecutar en el entorno de desarrollo (solo Linux).
- La edición sobre archivos reales (favoritos, guardar/crear/borrar entradas) queda gateada con aviso hasta M4; M2 es apertura/creación/listado de solo lectura.
- La prueba de interop con KeePassXC se diferió a M5 y se ejecutó el 2026-12-29 (KeePassXC 2.8.0 vía flatpak; `keepassxc-cli` disponible en el entorno de desarrollo).
- Ajuste de dependencias: `vitest` alineado a `^5.1.2` y `@vitejs/plugin-react` a `^6.4.0` (peer de `vite@8`); instalación limpia con hoisting correcto para `@testing-library/jest-dom`.

### M3 — Keyfile y robustez de clave ✅ (completado)
- Soporte de keyfile (archivo y hexadecimal) en `KeySource`.
- Manejo de errores: contraseña incorrecta, keyfile ausente, archivo corrupto, KDF no reconocido.
- Criterio: matriz de errores probada; mensajes claros en la UI.
- Hecho: `MasterKey::from_hex_keyfile` + `decode_hex_keyfile` (valida UTF-8, largo par, dígitos hex); `KeyfileNotFound` cuando el archivo no existe; nuevas variantes `InvalidKeyfile` y `CorruptedFile { path, source }` en `CoreError`; `from_open_error` ahora recibe el `path` y clasifica el error real de apertura. Comandos `vault_open`/`vault_create` aceptan `keyfile_format` (`"raw"` | `"hex"`); selector Binario/Hexadecimal en la UI de desbloqueo. Tests: `crates/vaultix-core/tests/error_matrix.rs` (6 casos: hex válido/inválido, keyfile ausente, round-trip con hex, archivo basura/truncado → `CorruptedFile`).

### M4 — CRUD de entradas sobre el modelo dinámico ✅ (completado)
- `entries_*` / `entry_*`: alta, baja, edición y borrado con mapeo completo a plantillas, campos protegidos, `KPEX_PASSKEY_*` y tags.
- Criterio: editar una entrada en Vaultix y verla correcta en KeePassXC/KeePassDX 4.2+; passkeys visibles en ambos. Verificado con KeePassXC 2.8.0 en la matriz de interop (2026-12-29); KeePassDX pendiente. El crate no permite custom data binario en Fase 1, ver lecciones.

### M5 — Migración final, empaquetado y verificación de interop ✅ (completada)
- [x] Eliminar el camino mock de la app real (queda solo para tests). Decisión tomada sobre las etiquetas de campos personalizados: se mantienen slugificadas como clave (`telefono-de-respaldo`) porque son identificadores estables — la etiqueta legible se regenera al leer con `humanizeKey`, y usar la etiqueta legible como clave sujetaría los identificadores a renombres y alteraría mayúsculas (p. ej. preposiciones) en cada round-trip. Usar la etiqueta legible como clave queda como mejora futura de interop en `docs/INTEROP-MATRIZ.md`.
- [x] Empaquetado con Tauri bundler: configuración de bundle completada (categoría, descripciones, copyright) y `bundle.targets` restringido a formatos con soporte de auto-update. Artefacto Linux verificado: `Vaultix_0.1.0_amd64.AppImage` (81 MiB) con `npx tauri build` desde `apps/desktop` (el `target/` vive en la raíz del workspace). Desarrollo se sigue haciendo con `tauri dev`.
- [x] Decisión de formato para auto-update: `bundle.targets: ["appimage", "msi", "nsis", "app", "dmg"]` en `tauri.conf.json` — solo formatos compatibles con el updater (el bundler filtra por plataforma los targets no aplicables, ver `Settings::package_types()` en tauri-bundler: la lista explícita se filtra por los tipos nativos del OS). `deb`/`rpm`/`pacman` excluidos: las instalaciones gestionadas por dpkg/rpm/pacman quedan fuera del updater y crearían dos caminos de instalación que pelean. En Linux el updater reutiliza el AppImage (`createUpdaterArtifacts` + firma); en macOS el `tar.gz` del bundle; en Windows MSI/NSIS.
- [x] AppImage verificado en Ubuntu 24.04.5 LTS: el build por defecto genera un único bundle (AppImage, 80.96 MiB); smoke test de 12s sin errores (monta vía FUSE y arranca). Compatibilidad: glibc 2.39 como baseline (24.04 → funciona en 24.04 en adelante) y dependencias de host `libwebkit2gtk-4.1-0` + `libfuse2t64` (o `--appimage-extract-and-run` si falta fuse).
- [x] Matriz de verificación manual documentada: `docs/INTEROP-MATRIZ.md` ( Vaultix ↔ KeePassXC ↔ KeePassDX).
- [x] Actualizar README (estado "Fase 1") y este documento con lo aprendido.
- [x] Matriz de interop manual: **ejecutada contra KeePassXC 2.8.0 el 2026-12-29** — 12/13 escenarios ✅; escenario 5 (TOTP) con hallazgo: KeePassXC 2.8 no activa TOTP desde un `TOTP Seed` aislado (requiere `TOTP Settings`, `otp` o `TimeOtp-*`; la semilla se conserva). Bug descubierto y corregido durante la ejecución: Vaultix no podía guardar bóvedas KDBX 4.0 re-escritas por KeePassXC (ver notas de cierre). KeePassDX queda pendiente en el dispositivo del usuario. Detalle en `docs/INTEROP-MATRIZ.md` (sección Cierre). Historia: documentada el 2026-12-26, omitida por decisión y reactivada el 2026-12-29.
- [x] Medición de bóvedas grandes en memoria (opcional, optimizar solo si hace falta): sin necesidad de optimizar para Fase 1. Test `crates/vaultix-core/tests/large_vault.rs` (release, 10 000 entradas realistas, KDF de producción Argon2id 64 MiB): creación+llenado 18 ms, guardado 243 ms (archivo 1.0 MiB comprimido), apertura 228 ms, listado completo 10 µs, edición+guardado 236 ms, reapertura+verificación 220 ms; RSS tras abrir 95 MiB actual / 125 MiB pico (incluye el buffer fijo de Argon2).

Notas de cierre (trabajo de código de M5):
- Camino mock eliminado de la app real: `App.tsx`, `LockScreen`, `CreateFileModal` y `lib/tauri.ts` son Tauri-only; `files.ts` y `mockVault.ts` quedan únicamente como fixtures de tests.
- Fix de pérdida de datos en `mapRpcEntry`: los campos desconocidos del RPC se empujaban solo a `extraFields`, así `EntryDetail`/`EntryEdit` los renderizaban vacíos y el guardado los borraba del KDBX. Ahora su valor también se conserva en `fields` (con test de regresión en `vaultMapping.test.ts`).
- `App.test.tsx` reescrito (13 tests): mockea `./lib/tauri` con fixtures RPC (`RecentFileRaw`, `RpcEntry`) y `entryUpdate` con eco de writes; cubre desbloqueo y creación reales de vault, campos personalizados humanizados, alta/edición/borrado de entradas, búsqueda, copiados con toast, plantillas y biblioteca de archivos.
- Verificación: `npm test` 27/27, `npm run typecheck` y `npm run build` en verde.
- Medición de bóvedas grandes: sin necesidad de optimizar (ver checkbox de M5; `large_vault.rs` corre con `cargo test --release -p vaultix-core --test large_vault -- --ignored --nocapture`).
- Matriz de interop: ejecutada contra KeePassXC 2.8.0 (flatpak + `keepassxc-cli`) el 2026-12-29 con el generador de fixtures `crates/vaultix-core/tests/interop_fixture.rs` (modos create/dump/mutate). Bug descubierto y corregido: `Vault::save_as` no podía guardar bóvedas KDBX 4.0 (el crate `keepass` 0.18.9 solo escribe 4.1 y KeePassXC re-graba como 4.0); ahora ejecuta `Database::upgrade()` antes de escribir, con regresión sobre un `.kdbx` real re-guardado por KeePassXC (`tests/resources/interop_kdbx40.kdbx`, excepción en `.gitignore` para `*.kdbx`). Pendiente: KeePassDX en el dispositivo del usuario.

## 6. Riesgos y mitigaciones

| Riesgo | Mitigación |
| --- | --- |
| Límites del crate `keepass` (challenge-response, variantes de header KDF) | Adaptador propio detrás de `KeySource`; parche del crate solo si es inevitable; tests de interop desde M1. |
| Serialización IPC de campos binarios (custom data) | Codificación definida en el contrato IPC (base64 o payload crudo de Tauri); test de round-trip binario en M4. |
| Bóvedas grandes en memoria | Fase 1: carga completa (caso típico de usuarios personales); medición en M5 y optimización posterior si hace falta. |
| Dependencias de Tauri en Linux (webkit2gtk) | Documentar prerequisitos por plataforma; los tests de UI corren en jsdom sin Tauri (mocks como fixtures). |

## 7. Verificación y CI

- `cargo test` (workspace) + `npm test` + `npm run typecheck` + `npm run build`.
- Prueba manual de interop al cierre de cada milestone M2–M5 (KeePassXC como referencia).

## 8. Decisiones de planeación (resueltas)

1. **Solo Rust/Tauri:** no hay modo web puro como modo soportado; la app requiere Tauri + Rust. Los mocks quedan únicamente como fixtures de tests (Vitest/jsdom).
2. **Archivos recientes sí:** el login muestra el último vault abierto y una lista de recientes (JSON simple en el dir de datos de la app).
3. **Empaquetado al cierre de Fase 1:** desarrollo con `tauri dev`; release con Tauri bundler → AppImage (Linux), MSI/EXE (Windows), DMG (macOS).
4. **Versión móvil en planeación:** la app para Android/iOS no forma parte de la Fase 1; se evaluará en una fase posterior (posible base: Tauri 2 móvil o app nativa que consuma el mismo core Rust). Mientras tanto, el QR `WIFI:` de la plantilla Wi-Fi ya cubre el aprovisionamiento de teléfonos.

## 9. Lecciones aprendidas (M1–M5)

- **Custom data del crate `keepass` 0.18.9 es ambiguo:** el `Deserialize` de `CustomDataValue` intenta decodificar todo valor como base64; cadenas cortas válidas (`"true"`, `"wifi"`) se releen como binario y se pierden. Por eso los marcadores `vaultix.*` se guardan como campos comunes y se filtran de la salida RPC. En KeePassXC se ven como campos personalizados extra (inofensivos).
- **Custom data binario / adjuntos fuera de alcance:** los `fields` del crate son `Value<String>`; el soporte binario real requiere attachments (función aparte de Fase 1).
- **Etiquetas de campos personalizados:** Vaultix slugifica la etiqueta como clave y regenera la etiqueta al leer (`humanizeKey`); en KeePassXC se ve la clave. Limitación conocida documentada en M5 y en `docs/INTEROP-MATRIZ.md`.
- **Borrow checker con `GroupMut`/`EntryMut`:** los mutadores intermedios del crate obligan a binding explícitos (`let mut root = db.root_mut();`) para evitar errores E0716 al reutilizar la base después.
- **Los comandos Tauri deben auto-guardar:** cada mutación (`entry_create/update/delete`, cierre) persiste con `vault.save()`; el frontend reemplaza su estado con la respuesta RPC (fuente autoritativa de id/updatedAt).
- **Los tests UI en jsdom mockean `./lib/tauri`:** tras eliminar el camino mock de la app real (M5), `App.test.tsx` mockea el módulo con fixtures RPC; las etiquetas de campos personalizados se regeneran desde la clave, así que las aserciones usan claves legibles o etiquetas humanizadas. Las aserciones sobre flujos asíncronos (p. ej. creación de vault vía `pickSaveLocation` → `vaultCreate`) deben esperar el estado final de la UI (`findByRole`) antes de verificar las llamadas.
## 10. Backlog de fases posteriores — Ajustes avanzados (paridad KeePassXC)

El panel `Application Settings` de KeePassXC (pestañas General / Security / Integration / Shortcuts / Database / Entry Management / User Interface) no forma parte de la Fase 1. Se propone en tres oleadas, alineadas con las fases ya declaradas en la sección 2, más una oleada transversal de documentación formal agregada por decisión del usuario (2026-12-26):

### Oleada 1 — Junto a la Fase 2 (seguridad y sesión)
- [x] Bloqueo automático por inactividad (timeout configurable) y al bloquear la sesión del sistema. **Completado (2026-12-28): el bloqueo por inactividad quedó implementado (hook `useIdleLock` + popover "Seguridad" en la topbar, timeout configurable con default 15 min, persistido en localStorage); el bloqueo al bloquear la sesión del sistema quedó implementado en las tres plataformas: Linux sondea `LockedHint` de logind vía D-Bus cada 2 s, macOS observa las notificaciones distribuidas `com.apple.screenIsLocked/Unlocked` (FFI de CoreFoundation) y Windows recibe las notificaciones WTS de sesión en una ventana oculta (FFI de user32/wtsapi32); todas emiten el evento Tauri `system-session-lock`, que el hook `useSystemSessionLock` convierte en el mismo `handleLock` del timeout. El FFI de macOS/Windows se validó con `cargo check` cross-target en un crate sin dependencias (los build scripts de `ring`/`objc2` impiden cross-compilar el grafo completo desde Linux); el crate `zbus` quedó gateado a `cfg(target_os = "linux")`.**
- [x] Ver/ajustar parámetros del KDF por bóveda (hoy quedan fijos en el header al crearla; re-cifrar con otros parámetros como acción explícita). **Diferido por decisión del usuario (2026-12-26): se hará cuando se llegue a la parte de Ajustes/seguridad de la app; recordárselo en ese momento.** **Implementado (2026-12-26):** los parámetros del KDF de la bóveda abierta se ven en Ajustes → General (comando `vault_kdf_info`, leído de `db.config.kdf_config`) y se cambian con el formulario "Re-derivar llave…" (iteraciones, MiB de memoria, paralelismo) mediante `vault_transform_kdf`: `Vault::transform_key` en vaultix-core actualiza el header y re-cifra con la misma materia prima de llave (sin re-pedir contraseña), con copia de seguridad timestamped (`.kdbx.bak-<fecha>`) antes de escribir y reversión de parámetros si el guardado falla; el watcher se pausa durante la operación para no emitir un falso aviso de cambios externos. Sigue siendo compatible con KeePassXC y los clientes móviles KDBX porque los parámetros viajan en el header. Contexto medido con `ksk.kdbx` (probe `crates/vaultix-core/tests/real_vault_probe.rs`): header con 116 iteraciones Argon2 (64 MiB, 4 lanes) ⇒ ~940 ms por open y por save en release (~10 s en debug, corregido con `opt-level = 3` por paquete en el perfil dev); el crate `keepass` re-deriva la llave en cada open/save y no expone caché de la llave transformada.
- [x] Keychain del sistema para guardar la llave maestra o el recordatorio de la bóveda. **Implementado (2026-12-27): checkbox "Recordar contraseña en el keychain del sistema" en la pantalla de bloqueo, respaldado por los comandos Tauri `keychain_available/store/read/delete` sobre el crate `keyring` v4 (Secret Service en Linux, Keychain en macOS, Credential Manager en Windows). Al elegir una base con contraseña recordada se precarga en el campo; al desbloquear se guarda o se borra según el check. El mismo recordatorio con checkbox está disponible en el modal de creación de archivo nuevo. Verificación en runtime completada con un test de integración en `keychain.rs` que invoca los cuatro comandos reales contra el Secret Service del sistema (round-trip store/read/delete) y se saltea solo en entornos sin keychain, como CI.**
- [x] Integración con SSH agent (equivalente a KeeAgent) para exponer claves al ssh-agent del sistema. **v1 implementada (2026-12-28): módulo `ssh_agent.rs` (gateado a unix) con el protocolo agent2 (version request, identities, sign) sobre socket unix (`vaultix-agent.sock` en el dir de configuración); comandos `ssh_agent_start/stop/status`; claves ed25519 en PEM OpenSSH sin passphrase leídas de la bóveda abierta (plantilla `ssh-key`, campo `privateKey`); se detiene solo al bloquear (`handleLock`). v1 limitada a ed25519 sin cifrar y a Linux/macOS; RSA/ECDSA y claves con passphrase quedan para después. Tests de protocolo con cliente falso sobre el socket real (identidades, firma verificable con ring, fallos y limpieza del socket).**

### Oleada 2 — Fase 3 (persistencia y base de datos)
- [x] Autoguardado configurable: al cada cambio / al bloquear la bóveda / al cerrar. **Satisfecho por diseño (sin código): `entry_create`, `entry_update`, `entry_delete` y `vault_save` persisten la bóveda de forma atómica en cada operación, así que no quedan cambios pendientes que un autoguardado deba volcar; los borradores del editor se confirman o descartan explícitamente con Guardar/Cancelar.**
- [x] Copias de seguridad rotativas de la bóveda con directorio y formato de nombre configurables. **Implementado (2026-12-26): el módulo `backup.rs` persiste los ajustes en `backups.json` del directorio de configuración de la app (comandos `backup_settings_get`/`backup_settings_set` con validación) y `vault_save`, `entry_create`, `entry_update` y `entry_delete` crean una copia best-effort antes de cada guardado —un fallo de copia no bloquea el guardado. El formato admite los placeholders `{name}`, `{date}`, `{time}` y `{ext}`; el directorio por defecto es el de la bóveda (configurable con picker); la rotación borra las más viejas con prefijo `<stem>.` excluyendo el archivo original y con límite 0 = ilimitado. En Ajustes → General hay una sección "Copias de seguridad" con activar/desactivar, directorio, cantidad a conservar y formato. `vault_transform_kdf` mantiene su copia de seguridad timestamped propia junto al vault.**
- [x] Recarga automática (o aviso) cuando el archivo `.kdbx` cambia externamente. **Implementado como aviso: el monitor `file_watch.rs` sondea el mtime del archivo abierto cada 2 s (los guardados propios se absorben con `note_saved`) y emite el evento Tauri `vault-file-changed`, que la app muestra como toast. La recarga automática quedó diferida: exigiría re-abrir el archivo con la llave derivada y tocar el ciclo de desbloqueo.**
- [x] Opción de mover el archivo a la papelera al reubicarlo o eliminarlo. **Implementado (2026-12-28): el comando Tauri `file_trash` mueve el `.kdbx` a la papelera del sistema operativo con el crate `trash` (XDG en Linux, papelera de Finder en macOS, papelera de reciclaje en Windows) y rechaza archivos inexistentes, extensiones distintas de `.kdbx` y la bóveda actualmente abierta; la biblioteca de archivos de la pantalla de bloqueo tiene un botón de papelera por fila con confirmación y refresca la lista después. No hay «reubicar» en Vaultix, así que el caso cubierto es el de eliminar.**

### Oleada 3 — Fase 3+ (interfaz y conveniencia)
- [x] Pantalla de Ajustes con pestañas General / Shortcuts / Entry Management / User Interface. **Implementado (2026-12-26): modal `SettingsModal` abierto con un ícono de engranaje en la topbar. General: selectores de idioma y tema (reusan `useI18n`/`useTheme`) más los parámetros del KDF de la bóveda abierta en solo lectura (comando `vault_kdf_info`). Atajos y Gestión de entradas/Interfaz cubren los ítems correspondientes de esta lista. Las preferencias se persisten en localStorage (`vaultix.settings`, con normalización tolerante a basura en `lib/settings.ts`). Las pestañas Integration / Server-Service de KeePassXC siguen fuera de alcance.**
- [x] Auto-Type: asignación global de teclas para autocompletar credenciales en otras apps. **Implementado (2026-12-27, v1): hotkey global `CommandOrControl+Alt+A` (`tauri-plugin-global-shortcut`, registrado en `setup()`; si el SO lo rechaza la app sigue funcionando) que emite `auto-type-request`; el frontend (`AutoTypeModal`) muestra un diálogo con búsqueda sobre las entradas y, al elegir una, invoca `auto_type(entry_id)`, que tras `TYPE_DELAY` (700 ms) lee `username`/`user` + `password` de la sesión y llama a `auto_type::inject`. Inyección por plataforma (`auto_type.rs`): SendInput unicode (Windows), CGEvent unicode + `CGEventKeyboardSetUnicodeString` (macOS) y XTest con keysym ASCII US (Linux X11; Wayland devuelve error claro). Errores viajan al frontend por `auto-type-error` (toast). Tests: secuencia usuario/Tab/contraseña y cobertura del mapeo `x11_keymap` (ASCII US completo, `ñ`/`é` → `None`).**
- [x] Sugerencias de autocompletado de usuario/atributos y confirmación antes de mover entradas a la basura. **Implementado (2026-12-26): la confirmación ya estaba cubierta por el ajuste "Pedir confirmación antes de eliminar una entrada" (`confirmDelete` en `handleDeleteEntry`, agregado con la pantalla de Ajustes). El autocompletado se implementa con `lib/suggestions.ts`: `buildSuggestions` reúne por clave los valores no sensibles de las entradas (campos `username`/`email` de plantilla y campos personalizados de clases `text`/`email`/`username`/`phone`/`url`), App lo calcula con `useMemo` y lo pasa a `EntryEdit`, donde cada input de texto agrega un `<datalist>` nativo con los valores existentes. Quedan fuera los campos sensibles (contraseñas, TOTP, CVV, PIN, claves privadas) y las URLs de plantilla no personalizadas.**
- [x] Generador de contraseñas al crear entradas (longitud, símbolos, duplicados configurables). **Implementado: `lib/passwordGenerator.ts` con opciones persistidas en localStorage (longitud 8-64, mayúsculas/minúsculas/números/símbolos, evitar caracteres ambiguos) y aleatoriedad con `crypto.getRandomValues` sin sesgo de módulo; el botón de generar usa las opciones guardadas en los campos password/secret de las plantillas y en los campos personalizados de esos tipos, con popover de ajustes (`GeneratorSettings`) al lado de cada botón.**
- [x] Acción de doble clic configurable (copiar URL / abrir en navegador) y minimizar a bandeja al abrir URL. **Completado (2026-12-28): la acción de doble clic quedó implementada en Ajustes → Gestión de entradas (ninguna / copiar la URL / abrir en el navegador); `handleEntryDoubleClick` en `App.tsx` resuelve el campo `url` de la plantilla y usa `openExternalUrl` (`@tauri-apps/plugin-opener`, con fallback a `window.open` fuera de Tauri). Minimizar a bandeja al abrir URL llegó con el icono de bandeja del sistema (`tray.rs`, ver §11): con la bandeja activa, `App.tsx` oculta la ventana tras abrir el enlace.**
- [x] Tamaño de fuente, estilo de iconos del toolbar, mostrar/ocultar toolbar y menubar. **Completado (2026-12-28): el tamaño de fuente quedó implementado en Ajustes → Interfaz (pequeña/mediana/grande vía `html[data-font-size]` con `zoom` sobre `body`, porque el CSS base está todo en px). El estilo de iconos del toolbar quedó implementado (2026-12-28): `toolbarButtonStyle` en `lib/settings.ts` («Solo iconos» / «Iconos y texto») agrega etiquetas junto a los iconos de la topbar (idioma, tema, documentación, ajustes). Mostrar/ocultar toolbar quedó implementado (2026-12-28): ajuste `showTopbar` (Ajustes → Interfaz) aplica la clase `topbar-hidden` sobre `app-shell`; como ocultar la topbar cortaría el acceso a Ajustes/Documentación, quedaron accesos de respaldo: atajos `openSettings` (`mod+,`) y `openDocs` (`mod+shift+d`) en el efecto global de teclas y dos entradas nuevas en el menú de la bandeja (Ajustes / Documentación, vía evento `tray-command` que abre los modales en el frontend). La menubar sigue sin aplicar: Vaultix no tiene menubar nativo.**
- [x] Atajos personalizables (hoy solo `Ctrl/Cmd+K` para buscar está fijo). **Implementado (2026-12-26): Ajustes → Atajos (`lib/settings.ts` con `formatShortcut`/`shortcutMatches`) para "Buscar en el vault" (default `mod+k`) y "Bloquear la bóveda" (default `mod+shift+l`), con grabación de combinaciones (requiere Ctrl/⌘ como modificadora, Esc cancela), botón para desactivar y el hint de búsqueda mostrando la combinación actual. Los atajos globales del sistema operativo quedan fuera (pedirían el plugin global-shortcut de Tauri).**
- [x] Selector explícito de idioma en Ajustes (hoy: detección del sistema + toggle manual ES/EN). **Implementado (2026-12-26): selector Español/Inglés en Ajustes → General sobre `useI18n`; se mantienen la detección del sistema y el toggle de la topbar.**
- [x] **Menú contextual personalizado al hacer clic derecho** sobre las entradas, en lugar del menú predeterminado del webview/navegador: copiar usuario, copiar contraseña, favorito, editar y eliminar. Agregado 2026-12-29 (pedido del usuario durante la prueba de la app). **Hecho 2026-12-29 (Fase 2, M6): componente `EntryContextMenu`; ver `docs/PLAN-FASE-2.md` §M6.**

### Oleada 4 — Documentación formal (técnica y de usuario)
- [x] Manual de usuario: documentación formal para usuarios finales (instalación, desbloqueo, creación y apertura de bóvedas, gestión de entradas, búsqueda, plantilla y campos, generador de contraseñas, Ajustes, copias de seguridad, atajos y solución de problemas), en español e inglés, en `docs/`. **Implementado (2026-12-27): `docs/MANUAL-USUARIO.md` (ES) y `docs/MANUAL-USUARIO-EN.md` (EN), con 12 secciones cada uno: instalación por plataforma (AppImage/MSI/NSIS/DMG y desde código), primer arranque y keychain, interfaz, CRUD de entradas, las 16 plantillas (TOTP, passkeys `KPEX_PASSKEY_*`, Wi-Fi con QR `WIFI:`), búsqueda, las 4 pestañas de Ajustes, backups rotativos, seguridad (bloqueo manual/inactividad/sesión, re-derivación de KDF, cambios externos, qué se guarda y dónde), actualizaciones, tabla de solución de problemas e interop.**
- [x] Gráficos de flujos: diagramas de los flujos principales (desbloqueo con keychain, guardado con backup y rotación, re-derivación de KDF, aviso de cambios externos, bloqueo por inactividad/sesión) en Mermaid, embebidos en la documentación. **Implementado (2026-12-27): los cinco diagramas Mermaid están embebidos en `docs/ARQUITECTURA.md` §7 (desbloqueo con keychain, guardado con backup+rotación, re-derivación de KDF, aviso de cambios externos, bloqueo por inactividad/sesión), verificados contra el código real (`commands.rs`, `vault.rs`, `file_watch.rs`, `session_lock.rs`, `idleLock.ts`, `sessionLock.ts`).**
- [x] Documentación técnica formal: arquitectura (workspace Rust, crates, puente Tauri y comandos), modelo de datos KDBX y mapeo de campos, decisiones de seguridad (KDF, keychain, backups) e interop con KeePassXC/KeePassDX. **Implementado (2026-12-27): `docs/ARQUITECTURA.md` con resumen y principios, workspace, backend Rust (estado, los 18 comandos Tauri, los 2 eventos y los módulos de apoyo), frontend, modelo de datos KDBX y mapeo (marcadores `vaultix.*`, etiquetas slugificadas, TOTP, passkeys, criptografía), 9 decisiones de seguridad, los 5 flujos en Mermaid, resumen de interop, rendimiento/pruebas y deuda conocida.**

Quedan fuera de alcance salvo decisión explícita posterior: integración con navegador (extensión), sync LAN/la nube y las pestañas Integration / Server-Service Integration de KeePassXC.

## 11. Trabajo completado posterior al cierre

Lotes entregados después de cerrar la Fase 1 (commits en `main`):

- **`052538a` — i18n ES/EN + tema claro/oscuro:** diccionario de frases con llave en español y
  `EN_STRINGS` para inglés, detección del idioma del sistema con override manual persistido en
  `localStorage` (`vaultix.lang`), provider de tema (`vaultix.theme`), controles en la topbar,
  paleta oscura en CSS y tests envueltos en los providers (`renderWithProviders`).
- **`4760274` — tema oscuro en formularios + auto-detección de plantilla:** 20 reglas de CSS con
  `background: white` fijo tokenizadas a `var(--surface)` (los QR siguen en blanco por contraste);
  detección case-insensitive por presencia de campos característicos (`detectTemplateId`),
  re-inferencia de plantilla al cargar registros existentes y switch en vivo al agregar campos
  personalizados en el editor; mapeo `SSID`/`BSSID` de KDBX ↔ `ssid`/`bssid` del frontend.
- **`bdb0d6b` — performance:** mediciones con la bóveda real de 5.8 KB: Argon2id (64 MiB, t2,
  1 lane) ≈ 610 ms por invocación y el crate `keepass` lo re-ejecuta en cada open y cada save
  (`format/kdbx4/dump.rs`); el frontend no es el cuello de botella (unlock→lista 67 ms con 36
  entradas, cambio de plantilla 8 ms). Cambios: `vault_open`/`vault_create` en
  `tauri::async_runtime::spawn_blocking`; `KdfParams::default` con hasta 4 lanes (rust-argon2
  reparte los 64 MiB totales entre lanes y trae crossbeam activo por defecto, así que las bóvedas
  nuevas abren/guardan ~3-4× más rápido; las existentes conservan los parámetros de su header);
  botón de guardar del editor con estado "Guardando cambios" y cierre del editor solo tras resolver.
- **`fb80d1a` — cierre documental:** README a "Fase 1 completada", matriz de interop omitida por
  decisión y backlog de ajustes avanzados en §10.
- **Documentación formal (Oleada 4, 2026-12-27):** `docs/MANUAL-USUARIO.md` +
  `docs/MANUAL-USUARIO-EN.md` (manual de usuario ES/EN) y `docs/ARQUITECTURA.md`
  (documentación técnica con los cinco flujos en Mermaid embebidos en §7). Escritos
  sobre el código real verificado con `graft` (comandos Tauri, `vault_transform_kdf`,
  `transform_key`, `file_watch`, `session_lock`, `idleLock`, `settings`, plantillas).
- **Documentación dentro de la app (2026-12-27):** botón **Documentación** en la topbar
  que abre `DocsModal`, renderizando el manual de usuario con `react-markdown` +
  `remark-gfm` en el idioma de la app (ES/EN). Los manuales se empaquetan con Vite
  (`?raw`) vía el alias `@docs`: Vite 8 no resuelve imports relativos fuera de la raíz
  del proyecto, así que el alias apunta a la ruta absoluta de `docs/` y vitest los
  inlinea con `test.server.deps.inline`. Los enlaces no-http se desactivan (no se
  navega dentro del webview). Tests: `DocsModal.test.tsx` (4 casos).
- **Paridad de Ajustes con KeePassXC + capturas del manual (2026-12-28):** nueva pestaña
  **Seguridad** (limpiar portapapeles a 10/20/30/60 s, bloqueo por inactividad 1–60 min,
  bloqueo al minimizar, bloqueo al bloquear la sesión del sistema, ocultar TOTP, ocultar
  notas), dos opciones nuevas en **General** (minimizar al desbloquear, sugerencias de
  autocompletado), cinco atajos sobre la entrada seleccionada (nueva entrada, eliminar,
  copiar contraseña, copiar usuario, alternar favorito; se ignoran mientras se escribe en
  un campo de texto) y en **Interfaz** las opciones viables de la UI de KeePassXC
  (mostrar contraseñas en color según fuerza — `lib/strength.ts` —, notas monoespaciadas,
  minimizar en vez de salir al cerrar — `onCloseRequested` + `preventDefault` — y
  «Restablecer ajustes por defecto…» con confirmación en dos pasos). Quedan fuera, como
  funciones enteras de Fase 2/3 o sin equivalente: bandeja del sistema, barra de menús,
  Auto-Type, integración con navegadores, KeeShare, SSH agent y Secret Service (el manual
  lo documenta). Tauri v2 no expone evento de minimizado: se detecta con `onResized` a
  0×0 más `visibilitychange` (`src/lib/window.ts`). 16 capturas en `docs/img/` (ES/EN:
  bloqueo, ventana principal, cinco pestañas de Ajustes y visor de documentación),
  generadas con Playwright contra un `__TAURI_INTERNALS__` mockeado; los manuales las
  referencian con rutas relativas y `DocsModal` las bundlea con `import.meta.glob(…?url)`
  remapeando por nombre de archivo (también funcionan en GitHub). Tests: 131 en total.
- **Papelera para archivos de bóveda + persistencia de plantillas del diseñador
  (2026-12-28):** el comando `file_trash` (crate `trash`) cierra el item de papelera
  de la Oleada 2 (ver checkbox arriba). Las plantillas del diseñador dejan de vivir
  solo en memoria: el módulo `custom_templates.rs` persiste un JSON
  (`custom_templates.json` en el dir de configuración) con comandos
  `custom_templates_list`/`custom_templates_save` (upsert por id, solo ids
  `custom-…`); App las carga al arrancar y las mezcla con las integradas al desbloquear.
  Tests: `trash_tests` en `commands.rs` (validaciones y papelera XDG real con
  HOME/XDG_DATA_HOME sobretemporales), `custom_templates.rs` (round-trip, upsert,
  basura tolerada), `FileLibraryModal.test.tsx` nuevo y dos casos en
  `LockScreen.test.tsx`. Tests: 135 en total.
- **Bandeja del sistema y minimizar a bandeja al abrir URL (2026-12-28):** el módulo
  `tray.rs` (feature `tray-icon` de Tauri) construye el icono de bandeja con menú
  (mostrar/ocultar, bloquear la bóveda, salir); best-effort: en entornos sin bandeja la
  app sigue solo con ventana (verificado con Xvfb: proceso vivo y sin pánicos). El
  estado vive en `AppState.tray_active` y se expone con el comando `tray_active`. Con
  la acción de doble clic «abrir en el navegador», `App.tsx` oculta la ventana tras
  `openExternalUrl` si la bandeja está activa (`hideWindow` en `lib/window.ts`).
  El menú de la bandeja se traduce con el idioma de la interfaz (comando
  `tray_set_menu` en cada cambio de idioma) y el icono se puede desactivar con el
  ajuste `trayIcon` (Ajustes → Interfaz, comando `tray_set_enabled`).

- **Importación/exportación CSV y JSON (v1):** nueva pestaña «Datos» en Ajustes
  (`SettingsModal`, props `onExport`/`onImport`). El módulo backend `transfer.rs`
  tiene funciones puras sobre `RpcEntry`/`EntryWrite`: JSON con fidelidad completa
  (ida y vuelta) y CSV compatible con KeePassXC (`Title,Username,Password,URL,Notes`,
  crate `csv`); la importación usa la plantilla `login`, exige la columna `Title`,
  ignora filas sin título y aplica valores por defecto al JSON escrito a mano. Los
  comandos `vault_export`/`vault_import` (30 en total) mueven bytes, hacen backup y
  guardan; el frontend elige archivo con `@tauri-apps/plugin-dialog` y recarga la
  lista tras importar. 7 tests de Rust y 1 de componente.

- **Passkey WebAuthn PRF (v1):** desbloqueo y enrolado de la bóveda con passkeys del
  sistema. `vaultix-core::passkey.rs` define el formato del sidecar
  (`<vault>.vaultix`: versión, UUID de bóveda, sal PRF compartida y credenciales
  envueltas) y la cripto: la salida PRF del autenticador deriva una clave
  HKDF-SHA256 que envuelve `VaultSecret` (contraseña + keyfile) con AES-256-GCM, con
  AAD ligado al UUID de la bóveda y al id de credencial. `passkey_server.rs` corre un
  servidor HTTP loopback efímero (token de un solo uso, chequeo de `Origin`, timeout
  180 s) que sirve la página de la ceremonia y orquesta `webauthn-rs` 0.6 (registro y
  authentication con `extensions.prf.eval`); el frontend abre el navegador del
  sistema, espera los eventos `passkey-enroll-done`/`passkey-unlock-done` y la
  pantalla de bloqueo desbloquea real con el método Passkey (YubiKey sigue simulado).
  Ajustes → Seguridad lista/quita passkeys y registra nuevas. 5 comandos nuevos (35
  en total), 10 tests de Rust y 3 de componente.

Notas para fases futuras: el costo del KDF en bóvedas existentes queda fijado por el header (un
re-cifrado con otros parámetros sería la palanca); el autoguardado y los backups rotativos están
en §10 (oleada 2).

## 12. Backlog — cabecera del README y presentación (agregado 2026-12-28)

Elementos tomados de una captura de referencia de README con badges estilo shields y
selector de idioma en la cabecera, adaptados a Vaultix:

- [x] **Fila de badges estilo shields** al inicio del README: stack (`Rust`, `Tauri 2`),
  formato (`KDBX 4.1`), plataformas (`Windows · macOS · Linux`), interop
  (`KeePassXC · KeePassDX`) y licencia (`GPL-3.0` enlazando a `LICENSE`).
  **Implementado (2026-12-28): badges estáticos de shields.io centrados bajo el
  tagline del README (stack, formato, plataformas, interop, licencia); el badge del
  stack enlaza a rust-lang.org y el de licencia al archivo `LICENSE`.**
- [x] **Selector español/inglés** en la cabecera del README (botones `ENGLISH` /
  `ESPAÑOL` al estilo de la captura): partir la documentación en `README.md`
  (español, el actual) y `README.en.md` (inglés, traducido), cada uno con el
  selector enlazando al otro; la versión en español sigue siendo la canónica para
  el render de GitHub. **Implementado (2026-12-28): `README.en.md` creado con la
  traducción completa y selector `for-the-badge` en ambos READMEs (en el ES el
  ENGLISH enlaza al EN y viceversa; el badge de la versión actual queda sin enlace).**
  **Intercambio (2026-12-29, pedido del usuario): el inglés pasa a ser el `README.md`
  por defecto y la versión en español vive en `README.es.md`; selectores y script de
  badges actualizados.**
- [x] Mantener badges y selector sincronizados al cambiar versión o plataformas.
  **Automatizado (2026-12-28): `scripts/check-readme-badges.mjs` compara el conjunto
  de badges de `README.md` y `README.en.md`, valida el selector (el badge del idioma
  actual sin enlace, el del otro enlazado al README correspondiente) y, si aparece un
  badge de versión o release, lo contrasta con `apps/desktop/src-tauri/Cargo.toml`.
  Se ejecuta en CI (job frontend, paso «Badges y selector del README»), así que la
  revisión manual de cada lote ya no es necesaria; probado en positivo y en negativo.**
  **(2026-12-29: tras el intercambio EN/ES el script compara `README.md` (inglés) y
  `README.es.md`.)**

Queda fuera: badges dinámicos desde CI (el proyecto aún no tiene CI) y traducción
automática del README.
