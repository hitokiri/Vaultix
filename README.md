<p align="center">
  <img src="assets/logo.svg" alt="Vaultix logo" width="88">
</p>

<h1 align="center">Vaultix</h1>

<p align="center">
  <strong>Your secrets, in every shape.</strong><br>
  A local-first secrets manager, compatible with KDBX 4.1 and designed so every kind of credential looks like what it is.
</p>

<p align="center">
  <a href="https://www.rust-lang.org"><img src="https://img.shields.io/badge/stack-Rust%20%2B%20Tauri%202-1c1c1c?logo=rust&logoColor=white" alt="Stack: Rust + Tauri 2"></a>
  <img src="https://img.shields.io/badge/format-KDBX%204.1-4a90d9" alt="Format: KDBX 4.1">
  <img src="https://img.shields.io/badge/platforms-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-555555" alt="Platforms: Windows, macOS and Linux">
  <img src="https://img.shields.io/badge/interop-KeePassXC%20%C2%B7%20KeePassDX-3da639" alt="Interop: KeePassXC and KeePassDX">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-blue" alt="License: GPL-3.0"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/ENGLISH-2f855a?style=for-the-badge" alt="English (current version)">
  <a href="README.es.md"><img src="https://img.shields.io/badge/ESPA%C3%91OL-4a5568?style=for-the-badge" alt="Leer en español"></a>
</p>

<p align="center">
  <img src="assets/banner.svg" alt="Vaultix — Your secrets, in every shape." width="100%">
</p>

## What Vaultix is

Vaultix is a desktop-first secrets manager that uses **KDBX 4.1** as its storage format and a
template-driven dynamic interface. Instead of forcing every entry into a generic username and
password card, it shows cards, certificates, passkeys, SSH keys, API keys, protected notes and
custom fields with the presentation each type deserves.

The goal is to stay compatible with the KeePass ecosystem —KeePassXC, KeePassDX and KDBX— while
offering a clearer experience for modern credentials, with sync across devices, a browser
extension and unlocking with a YubiKey or the phone's passkey.

## Current status: Phase 1 complete

The repository contains the **real desktop app** (Tauri 2 + Rust) over real **KDBX 4.1** files,
plus the technical spikes and the original UI prototype. Completed milestones: Rust core with a
real round-trip, open/create/save from the UI, hexadecimal keyfile + key robustness, entry CRUD
over the dynamic model, Wi-Fi QR with auto-connect and recent vaults. Closed: packaging verified;
the manual interop verification was skipped by decision (`docs/INTEROP-MATRIZ.md`). The backlog
for later phases (KeePassXC-style advanced settings, Phase 2/3) lives in `docs/PLAN-FASE-1.md` §10.

Work completed after the close (see `docs/PLAN-FASE-1.md` §11): ES/EN i18n with system-language
detection and light/dark theme, template auto-detection by characteristic fields, dark-theme
fixes in forms and a performance pass (KDF outside async workers, up to 4 Argon2 lanes on new
vaults, save feedback in the editor). In a second wave: the Settings screen
(General/Security/Shortcuts/Entry Management/Interface), rotating backups, external-file-change
notices, configurable password generator, per-vault KDF parameter re-derivation, system keychain
for remembering the password, inactivity and system-session locking (Linux), autocomplete
suggestions, system trash for vault files and designer-template persistence, and formal
documentation (`docs/MANUAL-USUARIO.md`, `docs/MANUAL-USUARIO-EN.md`, `docs/ARQUITECTURA.md`)
with 16 screenshots in `docs/img/` (ES/EN) that also render inside the app's docs viewer.

- `cargo test --workspace` → green (core + Tauri app).
- `npm test` → 206 UI tests pass (jsdom, with Tauri mocks as fixtures).
- `npx playwright test` → 16 end-to-end flows pass (mocked IPC, headless Chromium).
- `npm run typecheck` and `npm run build` → pass.
- Real vault open and creation with master password and keyfile (raw/hex).
- Real entry CRUD: create, edit, delete, favorites and tags with auto-save.
- Dynamic templates with protected fields, passkeys (`KPEX_PASSKEY_*`), TOTP and custom fields;
  mapping to standard KeePass keys for interop.
