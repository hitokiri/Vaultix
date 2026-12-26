# KDBX round-trip spike

Validates that `keepass` 0.18.9 can write and reopen KDBX 4.1 while preserving:

- Standard fields, including protected `Password`.
- Arbitrary custom fields used by Vaultix templates and `KPEX_PASSKEY_*`.
- Per-field protection flags for custom fields.
- Entry tags.
- Entry custom data, both string and binary values.
- Database metadata and meta custom data.

Run:

```sh
cargo test
cargo run
```

## Findings

- KDBX 4.1 save/open round-trip works for the fields above.
- Protected custom fields stay protected; unprotected custom fields stay unprotected.
- Entry and metadata custom data survive round-trip.
- The crate's optional `challenge_response` feature is **not** KeePassXC-compatible:
  - `LocalChallenge` HMACs the KDF seed directly without the 64-byte PKCS#7 padding KeePassXC sends to a YubiKey.
  - The crate folds a challenge response directly into `SHA-256(password hash || response)`.
  - KeePassXC computes `SHA-256(static key elements || SHA-256(response))`.
  - A Vaultix YubiKey implementation should supply the raw response through a custom KDF/key path or a patched `keepass` crate rather than using `LocalChallenge`.
