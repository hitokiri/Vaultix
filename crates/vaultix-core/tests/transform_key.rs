use std::path::PathBuf;

use keepass::config::KdfConfig;
use vaultix_core::{KdfParams, MasterKey, Vault};

const PASSWORD: &str = "correct horse battery staple";

fn temp_path(tag: &str) -> PathBuf {
    let mut path = std::env::temp_dir();
    path.push(format!(
        "vaultix-core-transform-{tag}-{}.{ext}",
        std::process::id(),
        ext = "kdbx"
    ));
    path
}

fn kdf_of(vault: &Vault) -> (u64, u64, u32) {
    match &vault.database().config.kdf_config {
        KdfConfig::Argon2id {
            iterations,
            memory,
            parallelism,
            ..
        } => (*iterations, *memory, *parallelism),
        other => panic!("KDF inesperado: {other:?}"),
    }
}

#[test]
fn transform_key_re_derives_and_re_encrypts_with_the_new_parameters() {
    let path = temp_path("main");
    let key = MasterKey::password(PASSWORD);
    let mut vault = Vault::create(
        &path,
        &key,
        KdfParams {
            iterations: 1,
            memory_bytes: 1024 * 1024,
            parallelism: 1,
        },
    )
    .expect("create");
    assert_eq!(kdf_of(&vault), (1, 1024 * 1024, 1));

    vault
        .transform_key(KdfParams {
            iterations: 2,
            memory_bytes: 2 * 1024 * 1024,
            parallelism: 1,
        })
        .expect("transform");

    assert_eq!(kdf_of(&vault), (2, 2 * 1024 * 1024, 1));
    assert!(!vault.is_dirty());

    let reopened = Vault::open(&path, &key).expect("reopen with the same password");
    assert_eq!(kdf_of(&reopened), (2, 2 * 1024 * 1024, 1));

    std::fs::remove_file(&path).ok();
}

#[test]
fn transform_key_is_reversible_and_keeps_working_with_the_same_password() {
    let path = temp_path("reversible");
    let key = MasterKey::password(PASSWORD);
    let mut vault = Vault::create(
        &path,
        &key,
        KdfParams {
            iterations: 1,
            memory_bytes: 1024 * 1024,
            parallelism: 1,
        },
    )
    .expect("create");

    vault
        .transform_key(KdfParams {
            iterations: 2,
            memory_bytes: 2 * 1024 * 1024,
            parallelism: 2,
        })
        .expect("transform");
    vault
        .transform_key(KdfParams {
            iterations: 1,
            memory_bytes: 1024 * 1024,
            parallelism: 1,
        })
        .expect("transform back");

    let reopened = Vault::open(&path, &key).expect("reopen");
    assert_eq!(kdf_of(&reopened), (1, 1024 * 1024, 1));

    std::fs::remove_file(&path).ok();
}