- Phone-passkey unlocking is **real** (WebAuthn + PRF, validated end-to-end); YubiKey unlocking is still **simulated in the UI** (later phase).
- Designer custom templates are persisted in the system configuration directory
  (`custom_templates.json`).
- Data mocks remain only as test fixtures.

### App features

- Real KDBX 4.1 vault (AES-256 + Argon2id) with native file dialogs, recents and new-file
  creation from the lock screen.
- Template-driven detail view with sections, custom fields, secret masking, reveal, copy, TOTP,
  external links and expiry warnings.
- Special views for cards, certificates, passkeys and encrypted notes.
- Full editor: title, template fields, secret generator, add/remove/reorder custom fields,
  save and delete with confirmation — everything persists to the file.
- Entry creation from the template picker and the custom-template designer.
- Sidebar with categories, favorites, tags and counters; search by title, tags and non-sensitive
  fields; `⌘K` / `Ctrl+K` shortcut.
- Nested folder tree with counters, drag & drop to move entries between folders and a system
  recycle bin with restore; tags filter with one click and can be renamed or removed in bulk
  from their context menu.
- Startup options: single instance, launch at login, reopen the last vault and an expiry-warning
  threshold; window behavior (minimize instead of close, hide to the tray on minimize) is
  configurable in Settings.
- Wi-Fi template with a `WIFI:` QR code and automatic network connection
  (nmcli/netsh/CoreWLAN).
- Optional **Azure Key Vault** integration through Azure CLI: browse the vaults and
  secrets you can access, import them as API-key entries and write secrets back; the
  session is managed by `az login` and Vaultix never stores Azure credentials.
- Login with master password and optional keyfile (raw/hex) plus real phone-passkey unlock (WebAuthn PRF); YubiKey simulated.
- Responsive UI with ES/EN i18n (system-language detection + manual toggle) and a persisted
  light/dark theme, applied across the whole app including the lock screen.
- Template auto-detection by characteristic fields (SSID, BSSID, passkey, etc.): re-infers the
  template of existing records on load and switches live when custom fields are added in the
  editor.
- Saving with explicit feedback (disabled button "Saving changes"); the KDF and KDBX parsing run
  in the blocking pool and new vaults use up to 4 Argon2 lanes.

## Stack

- **UI:** React 19 + TypeScript + Vite 5.
- **Desktop:** Tauri 2 (Rust) with native dialogs and filesystem.
- **Core:** `vaultix-core` crate (KDBX 4.1, AES-256, Argon2id) on top of the `keepass` crate.
- **Format:** KDBX 4.1, AES-256 and Argon2id.
- **Tests:** Vitest + Testing Library + jsdom (UI) and `cargo test` (Rust).
- **Icons:** `lucide-react`.
- **Spikes:** Rust (`keepass`, `hmac`, `sha1`, `sha2`).

## How to run

