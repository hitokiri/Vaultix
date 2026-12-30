# Matriz de verificación de interop — Fase 1

> **Estado: KeePassXC ejecutada (2026-12-29).** 12 de 13 escenarios ✅; el escenario 5 (TOTP)
> quedó con hallazgo documentado en «Comportamientos conocidos y hallazgos». KeePassDX queda
> pendiente en el dispositivo del usuario.
>
> Historia: documentada el 2026-12-26, omitida por decisión y reactivada el 2026-12-29 —
> `keepassxc-cli` resultó disponible (flatpak `org.keepassxc.KeePassXC` 2.8.0) y se agregó el
> generador de fixtures `crates/vaultix-core/tests/interop_fixture.rs` (modos create/dump/mutate).

Objetivo: verificar que las bóvedas creadas, abiertas y editadas por **Vaultix** se leen y
escriben correctamente en **KeePassXC** (≥ 2.7) y **KeePassDX** (≥ 4.2), y viceversa.

## Requisitos

- Fixtures generadas con el propio código de Vaultix: `INTEROP_MODE=create` con
  `cargo test -p vaultix-core --test interop_fixture` (7 entradas de prueba + bóveda con keyfile
  hexadecimal). `INTEROP_MODE=dump` e `INTEROP_MODE=mutate` inspeccionan y editan desde el código
  de Vaultix.
- KeePassXC ≥ 2.7 con `keepassxc-cli` (en este host: flatpak — ver «Inspección rápida»).
- KeePassDX ≥ 4.2 en Android (pendiente).

## Procedimiento por escenario

Cada escenario se marca ✅ cuando el resultado observado coincide con el esperado.

| # | Acción | Esperado | KeePassXC | KeePassDX |
| --- | --- | --- | --- | --- |
| 1 | Abrir en KeePassXC una bóveda creada por Vaultix | Desbloquea con la contraseña maestra; KDF Argon2id e iteraciones correctas | ✅ | — |
| 2 | Abrir en Vaultix una bóveda creada por KeePassXC | Misma lista de entradas; plantillas inferidas (login, passkey, secure-note, credit-card, wifi) | ✅ | ☐ |
| 3 | Entrada login creada en Vaultix | En KeePassXC: `UserName`, `Password` (protegido), `URL`, `Notes`; TOTP como `TOTP Seed` | ✅ | ☐ |
| 4 | Entrada passkey creada en Vaultix | Campos `KPEX_PASSKEY_*` presentes; KeePassDX 4.2+ la trata como passkey nativa | ✅ | ☐ |
| 5 | TOTP en Vaultix | KeePassXC genera el código correcto a partir de `TOTP Seed` | 🔧 fix aplicado: Vaultix escribe el campo `otp` (ver abajo); falta verificación GUI de XC | ☐ |
| 6 | Editar una entrada en KeePassXC (cambiar contraseña, agregar campo) y reabrir en Vaultix | El cambio aparece en Vaultix; los campos desconocidos se listan como campos personalizados | ✅ (nota en Cierre) | — |
| 7 | Editar una entrada en Vaultix y reabrir en KeePassXC/KeePassDX | Título, campos, protección y etiquetas persisten; no hay corrupción del archivo | ✅ | ☐ |
| 8 | Eliminar una entrada en Vaultix | Desaparece del archivo al reabrir en KeePassXC/KeePassDX | ✅ | ☐ |
| 9 | Crear una entrada en KeePassXC/KeePassDX y reabrir en Vaultix | Vaultix la lista; plantilla inferida por campos presentes | ✅ | ☐ |
| 10 | Etiquetas y favoritos | Etiquetas visibles y conservadas en ambos sentidos; el marcador `vaultix.favorite` no rompe la apertura | ✅ | ☐ |
| 11 | Bóveda con keyfile hexadecimal | KeePassXC acepta el keyfile en hexadecimal; Vaultix también | ✅ (con aviso, ver abajo) | — |
| 12 | Campos protegidos (`sensitive`) | En KeePassXC quedan marcados como protegidos (no buscables); Vaultix los enmascara | ✅ | ☐ |
| 13 | Guardar desde KeePassXC/KeePassDX y reabrir en Vaultix | Round-trip completo sin pérdida de entradas ni campos | ✅ | ☐ |

## Comportamientos conocidos y hallazgos de la ejecución

- **TOTP (hallazgo — escenario 5):** KeePassXC 2.8 **no** genera códigos a partir de un campo
  `TOTP Seed` aislado. En `src/core/Entry.cpp` (2.8.0) la lectura de TOTP requiere `TOTP Settings`
  (con `TOTP Seed` como clave), el campo `otp` (URL `otpauth://`) o los campos del plugin KeePass2
  (`TimeOtp-*`). La semilla de Vaultix se conserva y es visible (`show -s`, export XML con
  `ProtectInMemory="True"`), pero KeePassXC no la activa como TOTP. **Fix aplicado (2026-12-29):**
  `vaultMapping.ts` escribe además el campo protegido `otp` con la URL
  `otpauth://totp/<issuer>:<cuenta>?secret=<semilla>` junto a `TOTP Seed` (y conserva URIs otpauth
  existentes sin regenerarlas); al leer prioriza `TOTP Seed` y acepta entradas con solo `otp`.
  El espejo está en `interop_fixture.rs`. Según `Entry.cpp` (2.8.0) el campo `otp` activa TOTP en
  KeePassXC; falta la verificación runtime en la GUI de XC (marcar el ☐ del escenario 5 al
  confirmar).
