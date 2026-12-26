# WebAuthn PRF spike

Objetivo: desbloquear el vault con una passkey del sistema (teléfono, Windows Hello, Touch ID, etc.) sin app companion, usando el transporte híbrido de WebAuthn y la extensión PRF.

## Flujo propuesto

1. El vault ya existe con contraseña maestra y/o keyfile compatibles con KDBX.
2. Vaultix genera un `vault_secret` aleatorio de 32 bytes que contiene la credencial necesaria para abrir el KDBX (contraseña y keyfile, o el keyfile si el vault es passkey-first).
3. Se crea una passkey con `residentKey: "required"` y `userVerification: "required"`.
4. Se evalúa PRF con un salt aleatorio de 32 bytes por vault.
5. Con `HKDF-SHA256(prf_output, salt=vault_uuid, info="vaultix-passkey-unlock-v1")` se deriva una KEK.
6. Se envuelve `vault_secret` con AES-256-GCM usando la KEK, nonce aleatorio de 96 bits y AAD con UUID/versión del vault.
7. El blob envuelto se guarda en un sidecar sincronizable (`vault.kdbx.vaultix`) o en un campo de cabecera pública de KDBX si KeePassXC lo preserva. No se puede guardar solo en `meta.custom_data`: sería circular, porque el XML está cifrado y hace falta abrir el vault para leerlo.
8. Para desbloquear, se pide una aserción WebAuthn con el mismo salt PRF, se deriva la KEK, se desempaqueta `vault_secret` y se usa para abrir el KDBX.

## WebAuthn

Enrollment (`navigator.credentials.create`):

```js
extensions: {
  prf: {
    eval: { first: saltBytes }
  }
}
```

Unlock (`navigator.credentials.get`):

```js
extensions: {
  prf: {
    eval: { first: saltBytes }
  }
}
```

El resultado se lee de:

```js
credential.getClientExtensionResults().prf
```

Comprobar `prf.enabled` durante enrollment. Si el autenticador no soporta PRF, no hay `prf.results.first`; hay que rechazar el enrollment de passkey-unlock y ofrecer contraseña/keyfile/YubiKey como fallback. No asumir que todas las passkeys de plataforma soportan PRF.

Para múltiples credenciales se puede usar `evalByCredential`; para una sola credencial, `eval.first` es suficiente.

## Transporte y Tauri

No asumir que el webview de Tauri soporta WebAuthn de forma consistente en Linux/macOS/Windows (especialmente WebKitGTK). El flujo más portable es:

- La app Tauri abre el navegador del sistema en `http://localhost:<puerto>`.
- Esa página hace WebAuthn, incluido el QR híbrido para el teléfono.
- La página envía la aserción y el resultado PRF al servidor loopback de Vaultix mediante un token de un solo uso.
- Vaultix verifica la aserción con una librería WebAuthn del lado servidor (`webauthn-rs` o equivalente): challenge, origin, RP ID hash, firma, flags y user verification.
- La página y el callback deben tener el mismo origen; usar CSP estricta, token corto, sin logs de secretos y sin aceptar peticiones de otros orígenes.

### RP ID

`localhost` es un secure context y funciona para prototipos, pero **no es un RP ID aislado**: otras apps locales en `localhost` comparten el mismo RP ID y el usuario vería un diálogo genérico "localhost". Antes de producción hay que probar una de estas opciones:

- `vaultix.localhost` o subdominio `*.localhost` con resolución loopback, si el navegador lo trata como secure context y permite WebAuthn.
- Un dominio real de Vaultix con una página de desbloqueo y puente loopback; requiere internet y tiene implicaciones de privacidad.
- WebAuthn nativo en el webview de Tauri, solo si se valida en las tres plataformas.

Recomendación para el spike: probar `vaultix.localhost` primero y dejar `localhost` solo como fallback de desarrollo.

## Compatibilidad KDBX

KDBX no tiene un concepto nativo de "passkey unlock". La passkey solo envuelve la credencial que Vaultix ya usa para abrir el archivo. Si el usuario quiere que KeePassXC pueda abrir el mismo vault con contraseña/keyfile, el `vault_secret` debe contener esos mismos factores. Si el vault es passkey-first, hay que documentar que KeePassXC necesitará el keyfile exportado o una recuperación equivalente.

El sidecar debe viajar con el vault en sync. Si se pierde, la contraseña/keyfile siguen siendo el fallback; si se rota la contraseña o el keyfile, hay que volver a envolver el sidecar.

## Seguridad

- PRF output nunca se persiste; solo se usa en memoria y se zeroiza.
- `userVerification: "required"` siempre.
- Verificar la aserción completa, no solo confiar en que el navegador devolvió un PRF output.
- AES-256-GCM con nonce aleatorio; nunca reutilizar nonce con la misma KEK.
- AAD incluye UUID del vault, versión del formato y credencial ID.
- Soportar varias passkeys enrolladas, cada una con su blob envuelto.
- Revocar una passkey elimina su blob; revocar todas elimina el sidecar.
- No registrar PRF outputs, secretos desempaquetados ni credenciales KDBX.

## Tareas de spike

1. Prototipo de página loopback con `navigator.credentials.create/get` y PRF en Chromium y Firefox.
2. Probar passkey de teléfono por QR híbrido.
3. Verificar `vaultix.localhost` vs `localhost` vs webview Tauri.
4. Verificar que KeePassXC preserva la cabecera pública/sidecar elegido.
5. Definir el formato exacto del sidecar y las reglas de re-envoltura al cambiar credenciales.
