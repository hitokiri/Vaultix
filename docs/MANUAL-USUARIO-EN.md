# Vaultix User Manual

**Version:** 0.1.0 (Phase 1) · **File format:** KDBX 4.1 · **License:** GPL-3.0

Vaultix is a *local-first* secrets manager: your credentials live in an encrypted
`.kdbx` file on your machine, compatible with KeePassXC and KeePassDX. Every kind of
credential (login, card, passkey, SSH key, Wi-Fi, secure note…) gets the presentation
it deserves instead of a generic username/password form.

This manual covers installation, day-to-day use and troubleshooting. The internal
architecture and flow diagrams live in [ARQUITECTURA.md](ARQUITECTURA.md); the project
status in [PLAN-FASE-1.md](PLAN-FASE-1.md). Versión en español:
 [MANUAL-USUARIO.md](MANUAL-USUARIO.md).

---

## 1. Installation

### Linux (AppImage)

1. Download `Vaultix_0.1.0_amd64.AppImage`.
2. Make it executable (`chmod +x`) and run it, or double-click it if your desktop
   allows it.

System requirements:

- Ubuntu 24.04 or later (the binary is built against glibc 2.39).
- `libwebkit2gtk-4.1-0` (the system WebView; it is not bundled in the AppImage).
- `libfuse2t64` (on Ubuntu 22.04 the equivalent package is `libfuse2`). If you cannot
  install FUSE, run:
  `./Vaultix_0.1.0_amd64.AppImage --appimage-extract-and-run`

> `deb`/`rpm`/`pacman` packages are intentionally not published: the AppImage is the
> format the built-in updater reuses.

### Windows

Run the MSI or NSIS installer. Both are compatible with automatic updates.

### macOS

Open the DMG and drag the app to Applications, or run the `.app` directly.

### From source

Requirements: Node.js 22+, npm 10+, stable Rust and the Tauri 2 prerequisites for
your platform (on Linux: `webkit2gtk-4.1`, `libgtk-3`, `libxdo`).

```bash
npm install
npm run tauri dev        # development
npm run tauri build      # packaging
```

---

## 2. First launch: create or open a vault

On startup Vaultix shows the **lock screen**:

![Vaultix lock screen](img/en-lock-screen.png)

- **Recent files:** the last 8 opened files, with name and date.
- **Browse…:** native dialog to pick any `.kdbx` file.
- **Create new file:** wizard to create a new vault with a master password (and an
  optional keyfile).
- **File library** (magnifier icon): lists recent KDBX bases; each row has an action
  to **move the file to the system trash** (it is never permanently deleted) and the
  list refreshes afterwards. The vault that is currently open cannot be trashed.

To unlock you need:

1. The vault's **master password**.
2. **Keyfile (optional):** binary or hexadecimal file. The format selector includes
   «Auto-detect» (the default): Vaultix tries to decode the content as hexadecimal and,
   if it is not, uses the raw bytes. The format that works is remembered per vault.
   KeePassXC warns «old key file format» with hexadecimal keyfiles: use binary keyfiles
   to interoperate without warnings.

If something is wrong, Vaultix reports that the password or keyfile is incorrect; the
vault never opens half-way.

> **Phone passkeys and hardware keys:** real unlock methods (WebAuthn with the PRF
> extension); enroll them in Settings → Security and they unlock the vault without the
> master password (see "Vault passkeys" in the Security section). The **YubiKey** tab
> reuses the same ceremony: connect a YubiKey 5 (firmware 5.4+) or any PRF-capable key
> and the browser will offer it in the picker.

### Remember the password in the system keychain

The lock screen (and the creation wizard) have a **«Remember password in the system
keychain»** checkbox. When checked, Vaultix stores the password in your operating
system's credential store:

- **Linux:** Secret Service (GNOME Keyring, KWallet…)
- **macOS:** Keychain
- **Windows:** Credential Manager

Next time you pick that file, the password is pre-filled. You can stop remembering it
by unchecking the box when unlocking (Vaultix deletes the stored entry). Vaultix never
copies the password to disk on its own: it only uses the system keychain.