Requirements: Node.js 22+, npm 10+, stable Rust and the Tauri 2 dependencies for your platform
(on Linux: `webkit2gtk-4.1`, `libgtk-3`, `libxdo`; see the [Tauri guide](https://v2.tauri.app/start/prerequisites/)).

```bash
npm install
npm run tauri dev -w @vaultix/desktop   # or: npm run tauri dev
```

The app opens as a desktop window with native file dialogs.

```bash
cargo test --workspace   # Rust core + app
npm test                 # UI (jsdom)
npm run typecheck
npm run build            # frontend + Rust binary
```

### Packaging

```bash
npm run tauri build      # per-platform artifacts
```

- **Linux:** AppImage only — it is the format Tauri's auto-update reuses. `deb`/`rpm`/`pacman`
  are deliberately excluded from `bundle.targets`: installations managed by dpkg/rpm/pacman fall
  outside the updater and would create two install paths fighting each other.
- **Windows:** MSI and NSIS (requires running on Windows); both are updater-compatible.
- **macOS:** `.app`, DMG (manual install) and a signed `tar.gz` for the updater (requires running
  on macOS).

Auto-update (later phase) will use `tauri-plugin-updater`: on Linux it reuses the AppImage
(`bundle.createUpdaterArtifacts` + signatures with the private key); on macOS the bundle's
`tar.gz`.

**AppImage compatibility on Linux (verified on Ubuntu 24.04.5 LTS):**
- Built on Ubuntu 24.04 (glibc 2.39) → works on Ubuntu 24.04 and later.
- Host dependencies: `libwebkit2gtk-4.1-0` (the system WebView is not bundled) and `libfuse2t64`
  (the AppImage runtime mounts via FUSE; on Ubuntu 22.04 the equivalent package was `libfuse2`).
- Without fuse installed: `./Vaultix_0.1.0_amd64.AppImage --appimage-extract-and-run`.

## Repository structure

```text
apps/desktop/               Tauri app (React + TypeScript + Vite)
  src/components/           Login, sidebar, list, detail, editor, modals
  src/data/                 Templates, mock vault (test fixtures) and mock KDBX files
  src/lib/                  Tauri bridge, KDBX↔UI mapping, formatting, TOTP, IDs and secrets
  src-tauri/                Rust backend: Tauri commands, mapping, WiFi, recents, bundle
crates/vaultix-core/        KDBX 4.1 core: open/create/save, keyfiles, errors
docs/                       Phase 1 plan, interop matrix, user manual (ES/EN) and architecture
assets/                     Logo and banner for the README
spikes/kdbx-roundtrip/      KDBX 4.1 round-trip with the keepass crate
spikes/yubikey-mock/        Challenge-response algorithm compatible with KeePassXC
spikes/webauthn-prf/        Passkey design with WebAuthn PRF
spikes/browser-extension/   KeePassXC-Browser compatibility
spikes/sync-conflict/       Conflict policy and merge
```

## KDBX compatibility and technical decisions

- **KDBX 4.1 mandatory.** The `kdbx-roundtrip` spike verifies round-trip of custom fields,
  protected fields, tags, custom data and custom meta data.
- **YubiKey:** the KeePassXC algorithm is ported, not KeeChallenge. The challenge is the KDF
  seed; the HMAC-SHA1 response is computed with PKCS#7 padding to 64 bytes. The `keepass` crate
  0.18.9 is not compatible with KeePassXC in its `LocalChallenge` implementation, so Vaultix will
  need its own adapter or a patch.
- **Phone passkey:** WebAuthn with the system passkey and the PRF extension to derive a key that
  unwraps the vault credential. Uses hybrid transport (QR + Bluetooth + internet); pure LAN does
  not work. Requires a PRF-capable provider: Google Password Manager exposes it; Samsung Pass does
  not.
- **Site/app passkeys:** KDBX `KPEX_PASSKEY_*` format, compatible with KeePassXC and KeePassDX
  4.2+.
- **Sync:** cloud providers and LAN, with a conflict copy before merging. Never silent
  last-writer-wins.
- **Browser extension:** compatible with the KeePassXC-Browser protocol.

## Technical spikes

| Spike | Status | Result |
| --- | --- | --- |
| [KDBX round-trip](spikes/kdbx-roundtrip/README.md) | Complete | 3 tests; custom and protected fields preserved. |
| [YubiKey mock](spikes/yubikey-mock/README.md) | Complete | 5 tests; HMAC vectors and composite key documented. |
| [WebAuthn PRF](spikes/webauthn-prf/README.md) | Design | Hybrid flow, RP ID and key derivation. |
| [Browser extension](spikes/browser-extension/README.md) | Design | KeePassXC-Browser message compatibility. |
| [Sync conflicts](spikes/sync-conflict/README.md) | Design | Detection, copy and per-entry merge policy. |

## Next steps

1. Replace the YubiKey mock with its native flow (Phase 2); the phone-passkey one is already real.
2. Implement sync and the browser extension (Phase 3+).
3. Add binary fields/attachments and more import/export formats (Phase 3+).

## License

Vaultix is distributed under **GPL-3.0**. See [LICENSE](LICENSE).