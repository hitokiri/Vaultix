# Plan — Fase 2: llaves de hardware, cierre de interoperabilidad y release público

> **Estado: acordado (2026-12-29).** Alcance, orden de hitos y las cuatro decisiones de §5
> resueltas con el usuario. La Fase 1 quedó cerrada el 2026-12-29 con decisión explícita:
> solo verificación de KeePassXC (12/13 escenarios); KeePassDX queda como verificación
> opcional del usuario y no bloquea la Fase 2.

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

- [ ] KeePassDX en Android (opcional, ya no bloquea): marcar los escenarios 2, 3, 4, 5, 7, 8,
  9, 10, 12, 13 de `docs/INTEROP-MATRIZ.md` con las bóvedas desechables de
  `/tmp/opencode/interop/` cuando el usuario tenga el dispositivo a mano.
- [x] Mover M5 a completada en `docs/PLAN-FASE-1.md`. **Hecho (2026-12-29): decisión
  explícita de cerrar la Fase 1 solo con la verificación de KeePassXC (12/13 escenarios);
  M5 marcada como completada.**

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

### M7 — Integración con Azure Key Vault (opcional, agregado 2026-12-29)

Alcance acordado con el usuario (2026-12-29): integración vía **Azure CLI (`az`)** — la
sesión la gestiona `az login` (interactivo, navegador); Vaultix no guarda credenciales de
Azure. Alternativa descartada tras evaluarla: implementar OAuth device-code + REST de
Key Vault en Rust (más código, más fallos posibles y exige una app registrada en Entra ID;
`az` ya resuelve sesión, RBAC y JSON). Medido en el host del usuario: 7 suscripciones,
102 vaults en 3 de ellas (la default tiene 0 → el selector de suscripción es imprescindible).

- [x] Panel de estado: detección de `az` (con guía de instalación) y de sesión
  (`az account show`); botón «Iniciar sesión en Azure» (`az login` bloquea hasta que el
  navegador termina).
- [x] Selector de suscripción (`az account list`) y listado de Key Vaults accesibles
  (`az keyvault list --subscription`) con sus secretos (`az keyvault secret list`; no se
  leen valores salvo al importar).
- [x] Importación: uno por uno, todos por vault o todos por todos los vaults (secuencial,
  con progreso y cancelación; los secretos deshabilitados se saltan). Cada secreto crea
  una entrada `api-key` (título = nombre del secreto, `secret` = valor protegido,
  `service` = vault, tag `azure`).
- [x] Escritura (write-back): (`az keyvault secret set --file` con temporal 0600 — el
  valor nunca pasa por argv); los errores de permisos se muestran tal cual los devuelve
  Azure. El formulario original vivía en la pestaña Azure («Agregar un secreto a un Key
  Vault»); **movido al formulario de edición `azkv` (pedidos del usuario, 2026-12-29):**
  la sección «Azure Key Vault» del modo edición reúne suscripción, buscador de vault y
  «Subir a Azure Key Vault», reutilizando los campos kvVault/kvValue/kvTags de la propia
  entrada para no repetir campos en la interfaz.
- [x] Aviso en la UI de que la sesión la gestiona `az` y de que la integración es opcional
  (no afecta el modo sin conexión).
- [x] Tests: parseo en Rust con fixtures de la forma real del JSON de `az` 2.94 + e2e de
  solo lectura opt-in (`VAULTIX_AZURE_E2E=1`); 6 tests de `AzurePanel` con Tauri mockeado.
- [x] Buscador de vaults y secretos (pedido del usuario, 2026-12-29): filtro instantáneo
  por nombre + búsqueda profunda en todos los vaults con caché, progreso y cancelación.
- [x] Filtro local dentro del vault expandido («Filtrar secretos cargados…») con
  contador mostrados/total (pedido del usuario, 2026-12-29).
- [x] Sugerencias (autocomplete) en el filtro de secretos cargados y en el selector de
  vault del write-back, reemplazado por combobox (pedido del usuario, 2026-12-29).
- [x] «Cambiar cuenta»: cierra la sesión con `az logout` desde la pestaña para iniciar
  con otra cuenta (pedido del usuario, 2026-12-29).
- [x] Plantilla `azkv` (17ª built-in): la importación trae valor, vault de origen,
  identificador, content type, **tags del KV** (campo + tags de la entrada) y fechas de
  Azure —creado/actualizado/activo desde/expira (pedido del usuario, 2026-12-29).
- [x] Actualizar secretos ya importados: badge «importado» + «Actualizar en la app»;
  «Importar todos» actualiza en vez de duplicar (pedido del usuario, 2026-12-29).