### Unlock cost

Every open and every save re-derives the key with **Argon2id** (the KDF of the KDBX
format). With the current production parameters this takes **roughly half a second to
a second** on a modern machine: that is the price of security and it is normal.

---

## 3. The interface

With the vault open you'll see:

![Vaultix main window](img/en-main-window.png)

- **Topbar:** search (`Ctrl+K` / `⌘K`), **Security** menu, language selector (ES/EN),
  light/dark theme, **Settings** gear, **Documentation** (opens this manual inside the
  app, see figure below) and, when a new version exists, the update banner.
- **Sidebar:** categories (Access, Finance, Identity, Keys & certs., Notes & others),
  **All**, **Favorites**, your KDBX vault's **folders** (nested tree with counters)
  and your entries' **tags**.
- **Entry list:** title, subtitle and template of each entry.
- **Detail panel:** the selected entry's card with its fields, copy/reveal buttons,
  TOTP, links and the Wi-Fi panel when applicable.

**Tags:** clicking a tag in the sidebar filters the list by it (click again to
clear the filter). Right-clicking a tag opens its menu: «Rename tag…» renames it
across all entries at once and «Delete tag…» removes it from all entries (after
confirmation).

![In-app documentation](img/en-docs-modal.png)

**Double-clicking** an entry can copy its URL or open it in the browser
(configurable in Settings → Entry Management; nothing by default).

**Right-clicking** an entry opens a custom menu: copy username, copy password,
add/remove favorite, edit, and delete (the last one asks for confirmation).

---

## 4. Entries: create, edit and delete

### Create

1. Press the new-entry button.
2. Pick a **template** (16 built-in, see §5) and type a title.
3. Fill in the fields in the editor and save.

Templates are also **auto-detected** when opening files created by other apps:
Vaultix infers the template from characteristic fields (SSID/BSSID for Wi-Fi,
`KPEX_PASSKEY_*` fields for passkeys, etc.).

### Folders

To move an entry between folders, drag it from the list and drop it on the target
folder in the sidebar (dropping it on the «Folders» section, outside any folder,
returns it to the root). You can also change it from the «Folder» selector in the
edit form. While dragging, folders show a dashed outline and the one under the
cursor is highlighted.

KDBX files organize their entries into **folders** (groups). Vaultix shows them as
a nested tree in the sidebar:

- Click a folder to see only its entries; click it again to clear the filter.
- **New folder** creates a folder; if a folder is selected, the new one is created
  inside it, so you can nest them.
- When creating or editing an entry, the **Folder** selector picks which folder it
  belongs to; **Root** leaves it at the top level.
- **Right-clicking** a folder opens a menu with **New subfolder**, **Rename**,
  **Clone** (copies the folder with its content next to the original) and **Delete**
  (asks for confirmation and removes its content); on the recycle bin it also offers
  **Empty recycle bin**.

Folders live inside the KDBX file, so they survive opening the vault with KeePass,
KeePassXC or KeePassDX.

### Edit

- Every template field is editable, plus any **custom fields** you add (add, remove
  and reorder).
- Sensitive fields (password, TOTP, secret…) are masked; use the reveal button to see
  them and the copy button to send them to the clipboard.
- Non-sensitive text fields offer **autocomplete suggestions** with values already
  used in other entries (usernames, emails, phones…). Passwords and other secrets are
  never suggested.
- The **Save** button disables itself and shows "Saving changes" until the file is
  fully written.

### Delete

Every entry has a delete action. By default Vaultix asks for **confirmation** (the
"Ask for confirmation before deleting an entry" setting in Settings → Entry
Management). Deletion is persisted to the file immediately.

The edit form offers two buttons: **Move to recycle bin** (recyclable, recoverable
with «Restore») and **Delete entry** (permanent, always confirmed). The context menu
and the keyboard shortcut move to the recycle bin.

### Recycle bin

If the file has a recycle bin (created by KeePass, KeePassXC or KeePassDX and stored
in the KDBX file itself), deleting an entry **does not destroy it**: it moves to the
recycle bin, which appears in the sidebar with its icon and counter, like in the
other apps.

