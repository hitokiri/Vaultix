use chrono::NaiveDate;
use keepass::{
    DatabaseKey,
    db::{CustomDataItem, CustomDataValue, Database, fields},
};

pub const PASSWORD: &str = "correct horse battery staple";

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

pub fn fixture() -> Database {
    let mut db = Database::new();

    db.meta.database_name = Some("Vaultix Spike".to_owned());
    db.meta.generator = Some("Vaultix KDBX round-trip spike".to_owned());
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

    db
}

pub fn save(db: &Database) -> Vec<u8> {
    let mut bytes = Vec::new();
    db.save(&mut bytes, DatabaseKey::new().with_password(PASSWORD))
        .expect("save KDBX4");
    bytes
}

pub fn open(bytes: &[u8]) -> Database {
    Database::parse(bytes, DatabaseKey::new().with_password(PASSWORD)).expect("parse KDBX4")
}

#[cfg(test)]
mod tests {
    use super::*;
    use keepass::{DatabaseVersion, db::Entry};

    #[test]
    fn round_trip_preserves_custom_fields_and_protection() {
        let before = fixture();
        let bytes = save(&before);
        assert_eq!(
            &bytes[..8],
            &[0x03, 0xd9, 0xa2, 0x9a, 0x67, 0xfb, 0x4b, 0xb5]
        );

        let after = open(&bytes);
        assert_eq!(after.config.version, DatabaseVersion::KDB4(1));
        assert_eq!(after.meta.database_name.as_deref(), Some("Vaultix Spike"));
        assert_eq!(
            after
                .meta
                .custom_data
                .get("vaultix.schema")
                .and_then(|item| item.value.as_ref()),
            Some(&CustomDataValue::String("1".to_owned()))
        );

        let entries: Vec<_> = after.iter_all_entries().collect();
        assert_eq!(entries.len(), 1);
        let entry: &Entry = &entries[0];

        assert_eq!(entry.get(fields::TITLE), Some("GitHub"));
        assert_eq!(entry.get(fields::USERNAME), Some("hiko@example.com"));
        assert_eq!(entry.get(fields::PASSWORD), Some("hunter2"));
        assert_eq!(entry.get(fields::URL), Some("https://github.com"));
        assert_eq!(entry.get(fields::NOTES), Some("line one\nline two"));
        assert_eq!(entry.get("KPEX_PASSKEY_RELYING_PARTY"), Some("github.com"));
        assert_eq!(entry.get("KPEX_PASSKEY_USERNAME"), Some("hiko@example.com"));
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
                .get("vaultix.binary")
                .and_then(|item| item.value.as_ref()),
            Some(&CustomDataValue::Binary(vec![0, 1, 2, 255]))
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
    }

    #[test]
    fn wrong_password_is_rejected() {
        let bytes = save(&fixture());
        let result = Database::parse(&bytes, DatabaseKey::new().with_password("wrong password"));
        assert!(result.is_err());
    }

    #[test]
    fn fixture_round_trip_is_structurally_equal() {
        let before = fixture();
        let after = open(&save(&before));
        assert_eq!(before, after);
    }
}
