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

## Estado actual: Fase 0

El repositorio contiene un **prototipo UI-first** y varios spikes técnicos. La interfaz, el modelo de datos y los flujos principales funcionan sobre datos mock; la criptografía real, la persistencia KDBX y Tauri llegan en las siguientes fases.

- `npm test` → 12 tests de UI pasan.
- `npm run typecheck` → pasa.
- `npm run build` → build de Vite generada correctamente.
- El desbloqueo con YubiKey y passkey está **simulado en la UI**.
- Los archivos KDBX del login son mock: se pueden buscar, seleccionar y crear dentro de la sesión, pero todavía no se escriben en disco.

### Funcionalidades del prototipo

- Bóveda mock con entradas de tarjeta, certificado, passkey, clave SSH, API key, nota protegida, login clásico y campos personalizados.
- Detalle dinámico por plantilla con secciones, campos custom, enmascarado de secretos, revelado, copiado, TOTP mock, enlaces externos y avisos de vencimiento.
- Vistas especiales para tarjeta, certificado, passkey y nota cifrada.
- Editor completo: título, campos de plantilla, generador de secretos, alta/baja/reordenamiento de campos personalizados, guardado y eliminación con confirmación.
- Creación de entradas desde el selector de plantillas.
- Diseñador de plantillas personalizadas.
- Sidebar con categorías, favoritos, etiquetas y contadores; búsqueda por título, etiquetas y campos no sensibles; atajo `⌘K` / `Ctrl+K`.
- Login con búsqueda y creación de archivos KDBX, contraseña maestra, keyfile opcional, YubiKey y passkey del teléfono.
- UI responsive y tema oscuro en la pantalla de bloqueo.

## Stack

- **UI:** React 19 + TypeScript + Vite 5.
- **Desktop:** Tauri 2 (siguiente fase).
- **Formato:** KDBX 4.1, AES-256 y Argon2id.
- **Tests:** Vitest + Testing Library + jsdom.
- **Iconos:** `lucide-react`.
- **Spikes:** Rust (`keepass`, `hmac`, `sha1`, `sha2`).

## Cómo ejecutar

Requisitos: Node.js 22+ y npm 10+.

```bash
npm install
npm run dev -w @vaultix/desktop
```

La app queda disponible en `http://localhost:5173/`.

```bash
npm test
npm run typecheck
npm run build
```

## Estructura del repositorio

```text
apps/desktop/          Prototipo React + TypeScript + Vite
  src/components/      Login, sidebar, lista, detalle, editor, modales
  src/data/            Plantillas, bóveda mock y archivos KDBX mock
  src/lib/             Formateo, máscaras, TOTP mock, IDs y secretos
  src/types.ts         Modelo dinámico de entradas, campos y plantillas
assets/                Logo y banner para el README
spikes/kdbx-roundtrip/ Round-trip KDBX 4.1 con el crate keepass
spikes/yubikey-mock/   Algoritmo challenge-response compatible con KeePassXC
spikes/webauthn-prf/   Diseño de passkey con WebAuthn PRF
spikes/browser-extension/ Compatibilidad con KeePassXC-Browser
spikes/sync-conflict/  Política de conflictos y merge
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

1. Integrar el core Rust con Tauri y abrir/guardar KDBX reales.
2. Reemplazar los mocks de YubiKey y passkey por flujos nativos.
3. Implementar keychain del sistema, sync y extensión de navegador.
4. Añadir importación/exportación y verificación contra KeePassXC y KeePassDX.
5. Completar documentación de arquitectura y seguridad en `docs/`.

## Licencia

Vaultix se distribuye bajo **GPL-3.0**. Ver [LICENSE](LICENSE).