- Deleting an entry that is already inside the recycle bin, or when the file doesn't
  have one (or has it disabled), deletes it **permanently**.
- Inside the recycle bin, the entry detail shows **Restore**: it goes back to the
  folder it lived in before being deleted (if known in the session; otherwise to the
  root).
- **Empty recycle bin** permanently deletes everything inside (asks for confirmation).
- No new entries are created inside the recycle bin, and, like KeePass, it takes no
  part in search or Auto-Type.

### Automatic saving

There is no "save all" button: **every operation is persisted on its own**, atomically
(create, edit, delete, template changes). Close the app or lose power mid-operation:
the file is never left half-written.

### Auto-Type

Press `Ctrl/Cmd+Alt+A` (works while the app is minimized or in the background) and a
dialog listing the vault's entries opens. Pick one and, after 0.7 seconds, Vaultix
types into the focused window: **username, Tab and password** (the entry template's
`username` or `user` and `password` fields). Use it in any login form: focus the
target window, press the shortcut and pick the entry.

Notes:

- On Linux it uses XTest and requires an **X11** session; **Wayland** is unsupported
  (the system does not allow injecting synthetic key events).
- On Windows and macOS typing covers the full unicode character set.
- The shortcut is fixed; if the operating system reports it as already taken by
  another application, the dialog will not open.

---

## 5. Built-in templates

| Category | Templates |
| --- | --- |
| Access | Login (username, password, URL, **TOTP**), Passkey, API key, SSH key |
| Finance | Credit card, Bank account |
| Identity | Identity, Passport, Driver's license |
| Keys & certs. | Certificate, Recovery codes, Software license |
| Notes & others | Secure note, Database, Wi-Fi, Custom |

Details that matter:

- **TOTP (Login template):** paste the secret or an `otpauth://` URI; Vaultix shows
  the current code with a countdown. KeePassXC/KeePassDX read it as `TOTP Seed`.
- **Passkey:** stored in the `KPEX_PASSKEY_*` format, recognized by KeePassXC and
  KeePassDX 4.2+ as a native passkey.
- **Wi-Fi:** generates a downloadable **`WIFI:` QR code** (so a phone can connect by
  scanning it) and a **Connect** button that uses the machine's Wi-Fi (NetworkManager
  on Linux, `networksetup` on macOS, `netsh` on Windows). If the network is already
  configured on the machine, Vaultix tells you instead of reconnecting.
- **Custom:** a blank template for your own fields; you can save it as a reusable
  template from the template designer. Designer templates are persisted in the
  system configuration directory and stay available across every vault and session.

---

## 6. Search and navigation

- The topbar search (`Ctrl+K` / `⌘K`, shortcut configurable) filters by **title, tags
  and non-sensitive fields**. Sensitive fields are never indexed for search.
- The sidebar filters by **category**, **favorites** and **tags**.
- Mark an entry as a **favorite** to keep it at hand; the marker travels inside the
  file and is visible (and harmless) in KeePassXC/KeePassDX.

---

## 7. Settings

Opened from the topbar gear. Five tabs:

![Settings General tab](img/en-settings-general.png)

### General

- **Language:** Spanish or English (system language is detected by default; the manual
  choice is remembered).
- **Theme:** light or dark (also toggleable from the topbar).
- **Start Vaultix with the system:** registers the app in the OS login items
  (off by default).
- **Open the last vault at startup:** if you remembered the password in the keychain,
  it unlocks the last vault used automatically on launch; otherwise it stays
  preselected (off by default).
- **Show entries expiring within:** on unlock, shows a notice with the entries whose
  expiry date falls within that window (off by default).
- **Show autocomplete suggestions in fields:** enables suggestions with values already
  used in other entries (on by default).
- **Vault KDF parameters:** read-only (iterations, memory, parallelism) and the
  **«Re-derive key…»** button to change them (see §9).
- **Backups:** enable/disable, destination directory, number to keep and name format
  (see §8).

### Security

![Settings Security tab](img/en-settings-security.png)