- [x] Saneo de entradas viejas (capturas desktop+mobile del usuario, 2026-12-30): los
  `kvTags` persistidos antes del fix todavía traían `file-encoding: utf-8` (visible en
  desktop y en KeePassDX/mobile, que leen el KDBX directo). Ahora `handleSaveEntry`
  quita esa línea vía `stripFileEncodingTags` (lib/format.ts) y la comparación del pull
  deja de filtrar el lado local, así una entrada vieja se marca como distinta y el pull
  la sanea al guardar.
- [x] `file-encoding` fuera del ciclo de vida (reporte del usuario, 2026-12-29): el CLI
  `az` stampa `file-encoding=utf-8` en todo `secret set --file` de forma incondicional
  (`_validators.py`: `tags.update({'file-encoding': encoding})`), sin flag para evitarlo.
  Vaultix ahora la elimina automáticamente tras escribir (un `set-attributes` best-effort
  con las tags de la entrada; mapa vacío ⇒ `--tags ""` limpia todo) y la ignora al
  comparar (pull), fusionar (merge de tags-only) y formatear (`formatAzureTags`), para
  que no quede en los secretos ni ensucie las comparaciones.
- [x] Fixes de tags en la escritura (reporte del usuario, 2026-12-29): (1) `az` parsea
  `--tags` como lista de argumentos (`nargs='*'`, un `key=value` por argumento); antes se
  pasaban todos unidos por espacios en un solo argumento y az los tomaba como UN tag con
  valor basura — ahora cada par va como argumento propio. (2) Si el valor no cambió y solo
  cambiaron las tags, no se crea versión nueva: se fusionan las tags locales con las de la
  cloud y se actualizan en la versión actual con el comando nuevo `azure_secret_set_attributes`
  (`az keyvault secret set-attributes`, PATCH a la última versión); si todo coincide, aviso
  de «ya sincronizado».
- [x] Comparación y actualización desde la cloud (pedido del usuario, 2026-12-29): botón
  «Comparar y actualizar desde Azure» en el formulario de edición `azkv`; compara valor,
  tags, content type, identificador y fechas con `azure_secret_get` y, si difieren,
  sobrescribe el borrador con lo que hay en la cloud (la cloud es la fuente de verdad).
- [x] Relleno post-subida (pedido del usuario, 2026-12-29): tras un `secret set` exitoso se
  vuelve a leer el secreto (`azure_secret_get`) y se rellenan en el borrador Identificador,
  Content type, fechas y Tags (incluye `file-encoding`); el botón de copiar del valor
  también existe en el formulario de edición.
- [x] Selectores de suscripción y buscador de Key Vault en el formulario de edición `azkv`
  (pedido del usuario, 2026-12-29): igual que en la importación, escriben el campo
  `kvVault` de la entrada para no repetir campos de destino en la interfaz.
- [x] Etiquetas en el write-back (pedido del usuario, 2026-12-29): campo **Tags de la
  entrada** (`kvTags`, pares nombre: valor, uno por línea), enviados con `--tags` (pares
  `k=v` separados por espacios; sin espacios permitidos en nombre ni valor).
  El CLI `az` agrega solo la etiqueta `file-encoding` (utf-8 por defecto) en todo
  `secret set --file` (`_validators.py:128`), independiente de Vaultix.
- [ ] **Pendiente (usuario):** verificación real en su host con vaults propios (leer valores
  y escribir secretos no se ejecutó aquí para no tocar KV reales).

### M8 — Carpetas KDBX (grupos) (pedido del usuario, 2026-12-30)

El archivo KDBX del usuario tiene carpetas (creadas en KeePassDX) que Vaultix no
mostraba. Alcance confirmado con el usuario: ver + filtrar + crear + mover entradas,
con árbol anidado en el sidebar.

- [x] Rust: comandos `groups_list` y `group_create`; `RpcEntry.groupId` y
  `EntryWrite.group` (mover con `EntryMut::move_to`); `entry_create` crea en el
  contenedor pedido; `walk_groups` aplana el árbol en pre-orden con `parent`.
- [x] Sidebar: árbol anidado con contadores por carpeta, selección/deselección de
  carpeta como filtro, y creación en línea con «Nueva carpeta» (la nueva se crea
  dentro de la carpeta seleccionada, permitiendo anidar).
- [x] Formulario de entrada: selector «Carpeta» (Raíz + árbol indentado) ligado a
  `draft.groupId`, persistido vía `entryToWrites.group`.
- [x] Las entradas nuevas se crean dentro de la carpeta seleccionada.
- [x] Tests: Rust (`lista_grupos_en_árbol_plano_y_asigna_grupo_a_las_entradas`),
  `Sidebar.test.tsx` (árbol, contadores, selección, creación con Enter y con nombre
  vacío), prueba de carpeta en `EntryEdit.test.tsx` y `vaultMapping.test.ts`.
