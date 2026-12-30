# Bitácora — Passkey WebAuthn PRF (enrolado / desbloqueo)

> Registro de trabajo en curso para retomar el desarrollo. Última actualización: 2026-12-29.
> Tema: desbloqueo/enrolado de la bóveda con passkeys del sistema (WebAuthn + extensión PRF).

## 1. Estado actual (punto exacto)

**Rama:** `main` — último commit pusheado: `c41b507` (2026-12-29, gate de Sonar OK,
análisis `30e54cbd`). **Todo pusheado**; quedan locales a propósito `.ignore`,
`docs/BITACORA.md` (este archivo) y `graft/`.

**README (2026-12-29, pedido del usuario): el inglés pasa a ser el `README.md` por
defecto** (antes al revés); el español vive en `README.es.md` y `README.en.md`
desaparece. Selectores de idioma, `scripts/check-readme-badges.mjs` y las notas de
`docs/PLAN-FASE-1.md` §12 actualizados; el gate de badges pasa en verde.

**Fase 2** (plan acordado `docs/PLAN-FASE-2.md`, orden M2 → M4 → M3 → M5 → M6): todo el
trabajo autónomo está **hecho y pusheado**:

- **M2 ✓ cierre de interoperabilidad (4/4):** campo `otp` para el TOTP de KeePassXC
  (`2227662`), auto-detección de keyfile con memoria por bóveda (`ac3da61`),
  LocalChallenge cerrado sin código — el challenge-response de KeePassXC 2.8 es solo
  KDBX3 (`89c395d`) — y SSH agent v2 con ed25519/RSA/ECDSA + passphrase vía crate
  `ssh-key` (`e4d5cba`).
- **M4 ✓ recarga automática** del `.kdbx` ante cambios externos: `Vault::reopen`
  relee con la llave ya derivada (sin KDF ni contraseña); guardas de cambios sin
  guardar y de edición en curso (`92e4f64`).
- **M3 software ✓** la pestaña YubiKey del bloqueo reutiliza la ceremonia WebAuthn/PRF
  existente (`f942949`). **Falta la verificación con YubiKey 5 física (usuario).**
- **M6 ✓** menú contextual de clic derecho sobre las entradas (`EntryContextMenu`,
  edición controlada desde App) (`d40d0bc`).
- **Azure KV ✓ (M7, sesión actual):** integración opcional vía Azure CLI — estado y
  `az login`, selector de suscripción, vaults + secretos, importación uno por uno /
  todos (entradas `api-key`, tag `azure`) y write-back con `--file` (el valor nunca
  pasa por argv). E2E de solo lectura verificado en este host (7 subs, 102 vaults);
  lectura/escritura de valores reales queda para el usuario. Detalle en §3.19.

**Decisión (2026-12-29): la Fase 1 se cierra solo con la verificación de KeePassXC** —
M5 marcada como completada en `docs/PLAN-FASE-1.md` y M1 de `docs/PLAN-FASE-2.md`
resuelto; KeePassDX pasa a opcional (no bloquea la Fase 2).

**Espera al usuario:** KeePassDX en Android (opcional), verificación GUI de KeePassXC
del escenario 5 (campo `otp`), YubiKey 5 (fw 5.4+) para M3, verificación real de Azure KV
con sus vaults (§3.19), y decisión de publicar el release 0.2.0 + validación manual en
Mac/Windows (M5).

**Tests:** frontend 163/163 (`npm test`) + typecheck ✓; Rust: fmt, clippy
`-D warnings` y `cargo test --workspace` (12 suites) ✓.

**Sesión previa (2026-12-29):** fix del bug de confirmación de borrado con
`ConfirmDialog` (`be3f5b0`, reportado y verificado por el usuario), plan de Fase 2
(`6057d0c`) y backlog Azure Key Vault (`decc6a0`). Detalle en §3.13–§3.18.

**Historia passkey (Fase 1, cerrada):** validada end-to-end en hardware real — Google
Password Manager devuelve PRF en create() y get(); Samsung Pass no (§3.8/§3.9),
revalidado en Xiaomi/HyperOS (§3.11). Matriz de interop 12/13 con KeePassXC 2.8.0
(§3.12), salvo KeePassDX (pendiente del usuario).

Commits de la feature passkey (antiguo → reciente):

| Commit | Descripción |
| --- | --- |
| `d603257` | Add passkey unlock via WebAuthn PRF |
| `2730cff` | Move ceremony page styles to external file and fix lint findings |
| `484f6b4` | Fix passkey ceremony options shape for the WebAuthn JS API |
| `80aef59` | Convert challenge to BufferSource in the passkey ceremony page |
| `7a5fe9c` | Show WebAuthn extension diagnostics when PRF output is missing |
| `41e36e7` | Clarify PRF requires CTAP2 hmac-secret in the failure message |
| `4b1c2b8` | Add PRF diagnostic ceremony to troubleshoot passkey providers |
| `cd26791` | Guide users to PRF-capable providers in passkey messages |
| `d9d98a1` | Reduce cognitive complexity of the passkey ceremony server loop |
| `cb50532` | Document the real passkey unlock, PRF diagnostics and provider guidance |

Antecedente: `4218528` Add passkey unlock crypto core (HKDF + AES-GCM sidecar format).

## 2. El problema

Al enrolar una passkey (Ajustes → Seguridad → «Registrar passkey…»):

- La página de ceremonia en el navegador del sistema **sí completa** `navigator.credentials.create()`
  (la credencial se crea sin error).
- Pero la extensión PRF devuelve **`prf: { enabled: false }`**.
- La página muestra: *«El autenticador no soporta PRF (hmac-secret CTAP2): respondió prf.enabled=no…»*.

Entorno de prueba: Chrome de escritorio (Linux) → QR → **Samsung Galaxy S25 Ultra**, proveedor
**Google Password Manager**, flujo **hybrid / cross-device** (cámara del teléfono).

> **Corrección (2026-12-29):** la ceremonia la atendió **Samsung Pass** (proveedor por defecto de
> la hoja del sistema al escanear el QR), no Google PM. Ver §3.8 y §3.9.

## 3. Conclusiones verificadas (hechas)