- **Clear the clipboard after:** disabled (default), 10, 20, 30 or 60 seconds. When
  you copy a field, Vaultix writes an empty string to the clipboard once the chosen
  time expires.
- **Lock on inactivity:** closes the vault session after that time without keyboard or
  mouse activity (1, 5, 10, 15, 30 or 60 minutes; 15 by default). "Disabled" turns the
  inactivity lock off.
- **Lock the vault when the window is minimized:** minimizing the window closes the
  vault session (off by default).
- **Lock the vault when the system session is locked:** locking your user session in
  the operating system closes the vault session. Detection is available on Linux,
  macOS and Windows.
- **SSH agent (functional KeeAgent equivalent, v1):** starts a local SSH agent that
  exposes the ed25519 SSH keys (OpenSSH PEM format, no passphrase) of the open vault
  on a unix socket; point `SSH_AUTH_SOCK` to the path it shows. It stops by itself
  when the vault locks. Linux and macOS only.
- **Hide TOTP in the entry detail** and **Hide notes in the entry detail:** hide those
  blocks from the detail panel (useful when sharing your screen); the data stays in
  the file.

### Shortcuts

![Settings Shortcuts tab](img/en-settings-shortcuts.png)

- **Search in the vault** (`Ctrl/Cmd+K`) and **Lock the vault** (`Ctrl/Cmd+Shift+L`)
  work anywhere in the app. **Open settings** (`Ctrl/Cmd+,`) and **Open documentation**
  (`Ctrl/Cmd+Shift+D`) also work anywhere and come in handy with the toolbar hidden.
- On the selected entry: **New entry** (`Ctrl/Cmd+N`), **Delete the selected entry**
  (`Ctrl/Cmd+Shift+Backspace`), **Copy the password** (`Ctrl/Cmd+Shift+C`), **Copy the
  username** (`Ctrl/Cmd+Shift+U`) and **Toggle favorite** (`Ctrl/Cmd+Shift+F`). These
  are ignored while you type in a text field so they don't fight the editor.
- Navigation and editing: **Next entry** (`Alt+↓`), **Previous entry** (`Alt+↑`),
  **Edit entry** (`Ctrl/Cmd+E`) and **Reload vault from disk** (`Ctrl/Cmd+R`, forces
  reading the file from disk; the watcher already does this on external changes).
- You can record a new combination (requires `Ctrl`/`⌘` as a modifier), disable a
  shortcut or restore its default.
- The **Auto-Type** global shortcut (`Ctrl/Cmd+Alt+A`) also works while the app is
  minimized or in the background; the rest need the window focused.

### Entry Management

![Settings Entry Management tab](img/en-settings-entries.png)

- **Ask for confirmation before deleting an entry** (on by default). The delete
  shortcut respects this confirmation.
- **Double-click action:** none / copy the URL / open in the browser.

### Interface

![Settings Interface tab](img/en-settings-ui.png)

- **Font size:** small, medium (default) or large.
- **Toolbar button style:** icons only (default) or icons with text: shows labels
  next to the topbar icons (language, theme, documentation, settings).
- **Show passwords in color:** colors the revealed password by its strength
  (red → orange → green); on by default.
- **Use monospaced font for notes:** shows long text fields (notes, private keys) with
  a monospaced font.
- **Minimize instead of exiting when the window is closed:** closing the window hides
  the app instead of quitting it (off by default).
- **Hide the window when minimized:** on minimize, the window disappears and only the
  tray icon remains; show it again from there (off by default).
- **Show the system tray icon:** enables or disables the tray icon (its menu shows or
  hides the window, locks the vault, opens settings and documentation, and quits).
- **Show the toolbar:** unchecking it hides the topbar; settings and documentation stay
  reachable with the `Ctrl/Cmd+,` and `Ctrl/Cmd+Shift+D` shortcuts or from the tray menu.
- **Reset settings to default…:** restores every setting to its initial value (asks
  for confirmation before applying).

KeePassXC options that don't apply or come later: toolbar movability (the Vaultix
topbar is fixed), menubar (Vaultix has none), browser integration, KeeShare and
Secret Service (full Phase 2/3 features).