- [x] Menú contextual de carpetas (capturas del usuario de KeePassXC/KeePassDX,
  2026-12-30): clic derecho en una carpeta del sidebar con **Nueva subcarpeta**,
  **Renombrar**, **Clonar**, **Eliminar** y **Vaciar papelera** (en la papelera);
  comandos Rust `group_rename`, `group_delete` (borra con su contenido) y
  `group_clone` (copia recursiva de nombre, subcarpetas, entradas y tags, con test
  propio); editor en línea de carpetas controlado desde App (crear/renombrar) y
  confirmación al eliminar. Fuera de alcance: «Download All Favicons» (Vaultix no
  gestiona favicones) y el menú móvil Sort/Save/Merge/Reload (Vaultix guarda solo y
  recarga cambios externos por el watcher).

### M9 — Papelera de reciclaje KDBX (pedido del usuario, 2026-12-30)

El usuario notó que sus otras apps (KeePassXC desktop y KeePassDX móvil) muestran una
«Recycle bin» y pidió revisar cómo la implementan en su código original. Alcance
confirmado: completo como KeePass, con restauración a la carpeta original cuando se
conoce. Hallazgos del código original: la papelera es un grupo normal de la raíz
identificado por los metadatos KDBX (`RecycleBinEnabled`/`RecycleBinUUID`/
`RecycleBinChanged`); KeePassXC la crea con icono propio y búsqueda/auto-type
deshabilitados (`src/core/Database.cpp:1018`), recicla con `recycleEntry`
(`entry->setGroup(papelera)`) y borra definitivamente solo lo que ya está dentro o
cuando está deshabilitada (`src/gui/DatabaseWidget.cpp:638`); restaurar usa
`previousParentGroup` en memoria (`DatabaseWidget.cpp:607`); vaciar borra los hijos
directos (`Database.cpp:1054`). El crate `keepass` 0.18.9 ya expone los metadatos y
`Database::recycle_bin()/recycle_bin_mut()`.

- [x] Rust: `entry_delete` recicla (mueve a la papelera, creándola con nombre
  «Recycle bin» si el archivo la tiene habilitada pero aún no existe); nuevos comandos
  `recyclebin_info`, `entry_restore` (carpeta original o raíz) y `recyclebin_empty`;
  helpers puros `recyclebin_group_id`, `entry_in_recyclebin`, `recyclebin_children`
  con test propio.
- [x] Sidebar: nodo de papelera con icono de papelera y contador, excluido del árbol
  de carpetas; selección como filtro.
- [x] Lista: botón «Vaciar papelera» con confirmación solo dentro de la papelera;
  «Nueva entrada» se oculta dentro de la papelera (como KeePassXC).
- [x] Detalle: botón «Restaurar» cuando la entrada vive en la papelera; el selector
  «Carpeta» del formulario excluye la papelera.
- [x] App: recuerda la carpeta original de lo reciclado en la sesión para restaurar;
  recarga papelera tras borrar/restaurar/vaciar.
- [x] Tests: Rust (`la_papelera_detecta_sus_entradas_y_vaciar_elimina_sus_hijos`),
  `Sidebar.test.tsx` (nodo especial y exclusión del árbol), `EntryEdit.test.tsx`
  (papelera excluida del selector).

### M10 — Arranque y avisos de vencimiento (paridad KeePassXC, pedido del usuario, 2026-12-29)

Contexto: el usuario preguntó cuáles de los ajustes «Startup» de KeePassXC están
implementados en Vaultix; la respuesta fue «casi ninguno» (solo existía la lista de
archivos recientes). El usuario eligió implementar cuatro.

- [x] Instancia única: plugin `tauri-plugin-single-instance` 2.5.5; al lanzar una
  segunda instancia se des-minimiza y enfoca la ventana existente en vez de abrir
  otra.
- [x] Autostart: plugin `tauri-plugin-autostart` 2.7.0 (LaunchAgent en macOS);
  ajuste `autostart` en Ajustes → General; App sincroniza el ajuste con el SO al
  montar y al cambiar; capacidad `autostart:default`.
- [x] Abrir la última bóveda al iniciar: ajuste `openLastVault`; el LockScreen ya
  preselecciona el archivo más reciente, así que si la contraseña está recordada en
  el keychain se desbloquea sola una vez (ref one-shot); si no, queda preseleccionada.
- [x] Aviso de vencimiento al desbloquear: ajuste `expiryWarnDays`
  (desactivado/1/3/7/14/30); helper puro `expiringWithin` en `format.ts` (solo
  entradas que vencen dentro del plazo, excluye ya vencidas); diálogo con hasta
  8 títulos tras desbloquear por cualquiera de los dos métodos (contraseña o
  passkey); i18n ES/EN.
- [x] Tests: `format.test.ts` (ventana, vencidas, sin fecha, días ≤ 0); gates
  verdes (frontend 206 tests, Rust 12 suites).
