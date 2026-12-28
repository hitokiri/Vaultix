pub mod error;
pub mod keys;
pub mod passkey;
pub mod vault;

pub use crate::error::CoreError;
pub use crate::keys::{KeySource, MasterKey};
pub use crate::passkey::{PasskeyRecord, PasskeySidecar, VaultSecret};
pub use crate::vault::{KdfParams, Vault};
