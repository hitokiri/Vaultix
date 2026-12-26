<p align="center">
  <img src="assets/logo.svg" alt="Logo de Vaultix" width="88">
</p>

<h1 align="center">Vaultix</h1>

<p align="center">
  <strong>Tus secretos, todas tus formas.</strong><br>
  Gestor de secretos local-first, compatible con KDBX 4.1 y diseñado para que cada tipo de credencial se vea como lo que es.
</p>

<p align="center">
  <img src="assets/banner.svg" alt="Vaultix — Tus secretos, todas tus formas." width="100%">
</p>

## Qué es Vaultix

Vaultix es un gestor de secretos desktop-first que usa **KDBX 4.1** como formato de almacenamiento y una interfaz dinámica basada en plantillas. En lugar de forzar todas las entradas a una ficha genérica de usuario y contraseña, muestra tarjetas, certificados, passkeys, claves SSH, API keys, notas protegidas y campos personalizados con la presentación que corresponde a cada tipo.

El objetivo es mantener la compatibilidad con el ecosistema KeePass —KeePassXC, KeePassDX y KDBX— y aportar una experiencia más clara para credenciales modernas, con sync entre dispositivos, extensión de navegador y desbloqueo con YubiKey o passkey del teléfono.

## Estado actual: Fase 1 completada

El repositorio contiene la **app desktop real** (Tauri 2 + Rust) sobre archivos **KDBX 4.1**
reales, más los spikes técnicos y el prototipo UI original. Milestones completadas: core Rust
con round-trip real, apertura/creación/guardado desde la UI, keyfile hexadecimal + robustez de
clave, CRUD de entradas sobre el modelo dinámico, QR Wi-Fi con auto-conexión y bóvedas
recientes. Cerrada: empaquetado verificado; la verificación manual de interop se omitió por decisión (`docs/INTEROP-MATRIZ.md`). El backlog de fases posteriores (ajustes avanzados estilo KeePassXC, Fase 2/3) vive en `docs/PLAN-FASE-1.md` §10.

Trabajo completado después del cierre (ver `docs/PLAN-FASE-1.md` §11): i18n ES/EN con detección
del idioma del sistema y tema claro/oscuro, auto-detección de plantilla por campos característicos,
correcciones del tema oscuro en formularios y una pasada de performance (KDF fuera de los workers
async, hasta 4 lanes de Argon2 en bóvedas nuevas, feedback de guardado en el editor).

- `cargo test --workspace` → verde (core + app Tauri).
- `npm test` → 52 tests de UI pasan (jsdom, con mocks de Tauri como fixtures).
- `npm run typecheck` y `npm run build` → pasan.
- Apertura y creación de bóvedas reales con contraseña maestra y keyfile (raw/hex).
- CRUD de entradas real: crear, editar, eliminar, favoritos y etiquetas con auto-guardado.
- Plantillas dinámicas con campos protegidos, passkeys (`KPEX_PASSKEY_*`), TOTP y campos
  personalizados; mapeo a claves estándar de KeePass para interop.
- El desbloqueo con YubiKey y passkey del teléfono sigue **simulado en la UI** (fase posterior).
- Las plantillas personalizadas del diseñador son solo en memoria (persistencia futura).
- Los mocks de datos quedan únicamente como fixtures de tests.

### Funcionalidades de la app

- Bóveda real KDBX 4.1 (AES-256 + Argon2id) con diálogo nativo de archivos, recientes y
  creación de archivos nuevos desde la pantalla de bloqueo.
- Detalle dinámico por plantilla con secciones, campos custom, enmascarado de secretos,
  revelado, copiado, TOTP, enlaces externos y avisos de vencimiento.
- Vistas especiales para tarjeta, certificado, passkey y nota cifrada.
- Editor completo: título, campos de plantilla, generador de secretos, alta/baja/reordenamiento
  de campos personalizados, guardado y eliminación con confirmación — todo persiste en el archivo.
- Creación de entradas desde el selector de plantillas y diseñador de plantillas personalizadas.
- Sidebar con categorías, favoritos, etiquetas y contadores; búsqueda por título, etiquetas y
  campos no sensibles; atajo `⌘K` / `Ctrl+K`.
- Plantilla Wi-Fi con código QR `WIFI:` y conexión automática de la red (nmcli/netsh/CoreWLAN).
- Login con contraseña maestra y keyfile opcional (raw/hex); YubiKey y passkey simulados.
- UI responsive con i18n ES/EN (detección del idioma del sistema + toggle manual) y tema
  claro/oscuro persistido, aplicados a toda la app incluida la pantalla de bloqueo.
- Auto-detección de plantilla por campos característicos (SSID, BSSID, passkey, etc.): re-infiere
  la plantilla de registros existentes al cargarlos y cambia en vivo al agregar campos
  personalizados en el editor.
- Guardado con feedback explícito (botón deshabilitado "Guardando cambios"); el KDF y el parseo
  del KDBX corren en el blocking pool y las bóvedas nuevas usan hasta 4 lanes de Argon2.

## Stack

- **UI:** React 19 + TypeScript + Vite 5.
- **Desktop:** Tauri 2 (Rust) con diálogos y filesystem nativos.
- **Core:** crate `vaultix-core` (KDBX 4.1, AES-256, Argon2id) sobre el crate `keepass`.
- **Formato:** KDBX 4.1, AES-256 y Argon2id.
- **Tests:** Vitest + Testing Library + jsdom (UI) y `cargo test` (Rust).
- **Iconos:** `lucide-react`.
- **Spikes:** Rust (`keepass`, `hmac`, `sha1`, `sha2`).

## Cómo ejecutar