**System tray:** Vaultix shows a tray icon with five actions: show or hide the
window, lock the vault, open settings, open documentation, and quit. When an entry's
double-click action is "open in
browser", the window hides to the tray after opening the link, whenever the desktop
environment provides a tray. The menu is translated along with the interface language,
and the icon can be disabled in Settings → Interface.

Interface preferences are stored in the app profile (`localStorage`); backup settings
and the remembered key live in the system configuration directory.

### Data

Settings → **Data** moves vault content in and out of Vaultix:

- **Export CSV:** copies every entry to a KeePassXC-compatible CSV (`Title`,
  `Username`, `Password`, `URL` and `Notes` columns). **Passwords are exported in
  plain text:** store the file where it belongs and delete it afterwards.
- **Export JSON:** copies every entry with full fidelity (custom fields, tags,
  favorites and template). Useful for backups or migrations.
- **Import CSV / Import JSON:** appends the file's entries to the end of the open
  vault. The CSV requires a `Title` column and creates each row with the *login*
  template; the JSON must be one exported by Vaultix (or with the same shape).

Import does not merge or drop duplicates: it appends new entries and saves the vault
(with an automatic backup if enabled in Settings → General).

### Azure Key Vault (optional)

Settings → **Azure Key Vault** connects Vaultix to Azure Key Vault optionally through
**Azure CLI** (`az`). The session is managed by Azure CLI: clicking "Sign in to Azure"
opens the browser and `az` stores the session on your machine. **Vaultix does not keep
Azure credentials** and the integration does not affect offline mode: if you never open
the tab, nothing happens.

Requirements:

- [Azure CLI](https://learn.microsoft.com/cli/azure/install-azure-cli) installed (the
  tab guides you if it is missing).
- An active session: "Sign in to Azure" from the tab or `az login` in a terminal.

What you can do from the tab:

- **Browse:** pick the subscription (the default one may have no vaults), see the Key
  Vaults you have access to and expand each one to view its secrets (name and state;
  values are not read until you import them).
- **Search:** the "Search vaults and secrets…" field filters instantly by vault name and
  secret name (vaults with matches show a counter); if the secrets are not listed yet,
  "Search secrets in all vaults" scans the remaining ones —with progress, cancel and
  caching— and flags the matching vaults.
- **Filter within a vault:** expanding a Key Vault shows "Filter loaded secrets…" —
  it instantly narrows the already-downloaded list (with a `shown/total` counter),
  handy for vaults with many secrets; it does not query Azure again. Typing shows
  **suggestions** from the loaded secret names; picking one sets the filter to it.
- **Switch account:** "Switch account" closes the Azure CLI session (`az logout`) and
  shows the sign-in button again so you can pick another account in the browser.
- **Import:** one by one, every secret of a vault, or every secret of every vault
  (sequential, with progress and cancel; disabled secrets are skipped). Each secret
  creates an entry with the *Azure Key Vault secret* template: protected and copyable
  value, source Key Vault, identifier (URL), content type, the secret's **tags** (as a
  `Tags` field and as entry tags) and Azure dates (created, updated, active from and
  expires).
- **Update:** if a secret is already imported (the «imported» badge), the «Update in
  the app» button reads it from Azure again and updates the entry; «Import all» also
  updates already-imported ones instead of duplicating.
