# YubiKey challenge-response mock spike

Pure-Rust model of the KeePassXC YubiKey HMAC-SHA1 path, without hardware.

Implemented:

- PKCS#7-style padding to 64 bytes: append `64 - len` bytes whose value is `64 - len`.
- HMAC-SHA1 over the padded challenge.
- KeePassXC composite key:
  - Static key elements are hashed first with SHA-256.
  - Challenge responses are combined with `SHA-256(response1 || response2 || ...)`.
  - The final composite key is `SHA-256(static elements || challenge result)`.

Run:

```sh
cargo test
cargo run
```

## Compatibility note

The `keepass` crate's `challenge_response` feature is not equivalent:

- `LocalChallenge` HMACs the raw KDF seed, omitting the 64-byte padding.
- The crate hashes `SHA-256(static elements || response)` instead of `SHA-256(static elements || SHA-256(response))`.

Vaultix needs a custom key/KDF integration (or a patched crate) for YubiKey support. KeePassXC only applies challenge-response after AES-KDF for KDBX3; KDBX4+ includes it before the KDF.