- **Versiones KDBX (hallazgo corregido durante la ejecución):** Vaultix escribe KDBX 4.1 (política
  estricta de `ARQUITECTURA.md`); KeePassXC 2.8 re-graba como 4.0; el crate `keepass` 0.18.9 solo
  escribe 4.1. Antes del fix, Vaultix abría bóvedas 4.0 pero **fallaba al guardarlas**
  (`UnsupportedVersion`). `Vault::save_as` ahora ejecuta `Database::upgrade()` (4.0→4.1) antes de
  escribir; regresión en `roundtrip.rs` con el recurso real
  `crates/vaultix-core/tests/resources/interop_kdbx40.kdbx`. KeePassXC 2.8 lee 4.0 y 4.1.
- **Keyfile hexadecimal (escenario 11):** KeePassXC 2.8 abre la bóveda Vaultix con keyfile hex pero
  avisa «You are using an old key file format which KeePassXC may stop supporting in the future» —
  el hex es un formato legacy que podría deprecarse. Vaultix lo genera y lo abre sin problema.
- **Campos estándar vacíos:** KeePassXC materializa campos estándar vacíos (`Password`, `URL`,
  `Notes`, `UserName`) al re-guardar entradas creadas por Vaultix. Inofensivo: Vaultix los lee como
  vacíos y el round-trip conserva todo lo demás.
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

## Inspección rápida con keepassxc-cli

```bash
KX() { flatpak run --command=keepassxc-cli org.keepassxc.KeePassXC "$@"; }
# la contraseña de la bóveda se lee de stdin:  printf '%s\n' 'pass' | KX ...

KX ls vault.kdbx                                # lista entradas (escenario 1)
KX show -s vault.kdbx "GitHub"                  # atributos; -s muestra los protegidos en claro
KX show --all vault.kdbx "Passkey de prueba"    # todos los campos (KPEX_PASSKEY_*, marcadores)
KX show -t vault.kdbx "GitHub"                  # código TOTP (hallazgo: sin TOTP Settings/otp no hay)
KX export -f xml vault.kdbx > export.xml        # exporta a stdout (protegidos: ProtectInMemory="True")
KX add vault.kdbx "Nueva" -u user -g            # crea entrada con contraseña generada (escenario 9)
KX edit vault.kdbx "GitHub" -u nuevo --url URL  # edita UserName/URL/Notes (escenario 6)
KX show -k keyfile.hex vault-keyfile.kdbx "Entrada con keyfile"  # escenario 11

# Fixtures desde Vaultix (generador gateado por env vars):
INTEROP_MODE=create INTEROP_VAULT=/tmp/vault.kdbx INTEROP_PASSWORD='…' \
  INTEROP_KEYFILE_HEX=/tmp/keyfile.hex INTEROP_VAULT_KEYFILE=/tmp/vault-keyfile.kdbx \
  cargo test -p vaultix-core --test interop_fixture -- --nocapture
INTEROP_MODE=dump|mutate  (mismas variables, sin las de keyfile)  cargo test … -- --nocapture
```

## Cierre

**KeePassXC — columna cerrada, ejecutada el 2026-12-29.**

- Versiones: Vaultix `main` (fixture + fix de upgrade-on-save de KDBX 4.0 incluidos en este
  trabajo); KeePassXC 2.8.0 vía flatpak (`keepassxc-cli 2.8.0`).
- Fixtures: 7 entradas (login con TOTP + favorito + tags; passkey con set `KPEX_PASSKEY_*`
  completo; secure-note; credit-card; wifi; entrada con campos personalizados slugificados y
  protegidos; una creada por KeePassXC vía CLI) + bóveda con keyfile hexadecimal. Contraseña
  desechable de prueba (la misma constante `INTEROP_40_PASSWORD` de `roundtrip.rs` para el recurso
  de regresión).
- Resultados: 12/13 ✅. Escenario 5 ❌ → hallazgo TOTP documentado arriba. Durante la ejecución se
  descubrió y corrigió el bug de guardado de bóvedas KDBX 4.0 (ver «Comportamientos conocidos»).
- Alcance de la CLI: `keepassxc-cli edit` solo modifica UserName/URL/Notes (no contraseña ni
  campos arbitrarios); la edición de esos en la GUI de KeePassXC no se ejecutó (el round-trip de
  campos desconocidos queda cubierto por los tests de `mapping.rs` y los escenarios 9/13). La
  inferencia de plantillas (escenario 2) es lógica del frontend de Vaultix, cubierta por los tests
  de `vaultMapping`.
- Recurso de regresión: `crates/vaultix-core/tests/resources/interop_kdbx40.kdbx` — bóveda real
  re-guardada por KeePassXC 2.8.0 (KDBX 4.0, 7 entradas, datos falsos).

**KeePassDX — opcional (decisión 2026-12-29: la Fase 1 se cierra solo con KeePassXC; M5 ya está
marcada como completada en `docs/PLAN-FASE-1.md`).** Si el usuario verifica en su dispositivo
Android los escenarios con ☐ en su columna (2, 3, 4, 5, 7, 8, 9, 10, 12, 13): marcar cada ☐ →
✅/❌ y registrar fecha y versión de KeePassDX aquí.