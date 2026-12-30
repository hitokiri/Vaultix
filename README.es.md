<p align="center">
  <img src="assets/logo.svg" alt="Logo de Vaultix" width="88">
</p>

<h1 align="center">Vaultix</h1>

<p align="center">
  <strong>Tus secretos, todas tus formas.</strong><br>
  Gestor de secretos local-first, compatible con KDBX 4.1 y diseñado para que cada tipo de credencial se vea como lo que es.
</p>

<p align="center">
  <a href="https://www.rust-lang.org"><img src="https://img.shields.io/badge/stack-Rust%20%2B%20Tauri%202-1c1c1c?logo=rust&logoColor=white" alt="Stack: Rust + Tauri 2"></a>
  <img src="https://img.shields.io/badge/format-KDBX%204.1-4a90d9" alt="Formato: KDBX 4.1">
  <img src="https://img.shields.io/badge/platforms-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-555555" alt="Plataformas: Windows, macOS y Linux">
  <img src="https://img.shields.io/badge/interop-KeePassXC%20%C2%B7%20KeePassDX-3da639" alt="Interop: KeePassXC y KeePassDX">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-blue" alt="Licencia: GPL-3.0"></a>
</p>

<p align="center">
  <a href="README.md"><img src="https://img.shields.io/badge/ENGLISH-2f855a?style=for-the-badge" alt="Read in English"></a>
  <img src="https://img.shields.io/badge/ESPA%C3%91OL-4a5568?style=for-the-badge" alt="Español (versión actual)">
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
async, hasta 4 lanes de Argon2 en bóvedas nuevas, feedback de guardado en el editor). En una
segunda tanda: pantalla de Ajustes (General/Seguridad/Atajos/Gestión de entradas/Interfaz), copias de
seguridad rotativas, aviso de cambios externos del archivo, generador de contraseñas configurable,
re-derivación de parámetros KDF por bóveda, keychain del sistema para recordar la contraseña,
bloqueo por inactividad y al bloquear la sesión (Linux), sugerencias de autocompletado,
papelera del sistema para los archivos de bóveda y persistencia de las plantillas del
diseñador, y documentación formal (`docs/MANUAL-USUARIO.md`, `docs/MANUAL-USUARIO-EN.md`,
`docs/ARQUITECTURA.md`) con 16 capturas en `docs/img/` (ES/EN) que también se renderizan dentro
del visor de documentación de la app.

- `cargo test --workspace` → verde (core + app Tauri).
- `npm test` → 206 tests de UI pasan (jsdom, con mocks de Tauri como fixtures).
- `npx playwright test` → 16 flujos end-to-end pasan (mock IPC, Chromium headless).
- `npm run typecheck` y `npm run build` → pasan.
- Apertura y creación de bóvedas reales con contraseña maestra y keyfile (raw/hex).
- CRUD de entradas real: crear, editar, eliminar, favoritos y etiquetas con auto-guardado.
- Plantillas dinámicas con campos protegidos, passkeys (`KPEX_PASSKEY_*`), TOTP y campos
  personalizados; mapeo a claves estándar de KeePass para interop.
- El desbloqueo con passkey del teléfono es **real** (WebAuthn + PRF, validado end-to-end); el de YubiKey sigue **simulado en la UI** (fase posterior).
- Las plantillas personalizadas del diseñador se persisten en el directorio de
  configuración del sistema (`custom_templates.json`).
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
- Árbol de carpetas anidado con contadores, arrastrar y soltar para mover entradas entre
  carpetas y papelera del sistema con restauración; las etiquetas se filtran con un clic y se
  renombran o eliminan en masa desde su menú contextual.
- Opciones de inicio: instancia única, arranque con el sistema, reabrir la última bóveda y
  umbral de aviso de vencimiento; el comportamiento de la ventana (minimizar en vez de salir,
  ocultar a la bandeja al minimizar) es configurable en Ajustes.
- Plantilla Wi-Fi con código QR `WIFI:` y conexión automática de la red (nmcli/netsh/CoreWLAN).
- Integración opcional con **Azure Key Vault** a través de Azure CLI: explorar los vaults y
  los secretos a los que se tiene acceso, importarlos como entradas de tipo API key y
  escribir secretos de vuelta; la sesión la gestiona `az login` y Vaultix nunca guarda
  credenciales de Azure.
- Login con contraseña maestra, keyfile opcional (raw/hex) y desbloqueo con passkey del teléfono real (WebAuthn PRF); YubiKey simulado.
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
docs/                       Plan de Fase 1, matriz de interop, manual de usuario (ES/EN) y arquitectura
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
- **Passkey del teléfono:** WebAuthn con passkey del sistema y extensión PRF para derivar una clave que desenvuelve la credencial del vault. Usa transporte híbrido (QR + Bluetooth + internet); no funciona por LAN pura. Requiere un proveedor compatible con PRF: Google Password Manager la expone; Samsung Pass no.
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

1. Reemplazar el mock de YubiKey por su flujo nativo (Fase 2); el de passkey del teléfono ya es real.
2. Implementar sync y extensión de navegador (Fase 3+).
3. Añadir campos binarios/adjuntos y más formatos de importación/exportación (Fase 3+).

## Licencia

Vaultix se distribuye bajo **GPL-3.0**. Ver [LICENSE](LICENSE).
