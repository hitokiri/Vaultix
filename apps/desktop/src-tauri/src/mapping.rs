use keepass::db::{CustomDataValue, Database, Entry, fields};
use serde::Serialize;

/// Campo de una entrada, serializado para el frontend.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RpcField {
    pub key: String,
    pub value: String,
    pub protected: bool,
}

/// Entrada de la base de datos serializada para el frontend (solo lectura en M2).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RpcEntry {
    pub id: String,
    pub title: String,
    pub tags: Vec<String>,
    pub favorite: bool,
    pub template_id: Option<String>,
    pub updated_at: Option<String>,
    pub fields: Vec<RpcField>,
}

/// Serializa todas las entradas de la base (de todos los grupos) para la UI.
pub fn entries_to_rpc(db: &Database) -> Vec<RpcEntry> {
    db.iter_all_entries()
        .map(|entry| entry_to_rpc(&entry))
        .collect()
}

fn entry_to_rpc(entry: &Entry) -> RpcEntry {
    let mut rpc_fields: Vec<RpcField> = entry
        .fields
        .iter()
        .filter(|(key, _)| key.as_str() != fields::TITLE)
        .map(|(key, value)| RpcField {
            key: key.clone(),
            value: value.get().clone(),
            protected: value.is_protected(),
        })
        .collect();
    rpc_fields.sort_by(|a, b| a.key.cmp(&b.key));

    RpcEntry {
        id: entry.id().uuid().to_string(),
        title: entry.get(fields::TITLE).unwrap_or_default().to_owned(),
        tags: entry.tags.clone(),
        favorite: custom_flag(entry, "vaultix.favorite"),
        template_id: custom_string(entry, "vaultix.template"),
        updated_at: entry
            .times
            .last_modification
            .map(|time| time.and_utc().to_rfc3339()),
        fields: rpc_fields,
    }
}

fn custom_string(entry: &Entry, key: &str) -> Option<String> {
    match entry.custom_data.get(key)?.value.as_ref()? {
        CustomDataValue::String(text) => Some(text.clone()),
        CustomDataValue::Binary(_) => None,
    }
}

fn custom_flag(entry: &Entry, key: &str) -> bool {
    custom_string(entry, key).is_some_and(|value| value == "true")
}

#[cfg(test)]
mod tests {
    use keepass::db::{CustomDataItem, CustomDataValue, Database, fields};

    use super::{RpcEntry, entries_to_rpc};

    fn custom_string(value: &str) -> CustomDataItem {
        CustomDataItem {
            value: Some(CustomDataValue::String(value.to_owned())),
            last_modification_time: None,
        }
    }

    fn sample_db() -> Database {
        let mut db = Database::new();
        let mut root = db.root_mut();

        let mut entry = root.add_entry();
        entry.set_unprotected(fields::TITLE, "GitHub");
        entry.set_unprotected(fields::USERNAME, "hiko@example.com");
        entry.set_protected(fields::PASSWORD, "hunter2");
        entry.set_unprotected(fields::URL, "https://github.com");
        entry.set_unprotected("custom.plain", "visible");
        entry.set_protected("custom.secret", "oculto");
        entry.tags = vec!["dev".to_owned()];
        entry
            .custom_data
            .insert("vaultix.template".to_owned(), custom_string("passkey"));
        entry
            .custom_data
            .insert("vaultix.favorite".to_owned(), custom_string("true"));

        db
    }

    #[test]
    fn serializes_entries_for_the_frontend() {
        let db = sample_db();
        let entries: Vec<RpcEntry> = entries_to_rpc(&db);

        assert_eq!(entries.len(), 1);
        let entry = &entries[0];
        assert_eq!(entry.title, "GitHub");
        assert!(!entry.id.is_empty());
        assert_eq!(entry.tags, vec!["dev".to_owned()]);
        assert!(entry.favorite);
        assert_eq!(entry.template_id.as_deref(), Some("passkey"));
        assert!(entry.updated_at.is_some());

        let keys: Vec<&str> = entry
            .fields
            .iter()
            .map(|field| field.key.as_str())
            .collect();
        assert_eq!(
            keys,
            [
                "Password",
                "URL",
                "UserName",
                "custom.plain",
                "custom.secret"
            ]
        );

        let password = entry
            .fields
            .iter()
            .find(|field| field.key == fields::PASSWORD)
            .expect("password field");
        assert_eq!(password.value, "hunter2");
        assert!(password.protected);

        let plain = entry
            .fields
            .iter()
            .find(|field| field.key == "custom.plain")
            .expect("plain custom field");
        assert!(!plain.protected);
    }

    #[test]
    fn entries_without_custom_markers_use_defaults() {
        let mut db = Database::new();
        let mut root = db.root_mut();
        let mut entry = root.add_entry();
        entry.set_unprotected(fields::TITLE, "Solo título");

        let entries = entries_to_rpc(&db);
        assert_eq!(entries.len(), 1);
        assert!(!entries[0].favorite);
        assert_eq!(entries[0].template_id, None);
        assert!(entries[0].fields.is_empty());
    }
}