- **Upload secrets to Azure:** the edit form of an entry with the *Azure Key Vault
  secret* template has the «Azure Key Vault» section: **Subscription** and **Key Vault**
  pickers (like the import flow) that fill the entry's *Key Vault* field and also store
  the chosen subscription (used when uploading so the token is requested in the right
  tenant), and the «Upload to Azure Key Vault» button writes the entry's current value
  (the *Secret value* field) to that Key Vault, with the tags from the *Tags* field
  (name: value pairs, one per line), via `az keyvault secret set --tags`. Requires write
  permissions on the target vault (e.g. the *Key Vault Secrets Officer* role); if you
  lack them, Azure's error is shown verbatim. Note: the `az` CLI always stamps the
  `file-encoding` tag (utf-8 by default) on every `secret set --file` and it cannot be
  suppressed there; Vaultix **removes it automatically** right after writing and ignores
  it when comparing and merging tags, so it never ends up on your secrets or pollutes
  comparisons.
  Entries saved before this change are cleaned up automatically: Vaultix drops the
  `file-encoding` line from the *Tags* field when you save the entry (or when you use
  «Compare and update from Azure» and save). KeePassDX and mobile read the KDBX
  directly, so the tag disappears from there once you re-sync the vault.
  If the value did not change and you only modified the tags, **no new version is
  created**: Vaultix merges them with the ones already in the cloud and updates them on
  the current version via `az keyvault secret set-attributes` (it announces «Tags
  updated on the current version…»); if the tags also match, it announces the secret is
  already in sync.
  After a successful upload, Vaultix re-reads the secret and
  fills the form's Identifier, Content type, dates and Tags fields (including
  `file-encoding`); they are stored when you press «Save changes». The value's copy
  button also works in the edit form.
  The «Compare and update from Azure» button compares the local entry with the Azure
  secret (value, tags, content type, identifier and dates): if they match it says so,
  and if they differ it overwrites the form's fields with the cloud's values (the cloud
  is the source of truth). Changes are stored when you press «Save changes».

Values only leave your machine through Azure CLI when you import (read) or add (write),
and imported secrets stay encrypted in the open `.kdbx`.

---

## 8. Backups

Before **every** save (creating/editing/deleting entries or saving the vault),
Vaultix can copy the current file to a backup directory:

- **Directory:** by default, the vault's own directory; configurable with a picker.
- **Number to keep:** how many copies to retain; `0` keeps all of them.
- **Name format:** supports the placeholders `{name}` (vault name), `{date}`, `{time}`
  and `{ext}`.

Rotation deletes the oldest copies and **never touches the original file**. A failure
to create a copy never blocks a save. Key re-derivation (§9) additionally creates its
own timestamped copy next to the file.

---

## 9. Security

### Locking

- **Manual:** the "Lock the vault" shortcut (`Ctrl/Cmd+Shift+L` by default).
- **On inactivity:** the topbar **Security** menu. Configurable timeout (off, 1, 5,
  10 — default —, 30 or 60 minutes). When it fires, the session closes and the lock
  screen returns.
- **On system session lock:** if you lock your desktop session, Vaultix locks
  too (Linux, macOS and Windows).

When locked, the derived key is dropped from memory; getting back in requires the
password (or the keychain, if you remembered it).

### Re-derive the key (change the KDF parameters)

The Argon2id parameters are fixed in the file when it is created. From
**Settings → General → Re-derive key…** you can harden or lighten the KDF (iterations,
MiB of memory, parallelism) without changing your password:

1. Vaultix pauses external-change detection (and the automatic reload).
2. It creates a timestamped copy (`.kdbx.bak-<date>`) next to the file.
3. It re-encrypts the vault with the new parameters and saves it.
4. If anything fails, it restores and informs you.

The parameters travel inside the file itself, so KeePassXC and KeePassDX can still
open it.

### Vault passkeys (WebAuthn PRF unlock)

Besides the master password, the vault can be unlocked with a **system passkey**
(phone with QR code, Windows Hello, Touch ID…):

1. With the vault open, go to **Settings → Security → Vault passkeys** and press
   **«Enroll passkey…»**. The system browser opens with the WebAuthn ceremony; the
   passkey provider must expose the **PRF extension** (`hmac-secret`) — not all do
   (see below).
2. Vaultix asks the authenticator for a PRF output and derives a key from it
   (HKDF-SHA256) that **wraps the master password and keyfile with AES-256-GCM**. The
   blob lives in a sidecar `<file>.vaultix` next to the `.kdbx`, bound to the vault
   UUID and the credential (AAD); without the sidecar and the correct PRF output the
   blob is unreadable.
3. To unlock, pick the **Passkey** method on the lock screen and press **"Use phone
   passkey"**: the browser opens, the authenticator returns the PRF output, Vaultix
   unwraps the credential and opens the vault.
