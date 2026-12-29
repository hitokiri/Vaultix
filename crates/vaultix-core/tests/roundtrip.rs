use std::path::{Path, PathBuf};

use chrono::NaiveDate;
use keepass::{
    DatabaseVersion,
    db::{CustomDataItem, CustomDataValue, Database, Entry, fields},
};
use vaultix_core::{CoreError, KdfParams, KeySource, MasterKey, Vault};

const PASSWORD: &str = "correct horse battery staple";
const INTEROP_40_PASSWORD: &str = "interop-2026-prueba";
const KDBX4_MAGIC: [u8; 8] = [0x03, 0xd9, 0xa2, 0x9a, 0x67, 0xfb, 0x4b, 0xb5];

fn test_kdf() -> KdfParams {
    KdfParams {
        iterations: 1,
        memory_bytes: 1024 * 1024,
        parallelism: 1,
    }
}

fn temp_path(tag: &str, ext: &str) -> PathBuf {
    let mut path = std::env::temp_dir();
    path.push(format!("vaultix-core-{tag}-{}.{ext}", std::process::id()));
    path
}

fn write_keyfile(tag: &str, fill: u8) -> PathBuf {
    let path = temp_path(tag, "key");
    std::fs::write(&path, vec![fill; 32]).unwrap();
    path
}

fn custom_string(value: &str) -> CustomDataItem {
    CustomDataItem {
        value: Some(CustomDataValue::String(value.to_owned())),
        last_modification_time: Some(
            NaiveDate::from_ymd_opt(2026, 1, 2)
                .unwrap()
                .and_hms_opt(3, 4, 5)
                .unwrap(),
        ),
    }
}

fn populate(db: &mut Database) {
    db.meta.database_name = Some("Vaultix Test".to_owned());
    db.meta.generator = Some("Vaultix".to_owned());
    db.meta
        .custom_data
        .insert("vaultix.schema".to_owned(), custom_string("1"));

    let mut root = db.root_mut();
    root.name = "Vaultix".to_owned();

    let mut entry = root.add_entry();
    entry.set_unprotected(fields::TITLE, "GitHub");
    entry.set_unprotected(fields::USERNAME, "hiko@example.com");
    entry.set_protected(fields::PASSWORD, "hunter2");
    entry.set_unprotected(fields::URL, "https://github.com");
    entry.set_unprotected(fields::NOTES, "line one\nline two");

    entry.set_unprotected("KPEX_PASSKEY_RELYING_PARTY", "github.com");
    entry.set_unprotected("KPEX_PASSKEY_USERNAME", "hiko@example.com");
    entry.set_unprotected("KPEX_PASSKEY_CREDENTIAL_ID", "credential-id");
    entry.set_protected(
        "KPEX_PASSKEY_PRIVATE_KEY_PEM",
        "fixture-multilinea-no-secreta\nsegunda-linea",
    );
    entry.set_protected("TOTP Seed", "JBSWY3DPEHPK3PXP");
    entry.set_unprotected("custom.unprotected", "plain text");
    entry.set_protected("custom.protected", "protected text");

    entry.tags = vec!["dev".to_owned(), "2fa".to_owned()];
    entry
        .custom_data
        .insert("vaultix.template".to_owned(), custom_string("passkey"));
    entry.custom_data.insert(
        "vaultix.binary".to_owned(),
        CustomDataItem {
            value: Some(CustomDataValue::Binary(vec![0, 1, 2, 255])),
            last_modification_time: None,
        },
    );
}

