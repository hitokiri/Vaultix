# Matriz de verificación de interop — Fase 1

> **Estado: omitida por decisión (2026-12-26).** No fue criterio de cierre de la Fase 1; el
> documento queda como procedimiento opcional si en algún momento se necesita verificación manual.

Objetivo: verificar que las bóvedas creadas, abiertas y editadas por **Vaultix** se leen y
escriben correctamente en **KeePassXC** (≥ 2.7) y **KeePassDX** (≥ 4.2), y viceversa.

La verificación es **manual**: `keepassxc-cli` no está disponible en el entorno de desarrollo,
por lo que estas pruebas las corre una persona con los binarios oficiales instalados.

## Requisitos

- Vaultix compilado (`npx tauri build` desde `apps/desktop` → AppImage en Linux, según los targets de M5; o `npm run tauri dev`).
- KeePassXC ≥ 2.7 (opcionalmente `keepassxc-cli` para inspección rápida).
- KeePassDX ≥ 4.2 en Android (con acceso al mismo archivo de prueba).
- Bóveda de prueba creada con Vaultix: Argon2id + AES-256, contraseña maestra.
  Opcional: una segunda bóveda con keyfile hexadecimal.
- Entradas de prueba: login clásico, passkey, nota segura, tarjeta, Wi-Fi y una entrada
  con campos personalizados y etiquetas.

## Procedimiento por escenario

Cada escenario se marca ✅ cuando el resultado observado coincide con el esperado.

| # | Acción | Esperado | KeePassXC | KeePassDX |
| --- | --- | --- | --- | --- |
| 1 | Abrir en KeePassXC una bóveda creada por Vaultix | Desbloquea con la contraseña maestra; KDF Argon2id e iteraciones correctas | ☐ | — |
| 2 | Abrir en Vaultix una bóveda creada por KeePassXC | Misma lista de entradas; plantillas inferidas (login, passkey, secure-note, credit-card, wifi) | — | ☐ |
| 3 | Entrada login creada en Vaultix | En KeePassXC: `UserName`, `Password` (protegido), `URL`, `Notes`; TOTP como `TOTP Seed` | ☐ | ☐ |
| 4 | Entrada passkey creada en Vaultix | Campos `KPEX_PASSKEY_*` presentes; KeePassDX 4.2+ la trata como passkey nativa | ☐ | ☐ |
| 5 | TOTP en Vaultix | KeePassXC genera el código correcto a partir de `TOTP Seed` | ☐ | ☐ |
| 6 | Editar una entrada en KeePassXC (cambiar contraseña, agregar campo) y reabrir en Vaultix | El cambio aparece en Vaultix; los campos desconocidos se listan como campos personalizados | ☐ | — |
| 7 | Editar una entrada en Vaultix y reabrir en KeePassXC/KeePassDX | Título, campos, protección y etiquetas persisten; no hay corrupción del archivo | ☐ | ☐ |
| 8 | Eliminar una entrada en Vaultix | Desaparece del archivo al reabrir en KeePassXC/KeePassDX | ☐ | ☐ |
| 9 | Crear una entrada en KeePassXC/KeePassDX y reabrir en Vaultix | Vaultix la lista; plantilla inferida por campos presentes | — | ☐ |
| 10 | Etiquetas y favoritos | Etiquetas visibles y conservadas en ambos sentidos; el marcador `vaultix.favorite` no rompe la apertura | ☐ | ☐ |
| 11 | Bóveda con keyfile hexadecimal | KeePassXC acepta el keyfile en hexadecimal; Vaultix también | ☐ | — |
| 12 | Campos protegidos (`sensitive`) | En KeePassXC quedan marcados como protegidos (no buscables); Vaultix los enmascara | ☐ | ☐ |
| 13 | Guardar desde KeePassXC/KeePassDX y reabrir en Vaultix | Round-trip completo sin pérdida de entradas ni campos | ☐ | ☐ |

## Comportamientos conocidos (no son bugs de Fase 1)

- **Campos `vaultix.*`:** los marcadores `vaultix.template` y `vaultix.favorite` se guardan
  como campos comunes (no como custom data del formato) para evitar la ambigüedad de base64
  del parseo de custom data. En KeePassXC/KeePassDX se ven como campos personalizados
  adicionales; son inofensivos, se conservan al editar y Vaultix los ignora al leer.
- **Etiquetas de campos personalizados:** Vaultix guarda la etiqueta slugificada como clave
  (`Teléfono de respaldo` → `telefono-de-respaldo`) y regenera la etiqueta al leer. En
  KeePassXC se ve la clave. Mejora futura: usar la etiqueta legible como clave.
- **Custom data binario / adjuntos:** fuera del alcance de Fase 1 (los campos del crate
  `keepass` 0.18.9 son `Value<String>`).
- **YubiKey challenge-response:** fuera del alcance de Fase 1 (el crate `keepass` no es
  compatible con KeePassXC en `LocalChallenge`; se requiere adaptador propio).
- **Sync:** planificado para fases posteriores. **El desbloqueo con passkey del teléfono ya no
  está simulado:** es real (WebAuthn + PRF, validado end-to-end el 2026-12-29 en Samsung/One UI
  y Xiaomi/HyperOS con proveedor Google); la YubiKey sigue simulada.

## Inspección rápida con keepassxc-cli (opcional)

```bash
keepassxc-cli show vault.kdbx            # lista de entradas
keepassxc-cli show vault.kdbx "GitHub"   # campos de una entrada
keepassxc-cli export vault.kdbx          # confirma que el archivo es válido
```

## Cierre

Cuando todos los ☐ de la columna correspondiente estén marcados, registrar fecha, versiones
usadas (Vaultix, KeePassXC, KeePassDX) y observaciones al final de este documento, y mover
la verificación de M5 a completada en `docs/PLAN-FASE-1.md`.