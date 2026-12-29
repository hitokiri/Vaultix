const status1 = document.getElementById("status-1");
const detail1 = document.getElementById("detail-1");
const status2 = document.getElementById("status-2");
const detail2 = document.getElementById("detail-2");
const continueBtn = document.getElementById("continue");
const verdictSection = document.getElementById("verdict-section");
const verdictEl = document.getElementById("verdict");

let state = null;
let assertOptions = null;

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

function setStatus(el, text, cls) {
  el.textContent = text;
  el.className = "status" + (cls ? ` ${cls}` : "");
}

function errorMessage(error) {
  return error && error.message ? error.message : String(error);
}

function sanitizeExtensions(ext) {
  const out = {};
  for (const [name, value] of Object.entries(ext ?? {})) {
    if (name === "prf" && value && typeof value === "object") {
      const entry = { enabled: value.enabled };
      if (value.results) {
        entry.results = {};
        for (const [key, result] of Object.entries(value.results)) {
          entry.results[key] =
            result instanceof ArrayBuffer ? `${result.byteLength} bytes` : result;
        }
      }
      out.prf = entry;
    } else {
      out[name] = value;
    }
  }
  return out;
}

function prfInfo(credential) {
  const ext = credential.getClientExtensionResults() ?? {};
  const prf = ext.prf;
  return {
    enabled: prf ? Boolean(prf.enabled) : null,
    first: Boolean(prf && prf.results && prf.results.first),
    extensions: sanitizeExtensions(ext),
  };
}

function showDetail(el, info) {
  el.textContent = JSON.stringify(
    {
      "prf.enabled": info.enabled === null ? "ausente" : info.enabled ? "sí" : "no",
      "prf.results.first": info.first ? "sí" : "no",
      extensionResults: info.extensions,
    },
    null,
    2,
  );
  el.hidden = false;
}

function injectPrf(options) {
  options.extensions = {
    ...(options.extensions || {}),
    prf: { eval: { first: b64urlToBuf(state.salt) } },
  };
  return options;
}

async function runCreate() {
  setStatus(status1, "Ejecutando create()… autoriza la ceremonia en tu dispositivo.");
  const options = state.options.publicKey ?? state.options;
  options.challenge = b64urlToBuf(options.challenge);
  if (options.user && typeof options.user.id === "string") {
    options.user.id = b64urlToBuf(options.user.id);
  }
  for (const cred of options.excludeCredentials ?? []) {
    cred.id = b64urlToBuf(cred.id);
  }
  injectPrf(options);
  let credential;
  try {
    credential = await navigator.credentials.create({ publicKey: options });
  } catch (error) {
    setStatus(status1, `create() canceló o falló: ${errorMessage(error)}`, "err");
    setStatus(status2, "El paso 2 necesita la credencial del paso 1.", "err");
    return;
  }
  const info = prfInfo(credential);
  showDetail(detail1, info);
  setStatus(
    status1,
    info.first
      ? "Paso 1 listo: la credencial se creó y devolvió PRF."
      : `Paso 1 listo: la credencial se creó, sin salida PRF (enabled: ${
          info.enabled === null ? "desconocido" : info.enabled ? "sí" : "no"
        }).`,
    info.first ? "ok" : undefined,
  );
  let step;
  try {
    const response = await fetch("/step", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: state.token,
        stage: "create",
        credential: serializeCredential(credential),
        prfEnabled: info.enabled,
        prfFirst: info.first,
      }),
    });
    step = await response.json();
  } catch {
    setStatus(status1, "No se pudo enviar el paso 1 a Vaultix.", "err");
    return;
  }
  if (!step.ok) {
    setStatus(status1, `Vaultix rechazó el paso 1: ${step.error || "error desconocido"}`, "err");
    setStatus(status2, "El paso 2 no está disponible.", "err");
    return;
  }
  assertOptions = step.options;
  continueBtn.hidden = false;
  setStatus(status2, "Listo: pulsa «Continuar al paso 2» para ejecutar get().");
}

async function runAssert() {
  if (!assertOptions) return;
  continueBtn.hidden = true;
  setStatus(status2, "Ejecutando get()… autoriza la ceremonia en tu dispositivo.");
  const options = assertOptions.publicKey ?? assertOptions;
  options.challenge = b64urlToBuf(options.challenge);
  for (const cred of options.allowCredentials ?? []) {
    cred.id = b64urlToBuf(cred.id);
  }
  injectPrf(options);
  let credential;
  try {
    credential = await navigator.credentials.get({ publicKey: options });
  } catch (error) {
    setStatus(status2, `get() canceló o falló: ${errorMessage(error)}`, "err");
    return;
  }
  const info = prfInfo(credential);
  showDetail(detail2, info);
  let step;
  try {
    const response = await fetch("/step", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: state.token,
        stage: "assert",
        credential: serializeCredential(credential),
        prfEnabled: info.enabled,
        prfFirst: info.first,
      }),
    });
    step = await response.json();
  } catch {
    setStatus(status2, "No se pudo enviar el paso 2 a Vaultix.", "err");
    return;
  }
  if (!step.ok) {
    setStatus(status2, `Vaultix rechazó el paso 2: ${step.error || "error desconocido"}`, "err");
    return;
  }
  const summary = step.summary;
  setStatus(
    status2,
    summary.assertPrf
      ? "Paso 2 listo: la aserción devolvió PRF."
      : "Paso 2 listo: la aserción se verificó, sin salida PRF.",
    summary.assertPrf ? "ok" : undefined,
  );
  showVerdict(summary);
}

function showVerdict(summary) {
  verdictSection.hidden = false;
  let text;
  if (summary.createPrf && summary.assertPrf) {
    text =
      "create() y get() devolvieron PRF: el autenticador soporta hmac-secret en los dos tiempos.";
  } else if (!summary.createPrf && summary.assertPrf) {
    text =
      "Solo get() devolvió PRF: el enrolado actual (PRF en create()) no es compatible; habría que reestructurarlo para derivar la clave en el get().";
  } else if (summary.createPrf && !summary.assertPrf) {
    text = "Solo create() devolvió PRF: caso raro; reportá este resultado.";
  } else {
    text =
      "Ningún tiempo devolvió PRF: este proveedor no expone hmac-secret. En la hoja de passkeys del teléfono elegí uno compatible — p. ej. Google Password Manager («More options» si aparecen varios; Samsung Pass no lo expone) — o probá con una llave de seguridad con PRF (p. ej. YubiKey 5). Si no, seguís con contraseña/keyfile.";
  }
  const extras = [
    `userVerified: ${summary.assertUserVerified ? "sí" : "no"}`,
    `backupState: ${summary.assertBackupState ? "sí" : "no"}`,
    `backupEligible: ${summary.assertBackupEligible ? "sí" : "no"}`,
  ].join(" · ");
  verdictEl.textContent = `${text} (${extras})`;
  verdictEl.className = `status ${summary.createPrf || summary.assertPrf ? "ok" : "err"}`;
}

async function main() {
  try {
    const response = await fetch("/state");
    if (!response.ok) throw new Error(`estado ${response.status}`);
    state = await response.json();
  } catch {
    setStatus(status1, "No se pudo contactar a Vaultix. ¿Sigue abierta la app?", "err");
    return;
  }
  if (state.mode !== "diagnose") {
    setStatus(status1, "Este flujo no es un diagnóstico PRF.", "err");
    return;
  }
  continueBtn.addEventListener("click", () => void runAssert());
  await runCreate();
}

void main();