fn assert_entry_contents(entry: &Entry) {
    assert_eq!(entry.get(fields::TITLE), Some("GitHub"));
    assert_eq!(entry.get(fields::USERNAME), Some("hiko@example.com"));
    assert_eq!(entry.get(fields::PASSWORD), Some("hunter2"));
    assert_eq!(entry.get(fields::URL), Some("https://github.com"));
    assert_eq!(entry.get(fields::NOTES), Some("line one\nline two"));
    assert_eq!(entry.get("KPEX_PASSKEY_RELYING_PARTY"), Some("github.com"));
    assert_eq!(
        entry.get("KPEX_PASSKEY_CREDENTIAL_ID"),
        Some("credential-id")
    );
    assert_eq!(
        entry.get("KPEX_PASSKEY_PRIVATE_KEY_PEM"),
        Some("fixture-multilinea-no-secreta\nsegunda-linea")
    );
    assert_eq!(entry.get("TOTP Seed"), Some("JBSWY3DPEHPK3PXP"));
    assert_eq!(entry.get("custom.unprotected"), Some("plain text"));
    assert_eq!(entry.get("custom.protected"), Some("protected text"));

    assert!(entry.fields[fields::PASSWORD].is_protected());
    assert!(entry.fields["KPEX_PASSKEY_PRIVATE_KEY_PEM"].is_protected());
    assert!(entry.fields["TOTP Seed"].is_protected());
    assert!(entry.fields["custom.protected"].is_protected());
    assert!(!entry.fields[fields::USERNAME].is_protected());
    assert!(!entry.fields["custom.unprotected"].is_protected());

    assert_eq!(entry.tags, vec!["dev".to_owned(), "2fa".to_owned()]);
    assert_eq!(
        entry
            .custom_data
            .get("vaultix.template")
            .and_then(|item| item.value.as_ref()),
        Some(&CustomDataValue::String("passkey".to_owned()))
    );
    assert_eq!(
        entry
            .custom_data
            .get("vaultix.template")
            .and_then(|item| item.last_modification_time),
        Some(
            NaiveDate::from_ymd_opt(2026, 1, 2)
                .unwrap()
                .and_hms_opt(3, 4, 5)
                .unwrap()
        )
    );
    assert_eq!(
        entry
            .custom_data
            .get("vaultix.binary")
            .and_then(|item| item.value.as_ref()),
        Some(&CustomDataValue::Binary(vec![0, 1, 2, 255]))
    );
}

fn assert_db_contents(db: &Database) {
    assert_eq!(db.meta.database_name.as_deref(), Some("Vaultix Test"));
    assert_eq!(
        db.meta
            .custom_data
            .get("vaultix.schema")
            .and_then(|item| item.value.as_ref()),
        Some(&CustomDataValue::String("1".to_owned()))
    );

    let entries: Vec<_> = db.iter_all_entries().collect();
    assert_eq!(entries.len(), 1);
    let entry: &Entry = &entries[0];
    assert_entry_contents(entry);
}

fn expect_err(result: Result<Vault, CoreError>) -> CoreError {
    match result {
        Err(err) => err,
        Ok(_) => panic!("expected an error, got Ok"),
    }
}

#[test]
fn create_save_reopen_preserves_everything() {
    let path = temp_path("roundtrip", "kdbx");
    let key = MasterKey::password(PASSWORD);

    {
        let mut vault = Vault::create(&path, &key, test_kdf()).unwrap();
        populate(vault.database_mut());
        assert!(vault.is_dirty());
        vault.save().unwrap();
        assert!(!vault.is_dirty());
    }

    let bytes = std::fs::read(&path).unwrap();
    assert_eq!(&bytes[..8], &KDBX4_MAGIC);
    assert!(!path.with_extension("kdbx.tmp").exists());

    let vault = Vault::open(&path, &key).unwrap();
    assert_eq!(vault.path(), Path::new(&path));
    assert!(matches!(
        vault.database().config.version,
        DatabaseVersion::KDB4(1)
    ));
    assert_db_contents(vault.database());

    std::fs::remove_file(&path).ok();
}

