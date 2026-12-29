# Plan — Fase 2: llaves de hardware, cierre de interoperabilidad y release público

> **Estado: acordado (2026-12-29).** Alcance, orden de hitos y las cuatro decisiones de §5
> resueltas con el usuario. La Fase 2 no arranca hasta cerrar la Fase 1 (M1: KeePassDX) o una
> decisión explícita de cerrarla solo con la verificación de KeePassXC.

## 1. Punto de partida

La Fase 1 dejó: core Rust con round-trip KDBX real (4.1 estricto, upgrade desde 4.0), puente
Tauri con 18+ comandos, keyfile, CRUD de entradas sobre el modelo dinámico, pantalla de
Ajustes (4 pestañas), backups rotativos, SSH agent v1 (ed25519 sin cifrar, unix), passkeys
reales (WebAuthn PRF del teléfono, validado end-to-end con Google Password Manager), bloqueo
por inactividad y por sesión del sistema en las tres plataformas, i18n ES/EN, tema claro/oscuro,
CI (Rust / frontend / security) y workflow de release por tag `v*` con updater firmado.

La materia prima de esta fase son las deudas documentadas en `docs/ARQUITECTURA.md` §10 y los
diferidos registrados en `docs/PLAN-FASE-1.md` §10 y `docs/BITACORA.md`:

- YubiKey **simulada en la UI** (asignada explícitamente a Fase 2 en ARQUITECTURA §10).
- `LocalChallenge` del crate `keepass` incompatible con KeePassXC (adaptador propio asignado a
  Fase 2; el trait `KeySource` ya está listo).
- Recarga automática tras cambios externos: hoy solo hay aviso (diferida de la Oleada 2).
- SSH agent v1 limitada: RSA/ECDSA y claves con passphrase diferidas.
- Hallazgos de interop (`docs/BITACORA.md` §3.12): KeePassXC no activa TOTP desde un
  `TOTP Seed` aislado (necesita el campo `otp` / `TimeOtp-*`); keyfile hex dispara el aviso
  «old key file format» en KeePassXC.
- El FFI de bloqueo por sesión de macOS/Windows solo se validó con `cargo check` cross-target.
- CI solo corre en ubuntu; no hay pruebas automatizadas en macOS/Windows.
- Backlog vivo: menú contextual personalizado al clic derecho (Oleada 3).

## 2. Objetivo de la Fase 2

Convertir Vaultix de «cliente KDBX real con interoperabilidad verificada» en **gestor usable a
diario con llaves de hardware**: YubiKey real, interoperabilidad completa con KeePassXC/KeePassDX
(TOTP y keyfile sin avisos), recarga automática tras cambios externos y un **release público
0.2.0** verificado en las tres plataformas reales.

## 3. Milestones propuestos

Orden de ejecución **decidido (2026-12-29): M2 → M4 → M3 → M5 → M6** (M1 es prerrequisito de
Fase 1). Los números de milestone quedan estables; no renumerar.

### M1 — Cierre de la Fase 1 (prerrequisito, no cuenta como trabajo de Fase 2)

- [ ] KeePassDX en Android: marcar los escenarios 2, 3, 4, 5, 7, 8, 9, 10, 12, 13 de
  `docs/INTEROP-MATRIZ.md` con las bóvedas desechables de `/tmp/opencode/interop/`.
- [ ] Mover M5 a completada en `docs/PLAN-FASE-1.md` (o decisión explícita de cerrar solo con
  KeePassXC).

### M2 — Cierre de interoperabilidad (parity KeePassXC)

- [x] Campo `otp` (`otpauth://totp/…?secret=…`) escrito en ambos sentidos además de `TOTP Seed`,
  para que KeePassXC active TOTP automáticamente (hallazgo §3.12 de la BITACORA).
  **Implementado (2026-12-29): `vaultMapping.ts` escribe el campo protegido `otp` junto a
  `TOTP Seed`, conserva URIs otpauth existentes y acepta entradas con solo `otp`; espejo en
  `interop_fixture.rs`. Pendiente la verificación GUI con KeePassXC (escenario 5).**
- [x] Keyfile en formato raw/binario en vez de hex (elimina el aviso «old key file format» de
  KeePassXC), manteniendo lectura del formato hex actual. **Implementado (2026-12-29):
  `MasterKey::from_auto_keyfile` detecta el formato (hex válido → decodifica; si no → bytes
  crudos) y el selector de LockScreen trae «Auto-detectar» como default con memoria por
  bóveda (`lib/keyfileFormats.ts`, localStorage `vaultix.keyfileFormats`); raw y hex
  explícitos siguen disponibles. El aviso de KeePassXC es inherente al keyfile hex y se
  documenta en los manuales (recomendación: keyfile binario).**
- [x] Adaptador propio para `LocalChallenge` del crate `keepass` (compatibilidad KeePassXC),
  usando el trait `KeySource` ya existente. **Cerrado sin código (investigación 2026-12-29):
  KeePassXC 2.8 solo hace challenge-response en KDBX3 (sin `challengeMasterSeed` en
  `Kdbx4Reader/Writer.cpp`) y Vaultix es KDBX 4.1 exclusivo → no hay objetivo de interop; la
  YubiKey se atiende en M3 vía WebAuthn/PRF.**
