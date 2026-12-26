# Browser extension compatibility spike

Objetivo: que Vaultix funcione con la extensión **KeePassXC-Browser** existente (Chromium y Firefox), incluyendo autocompletado, TOTP, asociación y passkeys.

## Arquitectura observada

KeePassXC-Browser no habla directamente con KeePassXC. Usa **native messaging**:

- La extensión llama a `browser.runtime.connectNative("org.keepassxc.keepassxc_browser")`.
- El host nativo lanzado es `keepassxc-proxy`, que traduce STDIN/STDOUT a un socket Unix / named pipe de KeePassXC.
- El protocolo es JSON con framing de native messaging (longitud de 4 bytes little-endian + UTF-8 JSON).
- Los mensajes se cifran con NaCl `crypto_box` (X25519 + XSalsa20-Poly1305) usando claves públicas intercambiadas en el handshake.
- La extensión mantiene su propio par de claves y guarda el `clientID` y la clave de identificación tras la asociación.

El host nativo `org.keepassxc.keepassxc_browser` es un nombre único por usuario/navegador. Si KeePassXC ya está instalado, Vaultix no puede registrar otro host con el mismo nombre sin conflicto. Hay dos caminos:

1. **Proxy compatible**: Vaultix instala un proxy con el nombre de host de KeePassXC y decide si enruta a KeePassXC o a Vaultix. Es el camino para usar la extensión existente sin fork.
2. **Extensión propia**: fork de KeePassXC-Browser con host `org.vaultix.browser` y branding propio. Permite coexistir con KeePassXC, pero requiere mantener el fork.

Para el spike se recomienda probar primero el proxy compatible; si el conflicto de instalación es inaceptable, pasar a extensión propia.

## Acciones del protocolo

Acciones observadas en `keepassxc-protocol.md`:

- `change-public-keys`: handshake de claves públicas.
- `associate`, `test-associate`: asociación del cliente.
- `get-databasehash`: hash/identificador de la base activa.
- `get-logins`: búsqueda de credenciales por URL.
- `set-login`: crear o actualizar credencial.
- `get-totp`: obtener TOTP de una entrada.
- `get-database-groups`, `create-new-group`: grupos.
- `generate-password`: generador con ajustes de la app.
- `lock-database`: bloquear desde el navegador.
- `request-autotype`: auto-type global.
- `passkeys-get`, `passkeys-register`: passkeys WebAuthn.
- Señales `database-locked` y `database-unlocked`.

## Requisitos de compatibilidad

- Implementar el framing de native messaging y el handshake cifrado con `crypto_box`.
- Aprobar la asociación con UI explícita en Vaultix; nunca auto-asociar.
- Guardar `clientID`, clave pública del cliente y metadatos de asociación.
- Respetar el bloqueo del vault: si está bloqueado, responder error o pedir desbloqueo, nunca exponer secretos.
- Igualar la semántica de matching de URLs de KeePassXC-Browser (esquema, host, subdominios, puertos, `submitUrl`, HTTP auth).
- Devolver entradas con `uuid`, `name`, `login`, `password`, `group`, `groupUuid`, `totp` cuando aplique.
- Implementar passkeys con el formato `KPEX_PASSKEY_*` y verificar si la extensión espera PRF o solo ES256/RS256.
- Soportar Chromium y Firefox; los manifests de native messaging y sus rutas de instalación son distintos por navegador y sistema operativo.
- Probar convivencia con KeePassXC instalado y con la extensión actualizada.

## Riesgos y decisiones pendientes

- **Nombre de host**: mismo nombre que KeePassXC implica conflicto; host distinto implica fork de la extensión.
- **Passkeys y PRF**: si un sitio pide PRF, Vaultix como autenticador debe implementar la evaluación; confirmar si KeePassXC-Browser/KeePassXC lo soporta y cómo se almacena.
- **Actualizaciones de la extensión**: el protocolo puede cambiar; fijar una versión compatible y tener tests de contrato.
- **Seguridad**: el proxy debe aceptar solo orígenes/IDs de extensión esperados, validar tamaños de mensaje y no abrir el socket a la red.

## Tareas de spike

1. Instalar un host nativo de prueba y verificar que la extensión existente lo lanza.
2. Implementar `change-public-keys` + `associate` + `test-associate` en Rust.
3. Implementar `get-logins` y `set-login` contra un vault de prueba.
4. Añadir `get-totp` y `lock-database`.
5. Probar passkeys `passkeys-get`/`passkeys-register`.
6. Validar el conflicto de host con KeePassXC instalado y documentar la decisión.