1. **La implementación es conforme al spec.** La forma de la extensión
   `{ prf: { eval: { first: Uint8Array } } }` coincide exactamente con el ejemplo oficial de
   WebAuthn L3 (verificado contra <https://www.w3.org/TR/webauthn-3/>).
2. **Bugs de forma ya corregidos** (`484f6b4`, `80aef59`):
   - `webauthn-rs` serializa el challenge como `{ publicKey: { … } }` → la página debe desempacar
     `state.options.publicKey` (antes lo anidaba de más y `challenge` quedaba `undefined`).
   - La WebAuthn JS API espera **`BufferSource`** (ArrayBuffer/TypedArray), no strings: `challenge`,
     `user.id`, `excludeCredentials[].id`, `allowCredentials[].id` llegan en base64url y hay que
     convertirlos con `b64urlToBuf`.
3. **`prf.enabled=false` lo pone el lado del autenticador/proveedor, no Vaultix.** Chrome sí procesó
   la extensión (por eso la clave `prf` existe en los resultados) y le consultó al autenticador, que
   respondió que no soporta `hmac-secret`.
4. **PRF se implementa sobre la extensión CTAP2 `hmac-secret`.** El spec WebAuthn dice que evaluar PRF
   «en tiempo de creación» (registration / `create()`) requiere una extensión CTAP2 *futura* — o sea,
   **no es el camino estándar**. El uso confiable y extendido (YubiKey, flujos de login/desbloqueo) es
   pedir PRF durante la **autenticación** (`get()`).
5. **El enrolado usa PRF en el momento menos soportado; el desbloqueo no:**
   - **Enrolado** (`passkey_enroll_start`) → `start_passkey_registration` → `credentials.create()` con PRF. ← **falla**
   - **Desbloqueo** (`passkey_unlock_start`) → `start_passkey_authentication` → `credentials.get()` con PRF. ← camino bien soportado (sin probar).
6. **Investigación de soporte de Google PM bloqueada.** DuckDuckGo (CAPTCHA) y Bing (shell JS sin
   resultados) no permitieron verificar si Google Password Manager soporta `hmac-secret`/PRF, y menos
   aún a través del relay hybrid. No existe una tabla canónica pública «proveedor de passkeys × soporte
   hmac-secret».
7. **Ejemplo externo revisado (2026-12-28):** `syedhussim/webauthn` (GitHub; axum + webauthn-rs
   0.5.5 + SQLite, puerto fijo 8080) implementa passkeys "planas" — **cero PRF/hmac-secret/extensiones**,
   por lo que no aporta señales sobre la hipótesis Google PM. **Confirma nuestra arquitectura v1**
   (patrón begin/finish, desempacar `options.publicKey` = `484f6b4`, base64url→BufferSource = `80aef59`,
   serialización manual de la credencial). Tiene un bug que **no** debemos copiar: el registro hace
   `JSON.stringify` de la `PublicKeyCredential` viva (los accessors son de prototipo y no enumerables →
   envía `{}`); su login sí lo hace bien con un objeto manual, como nuestro `serializeCredential`.
   Modelo de estado mucho más débil que el nuestro (archivos JSON globales `passkey_state.json` /
   `passkey_auth.json` = una sola ceremonia a la vez, sin token/Origin/timeout, `unwrap()` por todos
   lados, feature `danger-allow-state-serialisation`). Nada que adoptar.
8. **Medición 1 — Samsung Pass (2026-12-29):** diagnóstico PRF con el stack completo (app Tauri →
   navegador loopback → Chrome desktop → QR híbrido → Samsung S25 Ultra). La hoja del sistema
   ofrece por defecto **Samsung Pass** («Create passkey to sign in to localhost? · Scan your
   fingerprint»); al continuar con ese proveedor:
   - `create()`: credencial creada y **verificada en el servidor**; `prf.enabled: "no"`,
     `prf.results.first: "no"`, `credProps.rk: false`.
   - `get()`: aserción **verificada en el servidor**; `extensionResults.prf: {}` (vacío).
   → **Samsung Pass no expone `hmac-secret`** en ningún tiempo. (Atribución corregida: esta
   medición se registró un momento antes como «Google PM», pero el proveedor por defecto de la
   hoja era Samsung Pass.)
9. **Medición 2 — Google Password Manager (2026-12-29, la decisiva):** mismo diagnóstico, pero en
   la hoja del teléfono se elige **«More options» → Google Password Manager** (la hoja lista
   Samsung Pass, Google PM y «Others: Microsoft Authenticator / KeePassDX Credential Provider»):
   - `create()`: credencial creada y **verificada en el servidor**; `prf.enabled: "sí"`,
     `prf.results.first: "sí"` → **32 bytes**; `credProps.rk: false`.
   - `get()`: aserción **verificada en el servidor**; `prf.results.first: "sí"` → **32 bytes**
     (`prf.enabled` viene ausente en la aserción: solo tiene sentido en la creación).
   - Flags: `userVerified: sí`, `backupState: sí`, `backupEligible: sí`.
   → **Google Password Manager SÍ expone `hmac-secret` en los dos tiempos** (vía relay híbrido).
   La variable real no es el timing (create vs get) sino **el proveedor de passkeys elegido en la
   hoja del sistema**.
10. **Soporte de navegadores (verificado 2026-12-29 vía BMO/MDN):** passkeys/WebAuthn **no son
    exclusivas de Chromium** — MDN marca WebAuthn como Baseline («Widely available» desde sep.
    2021). La extensión PRF en Firefox llegó de forma progresiva (todos RESOLVED/FIXED en BMO):
    base desde **111** (bug 1807856, wpt-sync), «Baseline support» **135** (bug 1935277),
    **Windows** 135 (bug 1935278), **macOS** 139 (bug 1935280) y **Android** 149 (bug 1958716,
    Firefox for Android). Lo que sí es propio de Chromium: el **relay híbrido QR** («use your
    phone», infraestructura Google/Chrome) y la nube de passkeys (Chrome→GPM, Safari→iCloud;
    Firefox no tiene nube propia). Para Vaultix: la página de ceremonia es JS estándar (funciona
    en Firefox); el camino medido sigue siendo Chrome desktop + híbrido + GPM. Con Firefox
    desktop harían falta llaves USB con PRF o (Windows 135+ / macOS 139+) autenticadores de
         plataforma — no medido en este host.
 11. **Medición 3 — Xiaomi (HyperOS) con proveedor Google (2026-12-29):** «Diagnosticar PRF…» en
     un Xiaomi; en la hoja del teléfono se eligió el proveedor Google (los flags — backupState/
     backupEligible sí — son compatibles con Google Password Manager):
     - `create()`: credencial creada y **devolvió PRF**; `prf.enabled: "sí"`,
       `prf.results.first: "sí"` → **32 bytes**; `credProps.rk: false`.
     - `get()`: aserción **devolvió PRF**; `prf.results.first: "sí"` → **32 bytes** (en la
       aserción `prf.enabled` figura «no»: mismo patrón que §3.9, solo tiene sentido en creación).
     - Flags: `userVerified: sí`, `backupState: sí`, `backupEligible: sí`.
     → **Xiaomi/HyperOS con proveedor Google sí expone `hmac-secret` en los dos tiempos** (mismo
     relay híbrido QR). Segundo dispositivo/SO con el mismo patrón que §3.9 → **la variable
     decisiva es el proveedor, no la marca**, confirmado fuera del ecosistema Samsung. Sin errores
     del servidor en el log de la app durante la ceremonia.

 12. **Matriz de interop ejecutada contra KeePassXC 2.8.0 (2026-12-29):** fixtures generadas con
     el propio código de Vaultix (`crates/vaultix-core/tests/interop_fixture.rs`, modos
     create/dump/mutate, gateado por env vars): 7 entradas (login+TOTP+tags, passkey con set
     `KPEX_PASSKEY_*` completo, secure-note, credit-card, wifi, campos personalizados, una creada
     por XC vía CLI) + bóveda con keyfile hex. **12/13 ✅** (tabla y cierre en
     `docs/INTEROP-MATRIZ.md`):
     - **Escenario 5 (TOTP) ❌ — hallazgo:** KeePassXC 2.8 no genera códigos desde `TOTP Seed`
       aislado; `src/core/Entry.cpp` (2.8.0) solo lee TOTP desde `TOTP Settings` (+`TOTP Seed`
       como clave), `otp` (URL `otpauth://`) o `TimeOtp-*` (plugin KeePass2). La semilla se
        conserva y se ve (`show -s`; XML con `ProtectInMemory="True"`). **Fix aplicado (2026-12-29,
        commit en lote local):** `vaultMapping.ts` escribe el campo protegido `otp` (`otpauth://`)
        junto a `TOTP Seed`, prioriza `TOTP Seed` al leer y acepta entradas con solo `otp`;
        espejo en `interop_fixture.rs`; 3 tests nuevos (152/152, gates verdes). Falta verificación
        GUI de KeePassXC para marcar el escenario 5.
     - **Bug B1 descubierto y corregido (`b5b5b0f`):** Vaultix no podía **guardar** bóvedas KDBX
       4.0 (las que KeePassXC re-graba; el crate `keepass` 0.18.9 solo escribe 4.1 — abrir
       funcionaba, guardar fallaba con `Save(UnsupportedVersion(KDB4(0)))`). Fix:
       `Vault::save_as` ejecuta `Database::upgrade()` (4.0→4.1) antes de escribir; regresión con
       recurso real `tests/resources/interop_kdbx40.kdbx` (re-guardado por XC 2.8.0; excepción
       `*.kdbx` en `.gitignore` solo para tests/resources). KDBX 4.1 es real (KeePassXC lo
       define: `FILE_VERSION_4_1 = 0x00040001`, `FILE_VERSION_MAX`); XC lee 4.0 y 4.1.
     - **Detalles menores:** XC avisa «old key file format» con keyfile hex (legacy, posible
       deprecación futura); XC materializa campos estándar vacíos al re-guardar (inofensivo);
       `keepassxc-cli edit` solo modifica UserName/URL/Notes (sin contraseña ni campos
       arbitrarios); XML export usa `<Key>`/`<Value ProtectInMemory="True">` (no atributos).
     - **Gitleaks:** el fixture disparó `generic-api-key` por el nombre real del campo
       `KPEX_PASSKEY_USER_HANDLE` (falso positivo, entropía 3.7) — suprimido con
       `// gitleaks:allow` inline en la línea.

### 3.13 Bug de confirmación de borrado en la app (2026-12-29, reportado por el usuario)

- **Síntoma:** al eliminar una entrada no aparecía diálogo; se borraba de inmediato.
- **Causa raíz:** `handleDeleteEntry` usaba `window.confirm`, que en el webview de Tauri no
  muestra diálogo y retorna truthy de inmediato → la lógica lo trataba como «aceptado».
  Verificado: el localStorage del usuario (`dev.vaultix.desktop`) no tenía `vaultix.settings`
  persistido, o sea `confirmDelete=true` (default) sí llamaba a `window.confirm`.
- **Fix:** modal propio `ConfirmDialog` (role=alertdialog; Escape/cancel conservan; botón danger
  elimina) reemplaza `window.confirm`; estado `pendingDelete` en `App.tsx`; el borrado vive en
  `deleteEntryById`. i18n: `"Confirmación"` agregado a `strings.en.ts`. Tests: 3 nuevos en
  `App.test.tsx` (cancelar conserva / aceptar elimina / `confirmDelete:false` borra directo).
  Gates: `npm test` 149/149, typecheck OK. **Verificado por el usuario en la app en dev y pulido
  visual** (modal estrecho 420px con ícono, título, cuerpo muted y botón danger sólido; tokens
  `--red-dark` en ambos temas). Commits `be3f5b0` (fix) y `e04b970` (backlog menú contextual);
  push hecho (gate Sonar OK, análisis `f526573b-89c4-4300-aff1-928b14a098f5`). App en dev cerrada.

### 3.14 Challenge-response (YubiKey) sin objetivo de interop en KDBX4 (investigación 2026-12-29)

- **Hecho verificado en fuente de KeePassXC 2.8.0** (clon `/tmp/opencode/interop/kx-src`, tag
  2.8.0): `Database::challengeMasterSeed` solo se llama desde `format/Kdbx3Reader.cpp:56` y
  `format/Kdbx3Writer.cpp:49`; `Kdbx4Reader.cpp` y `Kdbx4Writer.cpp` no mencionan challenge →
  el challenge-response de XC es solo KDBX3.
- El crate `keepass` 0.18.9 aplica `ChallengeResponseKey::LocalChallenge` (HMAC-SHA1 del seed
  crudo del header) en `format/kdbx4/parse.rs:80`, detrás del feature `challenge_response` que
  Vaultix **no** habilita (`Cargo.toml`: solo `save_kdbx4`).
- **Conclusión:** con Vaultix KDBX 4.1 exclusivo no hay contraparte en KeePassXC con la que el
  adaptador propio o parche de ARQUITECTURA §10 pudiera ser compatible; M2.3 se cierra sin código
  y la YubiKey se atiende en M3 (segundo factor WebAuthn/PRF). El trait `KeySource` queda listo.

### 3.15 SSH agent v2: RSA/ECDSA y passphrase (M2.4, hecho 2026-12-29)

- `ssh_agent.rs` reescrito con el crate `ssh-key` 0.7.1 (features ed25519, rsa, p256, p384,
  p521 + **encryption**): antes solo ed25519 sin cifrar con parser manual sobre `ring`.
  `SshKey` ahora guarda `private: PrivateKey` (Clone ✓); el blob de identidad sale de
  `public_key().to_bytes()`.
- `parse_private_key(text, passphrase)`: `from_openssh` → si `cipher() != Cipher::None` exige
  passphrase (error claro si falta o es incorrecta). `sign_response` extrae el nombre del
  algoritmo del primer string del blob y firma con `Signer::try_sign` (crate `signature` 3.0
  como dependencia directa; ssh-key NO re-exporta el trait).
- `ssh_agent_start(app, passphrase: Option<String>)`; en Ajustes, campo de password opcional
  visible con el agente detenido, limpiado tras iniciar. `ring` eliminado como dependencia
  directa (seguía sin usarse en prod fuera del agente v1).
- Tests (3 nuevos, `cargo test -p vaultix-desktop ssh_agent`): parseo ed25519/RSA/p256,
  passphrase obligatoria para cifradas, y protocolo completo (identidades ×3 + firma por
  algoritmo + fallos). ECDSA se valida con round-trip SshSig (`sign`/`verify` con namespace)
  porque `try_sign` es randomizado; ed25519/RSA por re-firma determinista.
- **Trampas de API encontradas:** `rand_core` 0.10 (el de ssh-key) ya no trae `OsRng` →
  `SystemRng` local en tests envolviendo `getrandom` 0.2 (`TryRng<Error = Infallible>` +
  marker `TryCryptoRng`; `Rng`/`CryptoRng` llegan por blanket impl, implementarlos a mano
  choca E0119). `LineEnding::LF` (no `Lf`). `Algorithm::Ecdsa { curve }` y `Algorithm::Rsa {
  hash }` son variantes de estructura. `use super::*` re-exporta el import anónimo
  `Signer as _` del padre (el import repetido en tests es "unused").
- Gates: fmt, clippy `-D warnings`, `cargo test --workspace`, `npm test` 155/155, typecheck ✓.
  PLAN-FASE-2: M2.1 y M2.4 marcados (M2.1 llevaba el checkbox sin actualizar).

### 3.16 Recarga automática del `.kdbx` ante cambios externos (M4, hecho 2026-12-29)

- `Vault::reopen()` (vaultix-core): relee el archivo y lo parsea con `self.key`
  (las credenciales ya derivadas; la sal del KDF vive en el header del archivo →
  sin KDF ni contraseña). Tests en `tests/reopen.rs`: cambio externo reflejado,
  archivo borrado, llave distinta. El patrón de temp del crate es
  `env::temp_dir()` + tag + pid (no hay `tempfile` en dev-deps de vaultix-core).
- Comando `vault_reload` (commands.rs): guarda `is_dirty()` (cambios sin guardar →
  error claro), relee, reemplaza `session.vault` y `watcher.note_saved()` absorbe
  el mtime. Parseo inline sin `spawn_blocking` (sin KDF son ms; `entry_update`
  ya hace trabajo similar bajo el lock).
- UI: `handleVaultFileChanged` en App.tsx — si `entryEditing` (nuevo prop
  `onEditingChange` en `EntryDetail`, propagado con un effect sobre `editing`) →
  aviso y no recarga (preserva el estado del editor); si `vault_reload` falla
  (dirty) → toast con el mensaje del backend; si OK → `entriesList` + `setVault`
  + selección preservada (id actual si sigue existiendo, si no la primera) + toast.
- Toasts no traducen por su cuenta: los mensajes del backend se muestran tal cual
  (patrón existente); los propios de la UI van por `t()` + `strings.en.ts`
  (clave vieja «El archivo de la bóveda cambió externamente.» eliminada).
- Tests: 3 nuevos en `App.test.tsx` (recarga con entrada externa, guarda dirty,
  guarda edición en curso) → 158/158; `cargo test --workspace` 12 suites ✓;
  clippy `-D warnings` ✓; typecheck ✓.
- **Limitación conocida (v1):** con cambios sin guardar, el usuario guarda →
  `note_saved` absorbe el mtime externo → la versión externa queda sobrescrita sin
  recargarse. Documentado en manuales ES/EN (para conservarla: cerrar/reabrir sin
  guardar). Merge de conflictos queda para fase futura si se pide.
- Docs: PLAN-FASE-2 M4 ✓; ARQUITECTURA §7.4 mermaid actualizado (alt recarga/aviso);
  MANUAL-USUARIO ES/EN: sección «Cambios externos del archivo», troubleshooting y
  paso 1 de re-derivación KDF.

### 3.17 M3 software: la pestaña YubiKey reutiliza la ceremonia WebAuthn/PRF (hecho 2026-12-29)

- Investigación: webauthn-rs 0.6.3 no restringe `authenticator_attachment` por defecto
  (`authenticator_attachment(None)`, lib.rs:570) → las llaves USB están permitidas;
  `passkey_page.js` ya evalúa PRF en `create()` y `get()` (merge de `prf.eval` sobre las
  options del servidor) y su error ya sugiere YubiKey 5; `spikes/webauthn-prf/README.md`
  confirma el diseño (residentKey+UV required, PRF chequeado en el enrolado).
- `LockScreen`: el panel YubiKey ya no muestra el copy viejo HMAC-SHA1/Slot 2/challenge-
  response (diseño cerrado en M2.3); ahora «WebAuthn · PRF (hmac-secret)» y su botón
  llama a `handlePasskeyUnlock` (la misma ceremonia que las passkeys del teléfono).
  `handleHardwareHint` eliminada; queda inline el aviso «se habilita en una fase
  posterior» cuando la app no tiene ceremonia (`!onPasskeyUnlock`).
- i18n: copy nuevo ES→EN en `strings.en.ts`; fuera las claves unused «El desbloqueo con
  YubiKey se habilita en una fase posterior.» y «Usá la YubiKey configurada…».
- Tests: 2 nuevos en `LockScreen.test.tsx` (panel + reutilización de ceremonia; aviso sin
  ceremonia) y el test de App «runs the real passkey unlock flow» actualizado (YubiKey
  ahora dispara ceremonia real: dos ceremonias + cancelación). **Trampas:** los clicks
  antes de que resuelva `recentList` dejan `activeFile` en null (el botón no llama a
  `onPasskeyUnlock`) → los tests esperan `await screen.findByText("coins.kdbx")` antes
  de clickar; ese fue el motivo de los timeouts iniciales.
- Docs: manuales ES/EN (blockquote «Passkey del teléfono y llaves de hardware»),
  ARQUITECTURA §10 (línea YubiKey + línea obsoleta «Recarga automática: hoy solo aviso»
  → hecha en M4), PLAN-FASE-2 M3 (nota de avance software; checkboxes siguen abiertos).
- Pendiente (usuario): verificación física con YubiKey 5 (fw 5.4+) y matriz de hardware.
- Gates: `npm test` 160/160 ✓, typecheck ✓ (sin cambios Rust en este lote).

### 3.18 Menú contextual de las entradas (M6, hecho 2026-12-29)

- `EntryContextMenu.tsx` nuevo: role=menu con copiar usuario/contraseña (solo si el
  template trae el campo con valor), favorito, editar y eliminar (danger). Cierra con
  Escape o pointerdown fuera; posición clampada al viewport.
- `EntryList`: `onContextMenu` en el `<li>` con preventDefault (reemplaza el menú del
  webview) → prop `onEntryContextMenu(event, entry)`.
- App: estado `contextMenu {x, y, entry}`; las acciones reutilizan `handleCopy`,
  `handleToggleFavorite` y `handleDeleteEntry` (ConfirmDialog cuando confirmDelete).
- **Edición controlada:** `EntryDetail` pasó de estado interno `editing` a props
  `editing`/`onEditingChange` requeridas (App dona su `entryEditing`) → el menú puede
  abrir el editor (`setSelectedId` + `setEntryEditing(true)`). El effect de `entry.id`
  notifica `onEditingChange(false)` (cambiar de entrada cierra el editor). Los tests de
  App existentes que clickean «Editar» siguen pasando sin cambios.
- i18n: sin claves nuevas (reusa «Copiar el usuario», «Copiar la contraseña»,
  «Agregar/Quitar de favoritos», «Editar», «Eliminar»).
- Tests: 3 nuevos en App.test.tsx (copiar contraseña, editar abre el editor, eliminar
  pide confirmación) → 163/163. **Trampa:** el botón estrella también lleva «GitHub» en
  su aria-label → `getByRole("button", /GitHub/)` ambiguaba; el test hace contextMenu
  sobre `getByText("GitHub")` (span del título; el evento bubbla al li).
- Docs: PLAN-FASE-2 M6 ✓, PLAN-FASE-1 §10 Oleada 3 ✓, manuales ES/EN (sección de la
  lista de entradas).
- Gates: `npm test` 163/163 ✓, typecheck ✓ (sin cambios Rust en este lote).

### 3.19 Integración con Azure Key Vault (M7, hecho 2026-12-29)

- **Alcance (usuario, 2026-12-29):** vía **az CLI** — listar los KVs a los que tiene
  acceso y sus secretos, importar uno por uno / todos por KV / todos por todos, y
  write-back si hay permisos; avisar que la sesión la gestiona `az`; opcional y sin
  romper el modo offline. Alternativa descartada: OAuth device-code + REST de Key Vault
  en Rust (más código, más fallos posibles y exige app registrada en Entra ID; `az` ya
  resuelve sesión, RBAC y JSON). El usuario preguntó si hay algo más fácil que az CLI:
  no lo hay — se evaluó y az CLI queda como camino.
- **Descubrimiento en el host:** az 2.94.1 instalado con sesión activa — 7
  suscripciones, 102 vaults en 3 (Cikume 95, dev 5, prod 2); **la suscripción default
  tiene 0** → el selector de suscripción es imprescindible. Formas JSON reales validadas
  (`account show`, `account list`, `keyvault list`, `secret list` con
  `attributes.enabled`/`contentType`; `secret set --file` existe y `--encoding`
  default utf-8).
- **Backend:** `azure.rs` — parseo puro con fixtures de las formas reales + `run_az`
  (stderr truncado a 400 chars; fallback `az`→`az.cmd` en Windows); `secret_set`
  escribe el valor en un temporal 0600 (`--file`) para que nunca aparezca en argv;
  `parse_secret_value` da errores genéricos (el stdout de `secret show` contiene el
  valor). 7 comandos `azure_*` (async + `spawn_blocking`) registrados en el
  `invoke_handler` (32→39). Test e2e de solo lectura opt-in `VAULTIX_AZURE_E2E=1`
  (status + suscripciones + vaults de la sub actual) — pasa en el host.
- **Frontend:** `AzurePanel.tsx` en la pestaña nueva «Azure Key Vault» de Ajustes:
  estado (sin az → guía de instalación con enlace; sin sesión → «Iniciar sesión en
  Azure» con `az login`), selector de suscripción, vaults (expandir → secretos con
  badge «deshabilitado»), importar uno / todos por vault / todos por todos (secuencial,
  progreso, cancelación, salta deshabilitados) y formulario de write-back (vault +
  nombre + valor). Import → entrada `api-key`: título = nombre del secreto, `secret` =
  valor (protegido+copiable), `service` = vault, tag `azure` — construida con
  `entryToWrites`/`getTemplate` para coincidir con el editor. App:
  `handleAzureImported` refresca la lista + toast. i18n ES/EN (38 claves nuevas), CSS
  `azure-*` reutilizando tokens (`--muted`, `--red-dark`, `--border`).
- **Tests:** 6 nuevos en `AzurePanel.test.tsx` (az ausente, login+vaults, importación
  individual con writes protegidos, «importar todos» salta deshabilitados, write-back,
  error de listado) + `SettingsModal.test` actualizado (pestañas, props nuevas).
  Frontend 169/169, typecheck ✓, build ✓, badge check ✓; Rust fmt/clippy
  `-D warnings`/`cargo test --workspace` ✓ (6 nuevos en `azure::tests`).
  **Trampa de test:** el nombre del vault aparece también en el `<option>` del selector
  de write-back → `getByText` ambiguaba; los tests queryean por rol de botón.
- **Seguridad:** valor nunca por argv (`--file` + temporal borrado al soltarlo), errores
  de `az` sin eco de stdout sensible, sin credenciales de Azure en Vaultix, integración
  opt-in (pestaña opcional; el resto de la app no la llama).
- **Pendiente (usuario):** verificación real en su host — importar valores de vaults
  reales y crear un secreto de prueba (no se ejecutó aquí para no tocar KV reales); el
  camino de escritura `secret set` solo está validado por tests unitarios.
- Docs: PLAN-FASE-2 M7 ✓ + backlog §7 cerrado (promovido); ARQUITECTURA §3.2 (7 comandos
  nuevos, 39 total), §3.4 (`azure.rs`) y §4 (`AzurePanel`, 7 pestañas); manuales ES/EN
  (§7 «Azure Key Vault (opcional)»).

### 3.20 Azure KV: buscador y cambio de cuenta (hecho 2026-12-29, feedback del usuario)

Dos pedido del usuario tras probar la pestaña en la app corriendo:

- **Buscador de vaults y secretos:** campo en `AzurePanel` que filtra al instante por
  nombre de KV y de secreto (los vaults con secretos coincidentes muestran badge
  «N coincidencias», singular/plural). Los listados quedan **cacheados** por vault
  (`secretCache`, se limpia al cambiar de suscripción o recargar) — expandir es
  instantáneo y `importAll` reutiliza la caché. Si hay consulta y hay vaults sin
  listar, aparece «Buscar secretos en todos los vaults»: escaneo con 4 workers sobre
  una cola compartida, progreso `i/N`, cancelación (reusa `cancelBulk`), y aviso final
  con coincidencias + vaults omitidos por error/permisos (no rompen el flujo). El vault
  expandido siempre permanece visible (muestra «Ningún secreto coincide» si filtrado
  vacío).
- **«Cambiar cuenta»:** botón en la fila de estado → comando nuevo `azure_logout`
  (`az logout` + `status()`) → limpia suscripciones/vaults/caché/búsqueda y muestra el
  bloque «Sin sesión» para volver a iniciar con otra cuenta. Hint de login ampliado:
  «Si tenés varias cuentas, elegí la que quieras usar allí». El caso «az no instalado»
  ya existía (status → `installed: false` → guía + botón «Instalar Azure CLI»); no
  requiere cambio.
- **Comandos:** 39→40 (`azure_logout` en `azure.rs` + `lib.rs` + wrapper `azureLogout`
  en `tauri.ts`). i18n EN: 4 claves nuevas + hint actualizado (ojo: `Limpiar búsqueda`
  ya existía — TS1117 por duplicado, quitado).
- **Tests:** 3 nuevos (filtro de vaults+secretos, búsqueda profunda con caché, logout →
  login) → 171/171 frontend; AzurePanel 9/9. Gates: tsc/build/badges ✓; Rust
  fmt/clippy/test pendientes de correr en este lote.
- Docs: ARQUITECTURA (40 comandos, fila `azure_logout`, módulo), manuales ES/EN
  (bullets Buscar/Cambiar de cuenta), PLAN-FASE-2 M7 (2 ítems nuevos).
- **Fix post-feedback del usuario:** si la consulta coincidía con el nombre del KV pero
  ningún secreto contenía el texto, el vault expandido mostraba «Ningún secreto
  coincide» aunque tuviera secretos. Regla corregida: **nombre del vault coincide → se
  muestran todos sus secretos**; el filtrado por secreto solo aplica cuando el vault
  apareció por coincidencia en secretos (o está expandido sin match de nombre). Test
  nuevo (173/173).

### 3.21 Azure KV: plantilla `azkv`, tags del secreto y actualización (hecho 2026-12-29)

Feedback del usuario tras probar la importación real (portal de Azure como referencia):
las tags del KV no venían y quería poder «bajar» los cambios de un secreto ya
importado; además pidió una plantilla dedicada («crea una plantilla azkv o parecido»).

- **Backend (`azure.rs`):** `AzureSecretMeta` trae ahora `tags`, `updated` y `secretId`
  (el `secret list` real de az 2.94 los incluye —verificado con `--query`, metadata sin
  valores); nuevo `AzureSecretDetail` para `secret show` (value + tags + contentType +
  created/updated/activationAt/expiresAt + identifier); `parse_secret_detail` reemplaza
  a `parse_secret_value` con errores genéricos (el stdout lleva el valor). Verificado en
  el host: los `attributes` usan `expires`/`notBefore` (no `exp`/`nbf`). Comandos siguen
  en 40 (cambia el tipo de retorno de `azure_secret_get`).
- **Plantilla `azkv`** (17ª built-in; icono `Cloud` agregado a `Icon.tsx`; categoría
  keys): `kvValue` (secret, sensible), `kvVault`, `kvIdentifier` (url),
  `kvContentType`, `kvTags` (multiline «nombre: valor»), `kvCreated`, `kvUpdated`,
  `kvActivationAt`, `kvExpiresAt` + notas. `detectTemplateId` reconoce
  `kvvalue`/`kvidentifier`/`kvtags`. Las tags del KV van también como tags de la
  entrada (`azure` + «nombre: valor», dedup).
- **Actualizar:** `AzurePanel` recibe `entries` de la bóveda abierta; un secreto con
  entrada coincidente (azkv `kvVault` o api-key legado `service`, tag `azure`, mismo
  título) muestra badge «importado» y botón «Actualizar en la app» →
  `entryUpdate(id, azkv writes)`. `importAll` actualiza en vez de duplicar y reporta
  importados/actualizados/fallados por separado. App: `handleAzureUpdated` (reload +
  toast). SettingsModal: props `entries`/`onAzureUpdated`.
- **Tests:** AzurePanel +4/actualizados (writes azkv, tags→campo+tags, actualizar
  individual, importar todos actualiza) y fixtures con los campos nuevos → 176/176;
  Rust 58 ✓ (parseo de tags/fechas + detail). Un flake de App.test bajo carga paralela
  pasó al re-correr aislado y en la suite completa.
- **Docs:** ARQUITECTURA (fila `azure_secret_get`, 17 plantillas), manuales ES/EN
  (importación azkv + bullet «Actualizar»), PLAN-FASE-2 M7 (2 ítems nuevos).

### 3.22 Azure KV: filtro local de secretos cargados (hecho 2026-12-29)

Pedido del usuario: algunos vaults tienen muchos secretos y quería filtrar/buscar dentro
de uno ya cargado ("una vez cargen los secrets").

- `AzurePanel`: nuevo estado `secretFilter` (se resetea al expandir/colapsar) y una fila
  de filtro propia dentro del vault expandido —«Filtrar secretos cargados…» con
  contador `{shown}/{total}` y botón ✕— que refina **en memoria** la lista ya descargada
  (sin llamadas a `az`). Se combina con la búsqueda global: primero la consulta global
  (con la excepción nombre-matchea ⇒ todos los secretos) y luego el filtro local; el
  hint de vacío se reutiliza.
- i18n EN: 1 clave nueva. CSS: `.azure-secret-filter-row` / `.azure-filter-count`.
- Test nuevo (filtro local + contador + limpiar) → 177/177. Solo frontend: sin cambios
  en Rust ni en comandos (HMR lo aplicó a la app en ejecución).
- Docs: manuales ES/EN (bullet «Filtrar dentro de un vault»), PLAN-FASE-2 M7.

### 3.23 Azure KV: sugerencias en filtro local y selector de vault (hecho 2026-12-29)

Pedido del usuario (captura de la pestaña): que al escribir «test» aparezcan
sugerencias en (a) el filtro «Filtrar secretos cargados…» y (b) el selector de vault
del bloque «Agregar un secreto».

- **Filtro local:** dropdown (`role=option`) con hasta 8 nombres cargados que contienen
  el texto (excluye la coincidencia exacta); click ⇒ el filtro queda con ese nombre y la
  lista se estrecha a ese secreto.
- **Write-back:** el `<select>` nativo (inmanejable con 95 vaults) se reemplazó por un
  combobox: input con placeholder «Buscar Key Vault…», lista filtrable (tope 50 con
  scroll), selección por click (`onMouseDown` con `preventDefault` para que el blur no
  cancele la selección), Escape y cierre por blur; al cerrar, el input vuelve a mostrar
  el vault elegido. Estado nuevo: `writeVaultQuery` + `vaultListOpen`; se conserva la
  derivación del valor por defecto (`writeVault || expanded || vaults[0]`).
- CSS: `.azure-combobox` (relative) + `.azure-combobox-list` (absolute, z-20,
  max-height 220 px, scroll). i18n EN: «Buscar Key Vault…».
- **Tests:** 1 nuevo (sugerencias del filtro + combobox de vault) y el de creación
  reescrito al combobox (change + click en la option) → 178/178. Trampa: los `<option>`
  del `<select>` de suscripción también tienen role=option ⇒ las queries del test
  acotan con `name: /test-/` y `/kv-/`.
- Docs: manuales ES/EN (bullets «Filtrar dentro de un vault» y «Agregar secretos»),
  PLAN-FASE-2 M7.

## 4. Hipótesis principal (descartada tal cual — ver §3.8/§3.9)

**El enrolado pide PRF durante `create()` (registro), que es el camino menos soportado; el `get()`
(autenticación) sí funcionaría.** Si se confirma, el arreglo es **reestructurar el enrolado** para
derivar la clave de envoltura durante un `get()`, no durante el `create()`.

**Pregunta abierta al usuario:** ¿qué es exactamente «lo demás» que sí funciona? ¿Un flujo de
login/desbloqueo con PRF en el mismo S25 / Google PM? Si es así, confirma que el proveedor sí da PRF
(en el `get()`) y que el problema es el timing del enrolado.

**Desenlace (2026-12-29): reformulada.** La primera medición (atribuida erróneamente a Google PM)
fue en realidad **Samsung Pass** (proveedor por defecto de la hoja del sistema): sin PRF en
ningún tiempo (§3.8). Al elegir **Google Password Manager** en «More options», **ambos tiempos
devuelven PRF** (32 bytes, verificado en servidor; §3.9). Por lo tanto: (a) la hipótesis de
timing create-vs-get no es la variable — GPM soporta los dos; (b) **no hace falta reestructurar
el enrolado**; (c) el fallo original de §2 se debe a que la ceremonia la atendió Samsung Pass,
que no expone hmac-secret.

## 5. Próximos pasos (al retomar)

1. **Confirmar la hipótesis** con una **página de diagnóstico** que haga `create()` y luego un `get()`
   inmediato con PRF sobre la misma credencial, mostrando cuál de los dos tiempos devuelve
   `results.first`. *(✅ Implementada 2026-12-28 y **ejecutada en hardware real 2026-12-29** —
   resultado en §3.8; commiteado en `4b1c2b8` y pusheado.)*
   - Mecánica: `passkey_diagnose_start` → `Mode::Diagnose` (timeout 600 s) → página en dos pasos:
     (1) `create()` con PRF, mostrando `prf.enabled` / `prf.results.first` / extensiones;
     (2) «Continuar al paso 2» → `get()` con PRF sobre la misma credencial → veredicto.
   - Verificación por servidor: `webauthn-rs` valida registro y aserción; el diagnóstico **no**
     escribe sidecar ni vault (la credencial queda solo en el proveedor del teléfono; se puede
     borrar después en passwords.google.com).
   - Rutas: `GET /` (página), `/diag.js`, `/diag.css`, `/state` (incluye `mode`), `POST /step`.
   - Evento `passkey-diagnose-done` (`verdict` + detalle por paso); la app muestra un toast.
   - UI: Ajustes → Seguridad → «Diagnosticar PRF…» (con test en `SettingsModal.test.tsx`).
   - ~~Pendiente (usuario): ejecutarlo en el S25 Ultra + Google PM~~ **Hecho (2026-12-29):**
     veredicto «Ningún tiempo devolvió PRF»; datos completos en §3.8.
   - ~~Si el `get()` devuelve PRF → reestructurar el enrolado~~ (descartado).
   - ~~**Rama tomada:** el `get()` también falló → Google PM / relay hybrid no da PRF; documentar la
     limitación (passkey+PRF exigiría una YubiKey o un proveedor con soporte).~~ **Corregido:** el
     fallo era Samsung Pass (proveedor por defecto de la hoja); con Google PM el PRF funciona en
     create() y get() (§3.9) → v1 viable, sin reestructurar.
2. **Prueba de referencia:** una **YubiKey 5 por USB** (conexión directa, sin relay, sin proveedor de
   teléfono) aisla si el código de Vaultix funciona con un autenticador PRF conocido.
3. Si se reestructura el enrolado: actualizar `passkey_server.rs` (flujo create+get), la página,
   comandos, tests, manuales ES/EN y ARQUITECTURA.

### Estado tras las mediciones §3.8/§3.9 (2026-12-29)

Google PM **sí** expone hmac-secret en create() y get() → **v1 es viable**; las opciones
«documentar limitación / YubiKey-only» y «passkey como segundo factor» quedan descartadas.
La limitación real: **Samsung Pass** (y probablemente otros proveedores sincronizados) no lo
expone, y es el **proveedor por defecto** de la hoja híbrida en One UI — de ahí el fallo
original. Próximos pasos:

1. ~~Validar el flujo real completo~~ ✅ **Hecho (2026-12-29, reportado por el usuario):**
   enrolado + desbloqueo con passkey exitosos eligiendo Google Password Manager en la hoja.
2. ~~UX de proveedor~~ ✅ **Hecho (2026-12-29, `cd26791`):** los mensajes de fallo PRF guían a
   elegir Google Password Manager o una llave con PRF, y mencionan que Samsung Pass no expone
   hmac-secret (página de ceremonia `passkey_page.js`, veredicto de diagnóstico y descripción de
   Ajustes → Seguridad, ES/EN). Reflejado en docs (2026-12-29): manuales ES/EN (guía de proveedor +
   «Diagnosticar PRF…» + nota de navegadores), ARQUITECTURA (comando `passkey_diagnose_start`, evento
   `passkey-diagnose-done`, módulo `passkey_server.rs`, 32 comandos, deuda conocida) y READMEs ES/EN
   (passkey real / YubiKey simulado). Verificación: badge check OK, `npm test` 146/146. Commiteado
   en `cb50532` y pusheado (gate de Sonar OK, sin omitir nada).
3. **Opcional — YubiKey (§5.2):** prueba de referencia con autenticador de hardware dedicado
   (conexión directa, sin proveedor de teléfono). *Aplazado (2026-12-29): el usuario no tiene
   YubiKey.*
4. ~~Commit~~ ✅ **Hecho y pusheado (2026-12-29):** `4b1c2b8` (diagnóstico) + `cd26791` (guía de
   proveedor) + `d9d98a1` (refactor S3776 que destrabó el gate de Sonar). Gate OK sin omitir
   nada. Decidido (2026-12-29): `docs/BITACORA.md` queda **local** (no se versiona).
5. ~~Xiaomi (pendiente de confirmar en dispositivo real)~~ ✅ **Medido (2026-12-29, §3.11):**
   «Diagnosticar PRF…» en Xiaomi (HyperOS) con proveedor Google → PRF de 32 bytes en create() y
   get(), flags sí/sí/sí, `rk: false` — mismo patrón que §3.9. **Confirmado: la variable es el
   proveedor, no la marca.** Único resto opcional: la ROM China (sin GMS) sigue sin medirse — no
   aplica al dispositivo del usuario.

### Estado tras la matriz de interop (2026-12-29)

Matriz **ejecutada y cerrada para KeePassXC** (12/13 ✅; escenario 5 con hallazgo TOTP
documentado — §3.12). Bug B1 corregido (`b5b5b0f`); fixtures + matriz cerrada en `8415c60`;
higiene documental previa en `4e331e4`. Gates completos en verde (fmt, clippy workspace
`-D warnings`, `cargo test --workspace`, `npm test` 146/146, typecheck).

1. ~~**Pendiente (usuario): push** de los 3 commits locales~~ ✅ **Hecho (2026-12-29):**
   `cb50532..8415c60` pusheado; gate de Sonar OK (análisis `1c8fefd1-0a30-47c1-ba83-9c9abe1cf125`),
   sin omitir nada.
2. **Pendiente (usuario): KeePassDX** en el dispositivo Android — marcar los ☐ de su columna en
   `docs/INTEROP-MATRIZ.md` (escenarios 2, 3, 4, 5, 7, 8, 9, 10, 12, 13). Bóvedas de prueba en
   `/tmp/opencode/interop/` (contraseña desechable `interop-2026-prueba`). Al terminar, mover M5
   a completada en `docs/PLAN-FASE-1.md`.
3. ~~**Mejora futura (fuera de Fase 1):** escribir el campo `otp` (`otpauth://`) además de
   `TOTP Seed` para que KeePassXC active TOTP (§3.12); valorar keyfile raw sobre hex (XC avisa
   «old key file format»).~~ ✅ **Hecho (2026-12-29, M2 de Fase 2): campo `otp` escrito
   bidireccionalmente (`2227662`); keyfile con auto-detección (`from_auto_keyfile`) + memoria
   por bóveda (`ac3da61`); el aviso de XC con keyfile hex es inherente al formato y queda
   documentado en manuales (recomendación: keyfile binario).**
4. **Fase 1:** push ✅ hecho; queda KeePassDX (o aceptar la verificación solo con KeePassXC) para
   cerrar M5 y la fase.
5. **Backlog (pedido del usuario, 2026-12-29):** menú contextual personalizado al clic derecho
   sobre las entradas (reemplazar el del webview) — registrado en `docs/PLAN-FASE-1.md` §10,
   Oleada 3; hito M6 del borrador de Fase 2.
6. **Plan de Fase 2 acordado (2026-12-29, commit `6057d0c`):** `docs/PLAN-FASE-2.md` — orden
   M2→M4→M3→M5→M6; YubiKey como segundo factor WebAuthn/PRF (fallback: passkeys del teléfono);
   release 0.2.0 después de las llaves; validación manual post-release en Mac/Windows reales
   (hardware del usuario o prestado; sin jobs de CI en esas plataformas por ahora). En ejecución
   hasta cerrar M1 (KeePassDX).
7. **Backlog (pedido del usuario, 2026-12-29):** integración con Azure Key Vault — registrada en
   `docs/PLAN-FASE-2.md` §7 (backlog vivo, sin milestone; alcance por definir: sync de bóveda vs
   secretos individuales, y método de autenticación).

## 6. Referencia técnica (para retomar rápido)

### Archivos clave

- `apps/desktop/src-tauri/src/passkey_server.rs` — servidor HTTP loopback (127.0.0.1, puerto aleatorio,
  token de un solo uso, chequeo de `Origin`; timeout 180 s para enrolar/desbloquear, 600 s para
  diagnóstico); orquesta `webauthn-rs` 0.6; sirve la página de ceremonia y la de diagnóstico
  (`Mode`); emite `passkey-enroll-done` / `passkey-unlock-done` / `passkey-diagnose-done`.
- `apps/desktop/src-tauri/src/passkey_page.{html,js,css}` — página de la ceremonia (CSP estricta
  `script-src/style-src 'self'`); convierte BufferSource, inyecta `prf.eval`, serializa la credencial y
  hace POST a `/finish`.
- `apps/desktop/src-tauri/src/passkey_diag_page.{html,js,css}` — página del diagnóstico PRF (mismo
  patrón de CSP estricta); dos pasos create/get con veredicto en español.
- `apps/desktop/src-tauri/src/commands.rs` — comandos `passkey_enroll_start / unlock_start /
  diagnose_start / cancel / list / revoke` (32 comandos en total).
- `crates/vaultix-core/src/passkey.rs` — `VaultSecret`, `PasskeySidecar`, `derive_kek` (HKDF-SHA256),
  `wrap_record` / `unwrap_record` (AES-256-GCM), `build_aad`.
- `apps/desktop/src/components/LockScreen.tsx` — método Passkey en la pantalla de bloqueo (desbloqueo
  real; YubiKey sigue simulado).
- `apps/desktop/src/components/SettingsModal.tsx` — sección «Passkeys de la bóveda» en Seguridad
  (listar / enrolar / quitar / «Diagnosticar PRF…»); test del botón en `SettingsModal.test.tsx`.
- `apps/desktop/src/App.tsx` — estado `vaultPath` / `passkeys`, waiter de eventos,   handlers
  `handlePasskeyUnlock / handleEnrollPasskey / handleDiagnosePasskey / handleRevokePasskey`.

### Formato del sidecar

- Ruta: `<ruta-del-vault>.vaultix` (p. ej. `personal.kdbx` → `personal.kdbx.vaultix`), junto al `.kdbx`.
- Contenido: `{ version, vaultUuid, salt (PRF, por bóveda), credentials: [{ credentialId, credential
  (Passkey serializado), wrapped (nonce || AES-GCM de VaultSecret) }] }`.
- AAD = `vaultix-passkey-v1:{vaultUuid}:{credentialId b64url-no-pad}`.
- KEK = HKDF-SHA256(salida PRF, salt, info=`vaultix-passkey-unwrap-v1`).
- `VaultSecret` = `{ password, keyfile }` (Zeroize).

### webauthn-rs 0.6 (hechos verificados)

- `WebauthnBuilder::new(rp_id, &Url)?.rp_name(..).allow_any_port(true).timeout(..)?.build()`.
- `start_passkey_registration(Uuid, &str, &str, Option<Vec<CredentialID>>) -> (CreationChallengeResponse, PasskeyRegistration)`.
- `finish_passkey_registration(&RegisterPublicKeyCredential, &PasskeyRegistration) -> Passkey`.
- `start_passkey_authentication(&[Passkey]) -> (RequestChallengeResponse, PasskeyAuthentication)`.
- `finish_passkey_authentication(&PublicKeyCredential, &PasskeyAuthentication) -> AuthenticationResult`.
- `Passkey` es `Serialize + Deserialize` (persistible). `CredentialID = Vec<u8>`.
- **Serialización:** `Creation/RequestChallengeResponse` → `{ publicKey: PublicKeyCredential*Options }`,
  camelCase; `challenge`, `user.id`, `*.id` en **base64url string** (la página convierte a BufferSource).
  `userHandle: null` deserializa a `None`.

### Verificación local

- Backend: `cargo fmt --all --check`, `cargo clippy --workspace --all-targets -- -D warnings`,
  `cargo test --workspace`.
- Frontend: `cd apps/desktop && npx vitest run`, `npm run typecheck`, `npm run build`,
  `node scripts/check-readme-badges.mjs` (desde la raíz del repo).
- Smoke: `bash /tmp/opencode/vaultix-tray-smoke.sh` → imprime `ALIVE` + conteo de panics.
- ⚠️ La página de ceremonia y la de diagnóstico van embebidas con `include_str!` →
  **requiere recompilar** (`cargo build -p vaultix-desktop`) y reiniciar la app para ver cambios
  en html/js/css.
- Crate scratch para formas: `/tmp/opencode/webauthn-shape` (verifica serialización/deserialización de
  webauthn-rs sin hardware).

### Convenciones del repo

- Commits en inglés imperativo, un tema por commit. Push solo tras verificación local completa.
- pre-push: escaneo de secretos + quality gate de SonarQube (`http://localhost:9000`, proyecto
  `vaultix`, umbral `new_violations: 0`). Omitir: `VAULTIX_SKIP_SONAR=1 git push`.
- **Nunca commitear** `.ignore` ni `graft/` (son del usuario, untracked).
- i18n: clave ES = texto en español inline; mapa EN en `apps/desktop/src/lib/strings.en.ts`.

### Limitaciones conocidas / no verificables en este host

- La ceremonia WebAuthn end-to-end **no** se puede probar aquí (no hay autenticador real con PRF ni
  navegador con authenticator). La verificación se limita a tests unitarios de cripto/formato, chequeos
  de compilación y smoke de rutas HTTP.
- La inyección de Auto-Type en Windows/macOS no es verificable end-to-end (los build scripts bloquean
  la cross-compilation).