Requisitos: Node.js 22+, npm 10+, Rust estable y las dependencias de Tauri 2 para tu
plataforma (en Linux: `webkit2gtk-4.1`, `libgtk-3`, `libxdo`; ver
[guía de Tauri](https://v2.tauri.app/start/prerequisites/)).

```bash
npm install
npm run tauri dev -w @vaultix/desktop   # o: npm run tauri dev
```

La app se abre como ventana de escritorio con diálogos nativos de archivos.

```bash
cargo test --workspace   # core + app Rust
npm test                 # UI (jsdom)
npm run typecheck
npm run build            # frontend + binario Rust
```

### Empaquetado

```bash
npm run tauri build      # artefactos por plataforma
```

- **Linux:** AppImage únicamente — es el formato que reutiliza el auto-update de Tauri. `deb`/`rpm`/`pacman` están excluidos de `bundle.targets` a propósito: las instalaciones gestionadas por dpkg/rpm/pacman quedan fuera del updater y crearían dos caminos de instalación que pelean entre sí.
- **Windows:** MSI y NSIS (requiere correr en Windows); ambos son compatibles con el updater.
- **macOS:** `.app`, DMG (instalación manual) y `tar.gz` firmado para el updater (requiere correr en macOS).

El auto-update (fase posterior) usará `tauri-plugin-updater`: en Linux reutiliza el AppImage
(`bundle.createUpdaterArtifacts` + firmas con clave privada); en macOS el `tar.gz` del bundle.

**Compatibilidad del AppImage en Linux (verificado en Ubuntu 24.04.5 LTS):**
- Se compila sobre Ubuntu 24.04 (glibc 2.39) → funciona en Ubuntu 24.04 y posteriores.
- Dependencias del host: `libwebkit2gtk-4.1-0` (el WebView del sistema no se embarca) y `libfuse2t64` (el runtime del AppImage monta vía FUSE; en Ubuntu 22.04 el paquete equivalente era `libfuse2`).
- Alternativa sin fuse instalado: `./Vaultix_0.1.0_amd64.AppImage --appimage-extract-and-run`.

## Estructura del repositorio

```text
apps/desktop/               App Tauri (React + TypeScript + Vite)
  src/components/           Login, sidebar, lista, detalle, editor, modales
  src/data/                 Plantillas, bóveda mock (fixtures de tests) y archivos KDBX mock
  src/lib/                  Puente Tauri, mapeo KDBX↔UI, formateo, TOTP, IDs y secretos
  src-tauri/                Backend Rust: comandos Tauri, mapping, WiFi, recientes, bundle
crates/vaultix-core/        Core KDBX 4.1: apertura/creación/guardado, keyfiles, errores
docs/                       Plan de Fase 1 y matriz de verificación de interop
assets/                     Logo y banner para el README
spikes/kdbx-roundtrip/      Round-trip KDBX 4.1 con el crate keepass
spikes/yubikey-mock/        Algoritmo challenge-response compatible con KeePassXC
spikes/webauthn-prf/        Diseño de passkey con WebAuthn PRF
spikes/browser-extension/   Compatibilidad con KeePassXC-Browser
spikes/sync-conflict/       Política de conflictos y merge
```

## Compatibilidad KDBX y decisiones técnicas

- **KDBX 4.1 obligatorio.** El spike `kdbx-roundtrip` verifica round-trip de campos custom, campos protegidos, tags, custom data y meta custom data.
- **YubiKey:** se porta el algoritmo de KeePassXC, no KeeChallenge. El challenge es el seed del KDF; la respuesta HMAC-SHA1 se calcula con padding PKCS#7 a 64 bytes. El crate `keepass` 0.18.9 no es compatible con KeePassXC en su implementación `LocalChallenge`, por lo que Vaultix necesitará un adaptador propio o un parche.
- **Passkey del teléfono:** WebAuthn con passkey del sistema y extensión PRF para derivar una clave que desenvuelve la credencial del vault. Usa transporte híbrido (QR + Bluetooth + internet); no funciona por LAN pura.
- **Passkeys de sitios/apps:** formato KDBX `KPEX_PASSKEY_*`, compatible con KeePassXC y KeePassDX 4.2+.
- **Sync:** proveedores de nube y LAN, con copia de conflicto antes de mergear. Nunca last-writer-wins silencioso.
- **Extensión de navegador:** compatible con el protocolo de KeePassXC-Browser.

## Spikes técnicos

| Spike | Estado | Resultado |
| --- | --- | --- |
| [KDBX round-trip](spikes/kdbx-roundtrip/README.md) | Completo | 3 tests; campos custom y protegidos preservados. |
| [YubiKey mock](spikes/yubikey-mock/README.md) | Completo | 5 tests; vectores HMAC y composite key documentados. |
| [WebAuthn PRF](spikes/webauthn-prf/README.md) | Diseño | Flujo híbrido, RP ID y derivación de clave. |
| [Extensión de navegador](spikes/browser-extension/README.md) | Diseño | Compatibilidad con mensajes de KeePassXC-Browser. |
| [Conflictos de sync](spikes/sync-conflict/README.md) | Diseño | Política de detección, copia y merge por entrada. |

## Próximos pasos

1. Ejecutar el backlog de la Fase 2 (`docs/PLAN-FASE-1.md` §10): bloqueo por inactividad, KDF ajustable por bóveda, keychain del sistema y SSH agent.
2. Persistir las plantillas personalizadas del diseñador (hoy solo en memoria).
3. Reemplazar los mocks de YubiKey y passkey por flujos nativos (Fase 2).
4. Implementar sync y extensión de navegador (Fase 3+).
5. Añadir importación/exportación y campos binarios/adjuntos.
6. Completar documentación de arquitectura y seguridad en `docs/`.

## Licencia

Vaultix se distribuye bajo **GPL-3.0**. Ver [LICENSE](LICENSE).