4. **Remove** deletes a passkey from the sidecar; revoking the last one deletes the
   sidecar.

**Pick the right provider on the phone.** Scanning the QR opens the system passkey
sheet, and the chosen provider decides whether the ceremony works. Measured on a
S25 Ultra (One UI): **Samsung Pass does not expose `hmac-secret`** and the ceremony
fails; **Google Password Manager does** (32-byte PRF output, verified for both
enrollment and unlock). If several providers appear, tap **"More options"** and pick
Google Password Manager or a PRF-capable security key (e.g. YubiKey 5).

**If the ceremony fails**, try **Settings → Security → "Diagnose PRF…"**: a test
ceremony that does not touch the vault and reports whether the provider exposes PRF
on registration (`create`) and authentication (`assert`/`get`), along with the
authenticator flags.

Notes:

- The passkey does **not replace** the master password: it protects it. If you lose
  access to the passkey, you can still open the vault with password or keyfile.
- Each vault has its own PRF salt and its own passkeys; the sidecar is per `.kdbx`
  file.
- The system browser is used (not the embedded webview) because it is the only one
  with isolated access to the system authenticator.
- WebAuthn is a Baseline technology (supported by all modern browsers). The PRF
  extension works fully in Firefox from v135 (partial from v111); the hybrid QR
  link, on the other hand, is a Chromium-based-browser capability.

### External file changes

If another program (or you, from KeePassXC) modifies the open `.kdbx`, Vaultix
detects it within ~2 seconds and **reloads the file automatically**, reusing the
already-derived key (no password prompt). Your selection is preserved and the
entries update on screen.

If the vault has unsaved changes or an edit is in progress, Vaultix warns instead
of reloading: your changes win and the external version is overwritten when you
save. To keep the external version, close and reopen the vault without saving.

### What Vaultix stores and where

- **In the `.kdbx` file:** all your entries, encrypted with AES-256 and a key derived
  by Argon2id from your password (+ optional keyfile).
- **In the system keychain:** only the master password, if you checked "Remember".
- **In the app configuration directory:** recents (`recent.json`), backup settings
  (`backups.json`) and interface preferences. Nothing else; no telemetry.

---

## 10. Updates

When a new version is available, the topbar shows a banner with options to **check**
for and **install** the update (the flow depends on the installation format; on Linux
it reuses the AppImage).

---

## 11. Troubleshooting

| Symptom | What to do |
| --- | --- |
| AppImage won't start: FUSE error | Install `libfuse2t64` or run with `--appimage-extract-and-run`. |
| AppImage won't start: missing WebKit | Install `libwebkit2gtk-4.1-0`. |
| "Wrong password or keyfile" when opening | Check the master password and that the keyfile (raw or hex) is the right one. There is no recovery without the password: the encryption is part of the format. |
| Vault won't open after moving it | Use "Browse…" to point at the new path, or the recent file if it is still listed. |
| File looks corrupted | Restore the newest copy from your backup directory (§8) or the timestamped copy created by KDF re-derivation (§9). |
| "Remember password" doesn't work | The system keychain must be available (on Linux: a session with an active Secret Service; in environments without a keychain the checkbox disables itself). |
| External-change notice appears for no reason | It fires when another process touches the file; Vaultix's own saves never trigger it. Vaultix reloads by itself; a notice instead of a reload means unsaved changes or an edit in progress. |
| Wi-Fi connection fails | Check that `nmcli` (Linux), `networksetup` (macOS) or `netsh` (Windows) is available and that the entry has the correct SSID and password. |

---

## 12. Compatibility with KeePassXC and KeePassDX

Vaultix reads and writes real KDBX 4.1: you can open your vaults in KeePassXC,
KeePassDX (Android) or classic KeePass with the guarantees of the format. The point-by-point
verification procedure is in [INTEROP-MATRIZ.md](INTEROP-MATRIZ.md), including known
behaviors (`vaultix.*` markers visible as custom fields, slugified labels, binary
attachments out of scope for this phase).