- [x] SSH agent v2: claves RSA/ECDSA y claves ed25519 con passphrase (prompt en la UI).
  **Implementado (2026-12-29): `ssh_agent.rs` v2 usa el crate `ssh-key` (ed25519, RSA y ECDSA;
  descifrado con passphrase vía `ssh_agent_start`); Ajustes trae un campo de passphrase
  opcional al iniciar el agente; `ring` eliminado como dependencia directa.**

### M3 — Llaves de hardware: YubiKey real

- [ ] Reemplazar la simulación de YubiKey por un flujo real de dispositivo FIDO2 (inscripción y
  uso), con la passkey del teléfono como fallback ya existente.
- [ ] Matriz de hardware verificada en dispositivo real (YubiKey 5 + teléfono).
- **Papel decidido (2026-12-29): segundo factor WebAuthn/PRF** — la llave de hardware desbloquea
  o confirma sin contraseña en disco, reutilizando la infraestructura PRF ya real (passkeys del
  teléfono como fallback). No es challenge-response al abrir ni solo firma.
- **Avance software (2026-12-29):** la pestaña YubiKey del bloqueo reutiliza la ceremonia
  WebAuthn/PRF existente (webauthn-rs sin restricción de `authenticator_attachment`; la página
  evalúa PRF en `create()` y `get()`); copy del panel, i18n y tests actualizados. Falta la
  verificación con YubiKey 5 física.

### M4 — Sesión y persistencia: recarga automática

- [x] Recarga automática del `.kdbx` cuando cambia externamente (hoy solo aviso): re-abrir el
  archivo con la llave ya derivada sin volver a pedir contraseña, preservando selección y estado
  del editor (o descartando borradores con aviso explícito). **Implementado (2026-12-29):
  `Vault::reopen` relee el archivo con la llave ya derivada (sin KDF ni contraseña); comando
  `vault_reload` con guarda de cambios sin guardar; la UI recarga y conserva la selección, y
  pospone la recarga (con aviso) si hay cambios sin guardar o una edición en curso.**

### M5 — Release 0.2.0 y verificación en SO reales

- [ ] Release público `v0.2.0` con los artefactos firmados del updater (el workflow `release.yml`
  ya existe; falta correrlo de verdad y publicar).
- [ ] **Después del release:** validación manual del FFI de bloqueo por sesión y del build en
  macOS y Windows reales (hoy solo cross-check), con hardware del usuario o prestado (decisión
  2026-12-29: esperar acceso / pedir a alguien que pruebe). Jobs de CI en macOS/Windows quedan
  descartados por ahora; reevaluar si la validación manual revela huecos.

### M6 — UX: menú contextual personalizado

- [x] Menú al clic derecho sobre las entradas (copiar usuario, copiar contraseña, favorito,
  editar, eliminar) en lugar del menú del webview (backlog Oleada 3 de la Fase 1).
  **Implementado (2026-12-29): componente `EntryContextMenu` (role=menu; cierra con Escape
  o clic fuera); la edición pasó a ser controlada desde App (`editing` en `EntryDetail`)
  para poder abrirla desde el menú; copiar reutiliza `handleCopy` y eliminar el
  `ConfirmDialog` existente.**

## 4. Fuera de alcance salvo decisión explícita posterior

- Extensión de navegador, sync LAN/la nube y las pestañas Integration / Server-Service de KeePassXC.
- Custom data binario y adjuntos: el crate `keepass` solo expone `Value<String>` (Fase 3+ según
  ARQUITECTURA §10).
- Caché de llave derivada para el KDF (limitación del crate `keepass`: re-deriva en cada
  open/save). Solo se evalúa si M4/M5 revelan dolor real de rendimiento.

## 5. Preguntas abiertas (resolver antes de ejecutar)

1. ~~**Orden:** ¿M2 (interop, barato y cierra la matriz) antes que M3 (YubiKey, caro y con
   decisión de diseño)?~~ ✅ **Decidido (2026-12-29): M2 → M4 → M3 → M5 → M6.**
2. ~~**Papel de la YubiKey (§3 M3)**~~ ✅ **Decidido (2026-12-29): segundo factor WebAuthn/PRF.**
3. ~~**Release 0.2.0**~~ ✅ **Decidido (2026-12-29): después de las llaves de hardware, según el
   orden aprobado.**
4. ~~**Pruebas macOS/Windows**~~ ✅ **Decidido (2026-12-29): validación manual post-release en
   hardware real (acceso del usuario o prestado); sin jobs de CI en esas plataformas por ahora.**

## 6. Verificación y gates

Los mismos que la Fase 1 (`cargo fmt --all --check`, `cargo clippy --workspace --all-targets --
-D warnings`, `cargo test --workspace`, `npm test`, `npm run typecheck`, badge check de READMEs
en CI), más:

- Matriz de hardware por milestone (dispositivo real, como la matriz de interop de la Fase 1).
- Cada milestone cierra con gates verdes y commit propio; el push pasa por el gate de SonarQube
  del pre-push.

## 7. Backlog vivo — candidatos a fases futuras (sin milestone asignado)

- [ ] **Integración con Azure Key Vault** (pedido del usuario, 2026-12-29): conectar Vaultix con
  los KV de Azure. Alcance por definir antes de asignar milestone: ¿sync/backup de la bóveda
  `.kdbx` dentro de un KV? ¿lectura/escritura de secretos individuales? ¿autenticación
  (managed identity / service principal)? Restricciones conocidas: el crate `keepass` solo
  expone `Value<String>` (sin binarios) y la app es local-first sin dependencias de nube —
  cualquier integración debe ser opt-in y no romper el modo offline.