#[test]
fn save_upgrades_kdbx40_vaults_to_kdbx41() {
    let path = temp_path("upgrade-40", "kdbx");
    std::fs::copy("tests/resources/interop_kdbx40.kdbx", &path).unwrap();
    let key = MasterKey::password(INTEROP_40_PASSWORD);

    let mut vault = Vault::open(&path, &key).unwrap();
    assert_eq!(vault.database().config.version, DatabaseVersion::KDB4(0));
    vault.save().unwrap();

    let reopened = Vault::open(&path, &key).unwrap();
    assert_eq!(reopened.database().config.version, DatabaseVersion::KDB4(1));
    assert_eq!(reopened.database().iter_all_entries().count(), 7);

    std::fs::remove_file(&path).ok();
}

#[test]
fn wrong_password_is_rejected() {
    let path = temp_path("wrong-password", "kdbx");
    let key = MasterKey::password(PASSWORD);

    let mut vault = Vault::create(&path, &key, test_kdf()).unwrap();
    populate(vault.database_mut());
    vault.save().unwrap();

    let err = expect_err(Vault::open(&path, &MasterKey::password("wrong password")));
    assert!(matches!(err, CoreError::IncorrectKey), "got: {err:?}");

    std::fs::remove_file(&path).ok();
}

#[test]
fn wrong_keyfile_is_rejected() {
    let keyfile = write_keyfile("wrong-keyfile", 0xAA);
    let other_keyfile = write_keyfile("wrong-keyfile-other", 0xBB);
    let path = temp_path("keyfile-mismatch", "kdbx");

    let key = MasterKey::from_files(Some(PASSWORD), Some(&keyfile)).unwrap();
    let mut vault = Vault::create(&path, &key, test_kdf()).unwrap();
    vault.save().unwrap();

    let wrong = MasterKey::from_files(Some(PASSWORD), Some(&other_keyfile)).unwrap();
    let err = expect_err(Vault::open(&path, &wrong));
    assert!(matches!(err, CoreError::IncorrectKey), "got: {err:?}");

    std::fs::remove_file(&path).ok();
    std::fs::remove_file(&keyfile).ok();
    std::fs::remove_file(&other_keyfile).ok();
}

#[test]
fn password_plus_keyfile_composite_key() {
    let keyfile = write_keyfile("composite", 0xCD);
    let path = temp_path("composite", "kdbx");

    let key = MasterKey::from_files(Some(PASSWORD), Some(&keyfile)).unwrap();
    let mut vault = Vault::create(&path, &key, test_kdf()).unwrap();
    populate(vault.database_mut());
    vault.save().unwrap();

    let password_only = MasterKey::password(PASSWORD);
    let err = expect_err(Vault::open(&path, &password_only));
    assert!(matches!(err, CoreError::IncorrectKey), "got: {err:?}");

    let full = MasterKey::from_files(Some(PASSWORD), Some(&keyfile)).unwrap();
    let vault = Vault::open(&path, &full).unwrap();
    assert_db_contents(vault.database());

    std::fs::remove_file(&path).ok();
    std::fs::remove_file(&keyfile).ok();
}

#[test]
fn empty_key_is_rejected() {
    let path = temp_path("empty-key", "kdbx");
    let key = MasterKey::password(PASSWORD);
    let mut vault = Vault::create(&path, &key, test_kdf()).unwrap();
    vault.save().unwrap();

    let err = MasterKey::new().build().unwrap_err();
    assert!(matches!(err, CoreError::EmptyKey), "got: {err:?}");

    let empty = MasterKey::new();
    let err = expect_err(Vault::open(&path, &empty));
    assert!(matches!(err, CoreError::EmptyKey), "got: {err:?}");

    std::fs::remove_file(&path).ok();
}

#[test]
fn default_kdf_produces_openable_file() {
    let path = temp_path("default-kdf", "kdbx");
    let key = MasterKey::password(PASSWORD);

    let mut vault = Vault::create(&path, &key, KdfParams::default()).unwrap();
    vault.save().unwrap();

    let vault = Vault::open(&path, &key).unwrap();
    assert_eq!(vault.database().num_entries(), 0);

    std::fs::remove_file(&path).ok();
}
