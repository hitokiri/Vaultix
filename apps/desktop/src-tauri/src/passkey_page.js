const statusEl = document.getElementById("status");
const titleEl = document.getElementById("title");

function b64urlToBuf(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "===".slice((normalized.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bytesToB64url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  const base64 = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_");
  const padding = base64.indexOf("=");
  return padding === -1 ? base64 : base64.slice(0, padding);
}

function bytesToStdB64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function toBytes(buffer) {
  return new Uint8Array(buffer);
}

function serializeCredential(credential) {
  const response = credential.response;
  if ("attestationObject" in response) {
    return {
      id: credential.id,
      rawId: bytesToB64url(toBytes(credential.rawId)),
      type: credential.type,
      response: {
        attestationObject: bytesToB64url(toBytes(response.attestationObject)),
        clientDataJSON: bytesToB64url(toBytes(response.clientDataJSON)),
      },
    };
  }
  return {
    id: credential.id,
    rawId: bytesToB64url(toBytes(credential.rawId)),
    type: credential.type,
    response: {
      authenticatorData: bytesToB64url(toBytes(response.authenticatorData)),
      clientDataJSON: bytesToB64url(toBytes(response.clientDataJSON)),
      signature: bytesToB64url(toBytes(response.signature)),
      userHandle: response.userHandle ? bytesToB64url(toBytes(response.userHandle)) : null,
    },
  };
}

function fail(message) {
  statusEl.textContent = message;
  statusEl.className = "err";
}

async function main() {
  let state;
  try {
    const response = await fetch("/state");
    if (!response.ok) throw new Error("estado " + response.status);
    state = await response.json();
  } catch {
    fail("No se pudo contactar a Vaultix. ¿Sigue abierta la app?");
    return;
  }

  titleEl.textContent =
    state.mode === "enroll" ? "Registrar passkey" : "Desbloquear con passkey";

  // webauthn-rs serializa { publicKey: PublicKeyCredential*Options } con challenge
  // y los ids en base64url; la WebAuthn JS API espera BufferSource, así que se
  // convierten.
  const options = state.options.publicKey ?? state.options;
  options.challenge = b64urlToBuf(options.challenge);
  if (options.user && typeof options.user.id === "string") {
    options.user.id = b64urlToBuf(options.user.id);
  }
  for (const cred of options.excludeCredentials ?? []) {
    cred.id = b64urlToBuf(cred.id);
  }
  for (const cred of options.allowCredentials ?? []) {
    cred.id = b64urlToBuf(cred.id);
  }
  options.extensions = {
    ...(options.extensions || {}),
    prf: { eval: { first: b64urlToBuf(state.salt) } },
  };

  let credential;
  try {
    credential =
      state.mode === "enroll"
        ? await navigator.credentials.create({ publicKey: options })
        : await navigator.credentials.get({ publicKey: options });
  } catch (error) {
    fail(
      "La ceremonia se canceló o falló: " +
        (error && error.message ? error.message : String(error)),
    );
    return;
  }

  const extResults = credential.getClientExtensionResults() ?? {};
  const prf = extResults.prf;
  const prfOutput = prf && prf.results ? prf.results.first : null;
  if (!prfOutput) {
    const detail = prf
      ? `prf.enabled=${prf.enabled ? "sí" : "no"}`
      : `sin «prf» en los resultados (claves: ${Object.keys(extResults).join(", ") || "ninguna"})`;
    fail(
      "El autenticador no soporta PRF (hmac-secret CTAP2): respondió " +
        detail +
        ". Este proveedor no expone hmac-secret. En la hoja de passkeys del teléfono elegí uno compatible — p. ej. Google Password Manager («More options» si aparecen varios; Samsung Pass no lo expone) — o una llave de seguridad con PRF (p. ej. YubiKey 5). Si no, seguí con contraseña o keyfile.",
    );
    return;
  }

  statusEl.textContent = "Verificando…";
  try {
    const response = await fetch("/finish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: state.token,
        credential: serializeCredential(credential),
        prfOutput: bytesToStdB64(toBytes(prfOutput)),
      }),
    });
    const result = await response.json();
    if (result.ok) {
      statusEl.textContent =
        state.mode === "enroll"
          ? "Passkey registrada. Ya podés cerrar esta pestaña."
          : "Bóveda desbloqueada. Ya podés cerrar esta pestaña.";
      statusEl.className = "ok";
    } else {
      fail("Vaultix rechazó la ceremonia: " + (result.error || "error desconocido"));
    }
  } catch {
    fail("No se pudo enviar el resultado a Vaultix.");
  }
}

void main();