- [x] Manual: bullets nuevos en General (ES/EN); corregidos dos bullets obsoletos
  (minimizar al desbloquear y «abrir ajustes» en la bandeja, opciones quitadas antes).

Correcciones del reporte en vivo del usuario (2026-12-29):

- [x] «Minimizar en vez de salir»: el cierre se intercepta en Rust
  (`on_window_event` + `api.prevent_close()` + `window.minimize()`, estado
  `close_minimize` sincronizado por el comando `window_set_close_behavior`); la vía
  JS (`onCloseRequested` + `preventDefault`) no fue fiable en el SO real.
- [x] «Ajustes» re-agregado al menú de la bandeja (evento `tray-command` con
  `action: "settings"`): ocultar la topbar dejaba sin entrada gráfica a los ajustes.
- [x] Ajuste nuevo `hideOnMinimize`: al minimizar, la ventana se oculta y queda solo
  en la bandeja (manual ES/EN actualizado).
- [x] Bug hallado por E2E: las entradas recicladas seguían viéndose en las vistas
  raíz/categoría/etiqueta; `filteredEntries` las excluye fuera de la vista de
  papelera (App.tsx).
- [x] Suite E2E con Playwright (`apps/desktop/e2e/`, script `npm run e2e`): 13
  flujos contra el servidor Vite con IPC mockeado (`e2e/mock-ipc.js`): desbloqueo,
  búsqueda y filtros, CRUD de entradas, papelera completa, carpetas con menú
  contextual, favoritos, topbar oculta + ajustes desde la bandeja, cierre/minimizar,
  autostart, abrir la última bóveda, aviso de vencimiento, portapapeles, bloqueo,
  idioma y documentación. Azure queda excluido por decisión del usuario.

- [x] Atajos nuevos (pedido del usuario, 2026-12-29): entrada siguiente/anterior
  (`Alt+↓`/`Alt+↑`), editar entrada (`Ctrl/Cmd+E`) y recargar la bóveda
  (`Ctrl/Cmd+R`); regrabables en Ajustes → Atajos y con glifos de flecha en la
  etiqueta. Manual ES/EN y test E2E incluidos.
- [x] Verificación en vivo de «ocultar al minimizar»: al minimizar, la ventana quedó
  unmapped con `_NET_WM_STATE` vacío (retirada a la bandeja, no iconificada) y la
  ruta de restauración (bandeja / instancia única) la devolvió. Nota del entorno:
  Metacity de esta pantalla ignora mensajes `_NET_WM_STATE` sintéticos de clientes
  externos; la vía fiable es minimizar desde la propia app o el WM.

Fuera de alcance: «minimizar la ventana al iniciar la app» y cargar bases previas
sin contraseña recordada en el keychain (Vaultix siempre pide contraseña; el
desbloqueo automático solo ocurre con contraseña recordada, por decisión del usuario).

### M11 — Pulido posterior y cadena de seguridad (pedidos del usuario, 2026-12-30)

- [x] Arrastrar y soltar entradas desde la lista hacia las carpetas de la barra
  lateral (soltar sobre la sección «Carpetas» las devuelve a la raíz), con feedback
  visual durante el arrastre: contorno punteado en los destinos válidos, resaltado
  del destino bajo el cursor y entrada arrastrada semitransparente.
- [x] Gestión de etiquetas: clic derecho en el chip → «Renombrar etiqueta…» (se aplica
  a todas las entradas) y «Eliminar etiqueta…» (con confirmación); el comando Rust
  `entries_update_tag` recorre el árbol y guarda en disco una sola vez (antes: un
  guardado por entrada).
- [x] Nube de etiquetas con scroll (`max-height`) para que la barra lateral no se
  desborde cuando las etiquetas crecen.
- [x] Seguridad: OSV-Scanner (OSV.dev cubre npm y cargo) sustituye a `npm audit` en el
  job Security, ignorando advisories marcados como informativos; `cargo-audit`
  (RustSec) y semgrep se conservan. Dependabot configurado (npm, cargo y
  github-actions; semanal, minor/patch agrupados) con alerts activados.
- [x] Carril de `App.test.tsx` corregido: los atajos de borrado esperan a que la
  entrada se renderice (CI fallaba por flake).
- [x] Versión 0.2.1 con su tag; README (EN/ES), ARQUITECTURA (§6.10) y este plan
  actualizados.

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

- [x] ~~**Integración con Azure Key Vault** (pedido del usuario, 2026-12-29)~~ ✅
  **Promovida a M7 (2026-12-29): alcance acordado con el usuario — listar vía Azure CLI
  los vaults accesibles y sus secretos, importar uno por uno / todos / por todos, y
  write-back con permisos; opt-in y sin romper el modo offline. Ver §3 M7.**