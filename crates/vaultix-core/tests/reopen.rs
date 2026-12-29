use std::path::PathBuf;

use keepass::db::fields;
use vaultix_core::{KdfParams, MasterKey, Vault};

const PASSWORD: &str = "correct horse battery staple";
const OTHER_PASSWORD: &str = "otra contraseña";

fn test_kdf() -> KdfParams {
    KdfParams {
        iterations: 1,
        memory_bytes: 1024 * 1024,
        parallelism: 1,
    }
}

fn temp_path(tag: &str) -> PathBuf {
    let mut path = std::env::temp_dir();
    path.push(format!("vaultix-core-{tag}-{}.kdbx", std::process::id()));
    path
}

fn add_entry(vault: &mut Vault, title: &str) {
    let mut root = vault.database_mut().root_mut();
    let mut entry = root.add_entry();
    entry.set_unprotected(fields::TITLE, title);
}

fn titles(vault: &Vault) -> Vec<String> {
    vault
        .database()
        .iter_all_entries()
        .map(|entry| entry.get(fields::TITLE).unwrap_or_default().to_owned())
        .collect()
}

#[test]
fn reopen_refleja_un_cambio_externo_reutilizando_la_llave() {
    let path = temp_path("reopen-external");
    let key = MasterKey::from_files(Some(PASSWORD), None).expect("master key");

    let mut vault = Vault::create(&path, &key, test_kdf()).expect("create");
    add_entry(&mut vault, "primera");
    vault.save().expect("save");

    let mut external = Vault::create(&path, &key, test_kdf()).expect("create externo");
    add_entry(&mut external, "segunda");
    external.save().expect("save externo");

    let reloaded = vault.reopen().expect("reopen");
    assert!(!reloaded.is_dirty());
    assert_eq!(titles(&reloaded), vec!["segunda".to_owned()]);

    let _ = std::fs::remove_file(&path);
}

#[test]
fn reopen_falla_si_el_archivo_desaparece() {
    let path = temp_path("reopen-missing");
    let key = MasterKey::from_files(Some(PASSWORD), None).expect("master key");

    let mut vault = Vault::create(&path, &key, test_kdf()).expect("create");
    vault.save().expect("save");
    std::fs::remove_file(&path).expect("remove");

    assert!(vault.reopen().is_err());

    let _ = std::fs::remove_file(&path);
}

#[test]
fn reopen_falla_con_una_llave_distinta() {
    let path = temp_path("reopen-foreign");
    let key = MasterKey::from_files(Some(PASSWORD), None).expect("master key");
    let other = MasterKey::from_files(Some(OTHER_PASSWORD), None).expect("master key");

    let mut vault = Vault::create(&path, &key, test_kdf()).expect("create");
    vault.save().expect("save");

    let foreign = Vault::create(&path, &other, test_kdf()).expect("create ajena");
    assert!(foreign.reopen().is_err());

    let _ = std::fs::remove_file(&path);
}
