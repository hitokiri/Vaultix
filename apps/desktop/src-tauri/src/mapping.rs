use chrono::Utc;
use keepass::db::{Database, Entry, EntryRef, GroupRef, fields};
use serde::{Deserialize, Serialize};

/// Campo de una entrada con clave de marcador de Vaultix; no se expone al frontend.
const MARKER_FAVORITE: &str = "vaultix.favorite";
const MARKER_TEMPLATE: &str = "vaultix.template";
/// Carpeta original de una entrada reciclada; se borra al restaurarla.
pub(crate) const MARKER_RECYCLE_ORIGIN: &str = "vaultix.recycle_origin";

/// Campo de una entrada, serializado para el frontend.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RpcField {
    pub key: String,
    pub value: String,
    pub protected: bool,
}

/// Entrada de la base de datos serializada para el frontend.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RpcEntry {
    pub id: String,
    /// Grupo (carpeta KDBX) que contiene la entrada; `None` = grupo raíz.
    pub group_id: Option<String>,
    pub title: String,
    pub tags: Vec<String>,
    pub favorite: bool,
    pub template_id: Option<String>,
    pub updated_at: Option<String>,
    pub fields: Vec<RpcField>,
}

/// Campo de entrada que el frontend envía al crear o actualizar una entrada.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RpcFieldIn {
    pub key: String,
    pub value: String,
    pub protected: bool,
}

/// Payload de escritura para crear o actualizar una entrada.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EntryWrite {
    pub title: String,
    pub template_id: String,
    pub favorite: bool,
    pub tags: Vec<String>,
    pub fields: Vec<RpcFieldIn>,
    /// Carpeta destino al crear o mover la entrada; `None` = grupo raíz.
    pub group: Option<String>,
}

/// Grupo de la base serializado para el frontend (sin el grupo raíz).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RpcGroup {
    pub id: String,
    pub name: String,
    /// Grupo padre; `None` = primer nivel.
    pub parent: Option<String>,
}

/// Serializa los grupos como lista plana; el frontend arma el árbol con `parent`.
pub fn groups_to_rpc(db: &Database) -> Vec<RpcGroup> {
    let mut groups = Vec::new();
    walk_groups(&db.root(), None, &mut groups);
    groups
}

fn walk_groups(group: &GroupRef<'_>, parent: Option<String>, out: &mut Vec<RpcGroup>) {
    for child in group.groups() {
        let id = child.id().uuid().to_string();
        out.push(RpcGroup {
            id: id.clone(),
            name: child.name.clone(),
            parent: parent.clone(),
        });
        walk_groups(&child, Some(id), out);
    }
}

/// Serializa todas las entradas de la base (de todos los grupos) para la UI.
pub fn entries_to_rpc(db: &Database) -> Vec<RpcEntry> {
    db.iter_all_entries().map(entry_to_rpc).collect()
}

/// Serializa una entrada de la base para el frontend.
pub fn entry_to_rpc(entry: EntryRef<'_>) -> RpcEntry {
    let root_id = entry.database().root().id();
    let parent_id = entry.parent().id();
    let group_id = if parent_id == root_id {
        None
    } else {
        Some(parent_id.uuid().to_string())
    };
    let mut rpc_fields: Vec<RpcField> = entry
        .fields
        .iter()
        .filter(|(key, _)| !is_marker(key))
        .map(|(key, value)| RpcField {
            key: key.clone(),
            value: value.get().clone(),
            protected: value.is_protected(),
        })
        .collect();
    rpc_fields.sort_by(|a, b| a.key.cmp(&b.key));

    RpcEntry {
        id: entry.id().uuid().to_string(),
        group_id,
        title: entry.get(fields::TITLE).unwrap_or_default().to_owned(),
        tags: entry.tags.clone(),
        favorite: marker_flag(&entry, MARKER_FAVORITE),
        template_id: marker_string(&entry, MARKER_TEMPLATE),
        updated_at: entry
            .times
            .last_modification
            .map(|time| time.and_utc().to_rfc3339()),
        fields: rpc_fields,
    }
}

fn is_marker(key: &str) -> bool {
    key == MARKER_FAVORITE
        || key == MARKER_TEMPLATE
        || key == MARKER_RECYCLE_ORIGIN
        || key == fields::TITLE
}

fn marker_string(entry: &Entry, key: &str) -> Option<String> {
    entry.get(key).map(|value| value.to_owned())
}

fn marker_flag(entry: &Entry, key: &str) -> bool {
    marker_string(entry, key).is_some_and(|value| value == "true")
}

/// Aplica un payload de escritura a una entrada: reconstruye los campos,
/// los marcadores de Vaultix, las etiquetas y la fecha de última modificación.
///
/// Los marcadores `vaultix.*` se guardan como campos comunes (no como custom
/// data del formato) porque el parseo de custom data es ambiguo: cualquier
/// valor que sea base64 válido (p. ej. "true" o "wifi") se relee como binario.
pub fn apply_write(entry: &mut Entry, write: &EntryWrite) {
    let recycle_origin = entry.get(MARKER_RECYCLE_ORIGIN).map(str::to_owned);
    entry.fields.clear();
    entry.set_unprotected(fields::TITLE, write.title.as_str());
    for field in &write.fields {
        if field.protected {
            entry.set_protected(field.key.as_str(), field.value.as_str());
        } else {
            entry.set_unprotected(field.key.as_str(), field.value.as_str());
        }
    }
    entry.set_unprotected(MARKER_TEMPLATE, write.template_id.as_str());
    entry.set_unprotected(MARKER_FAVORITE, write.favorite.to_string().as_str());
    if let Some(origin) = recycle_origin {
        entry.set_unprotected(MARKER_RECYCLE_ORIGIN, origin.as_str());
    }
    entry.tags = write.tags.clone();
    entry.times.last_modification = Some(Utc::now().naive_utc());
}

#[cfg(test)]
mod tests {
    use keepass::db::{Database, fields};
    use vaultix_core::{KdfParams, MasterKey, Vault};

    use super::{
        EntryWrite, MARKER_RECYCLE_ORIGIN, RpcEntry, RpcFieldIn, apply_write, entries_to_rpc,
        entry_to_rpc, groups_to_rpc,
    };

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
        entry.set_unprotected("vaultix.template", "passkey");
        entry.set_unprotected("vaultix.favorite", "true");
        entry.tags = vec!["dev".to_owned()];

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

    fn sample_write() -> EntryWrite {
        EntryWrite {
            title: "GitHub".to_owned(),
            template_id: "passkey".to_owned(),
            favorite: true,
            tags: vec!["dev".to_owned()],
            group: None,
            fields: vec![
                RpcFieldIn {
                    key: "UserName".to_owned(),
                    value: "hiko@example.com".to_owned(),
                    protected: false,
                },
                RpcFieldIn {
                    key: "Password".to_owned(),
                    value: "hunter2".to_owned(),
                    protected: true,
                },
                RpcFieldIn {
                    key: "KPEX_PASSKEY_RELYING_PARTY".to_owned(),
                    value: "github.com".to_owned(),
                    protected: false,
                },
            ],
        }
    }

    #[test]
    fn apply_write_reconstruye_campos_marcadores_y_etiquetas() {
        let mut db = Database::new();
        let mut root = db.root_mut();
        let mut entry = root.add_entry();
        entry.set_unprotected("stale.key", "valor viejo");

        apply_write(&mut entry, &sample_write());
        let rpc = entry_to_rpc(entry.as_ref());

        assert_eq!(rpc.title, "GitHub");
        assert!(rpc.favorite);
        assert_eq!(rpc.template_id.as_deref(), Some("passkey"));
        assert_eq!(rpc.tags, vec!["dev".to_owned()]);
        assert!(rpc.updated_at.is_some());

        let keys: Vec<&str> = rpc.fields.iter().map(|field| field.key.as_str()).collect();
        assert_eq!(keys, ["KPEX_PASSKEY_RELYING_PARTY", "Password", "UserName"]);
        assert!(
            rpc.fields
                .iter()
                .find(|field| field.key == fields::PASSWORD)
                .expect("campo password")
                .protected
        );
        assert!(
            !rpc.fields
                .iter()
                .find(|field| field.key == fields::USERNAME)
                .expect("campo username")
                .protected
        );
    }

    #[test]
    fn eliminar_entrada_limpia_la_base() {
        let mut db = Database::new();
        let id = {
            let mut root = db.root_mut();
            let mut entry = root.add_entry();
            entry.set_unprotected(fields::TITLE, "Desechable");
            entry.id()
        };

        let entry = db.entry_mut(id).expect("entrada existente");
        entry.remove();

        assert!(entries_to_rpc(&db).is_empty());
    }

    #[test]
    fn las_entradas_sobreviven_a_un_round_trip_en_disco() {
        let dir = tempfile::tempdir().expect("directorio temporal");
        let path = dir.path().join("vault.kdbx");
        let password = "correct horse battery staple";
        let kdf = KdfParams {
            iterations: 1,
            memory_bytes: 1024 * 1024,
            parallelism: 1,
        };

        let mut vault =
            Vault::create(&path, &MasterKey::password(password), kdf).expect("crear bóveda");
        {
            let db = vault.database_mut();
            let mut root = db.root_mut();
            let mut entry = root.add_entry();
            apply_write(&mut entry, &sample_write());
        }
        vault.save().expect("guardar bóveda");

        let vault = Vault::open(&path, &MasterKey::password(password)).expect("reabrir bóveda");
        let entries = entries_to_rpc(vault.database());
        assert_eq!(entries.len(), 1);

        let rpc = &entries[0];
        assert_eq!(rpc.title, "GitHub");
        assert!(rpc.favorite);
        assert_eq!(rpc.template_id.as_deref(), Some("passkey"));
        assert_eq!(rpc.tags, vec!["dev".to_owned()]);
        assert!(
            rpc.fields
                .iter()
                .find(|field| field.key == fields::PASSWORD)
                .expect("campo password")
                .protected
        );
    }

    #[test]
    fn el_marcador_de_origen_de_papelera_se_conserva_y_se_oculta() {
        let mut db = sample_db();
        let entry_id = db.root().entry_ids().next().expect("entrada");
        {
            let mut entry = db.entry_mut(entry_id).expect("entrada");
            entry.set_unprotected(MARKER_RECYCLE_ORIGIN, "carpeta-original");
        }
        let write = EntryWrite {
            title: "GitHub".to_string(),
            template_id: "passkey".to_string(),
            favorite: true,
            tags: vec!["dev".to_string()],
            fields: vec![],
            group: None,
        };
        {
            let mut entry = db.entry_mut(entry_id).expect("entrada");
            apply_write(&mut entry, &write);
        }
        let entry = db.entry(entry_id).expect("entrada");
        assert_eq!(entry.get(MARKER_RECYCLE_ORIGIN), Some("carpeta-original"));
        let rpc = entry_to_rpc(entry);
        assert!(
            rpc.fields
                .iter()
                .all(|field| field.key != MARKER_RECYCLE_ORIGIN)
        );
    }

    #[test]
    fn lista_grupos_en_árbol_plano_y_asigna_grupo_a_las_entradas() {
        let mut db = Database::new();
        let carpeta_id = {
            let mut root = db.root_mut();
            let mut group = root.add_group();
            group.name = "Cikume".to_string();
            group.id()
        };
        let sub_id = {
            let mut parent = db.group_mut(carpeta_id).expect("grupo cikume");
            let mut group = parent.add_group();
            group.name = "srac".to_string();
            group.id()
        };

        let groups = groups_to_rpc(&db);
        assert_eq!(groups.len(), 2);
        assert_eq!(groups[0].name, "Cikume");
        assert_eq!(groups[0].parent, None);
        assert_eq!(groups[1].name, "srac");
        assert_eq!(
            groups[1].parent.as_deref(),
            Some(carpeta_id.uuid().to_string().as_str())
        );

        let en_carpeta = {
            let mut parent = db.group_mut(carpeta_id).expect("grupo cikume");
            let mut entry = parent.add_entry();
            entry.set_unprotected(fields::TITLE, "una");
            entry.id()
        };
        let en_raiz = {
            let mut root = db.root_mut();
            let mut entry = root.add_entry();
            entry.set_unprotected(fields::TITLE, "otra");
            entry.id()
        };

        let carpeta_uuid = carpeta_id.uuid().to_string();
        let sub_uuid = sub_id.uuid().to_string();
        let rpc = entry_to_rpc(db.entry(en_carpeta).expect("entrada en carpeta"));
        assert_eq!(rpc.group_id.as_deref(), Some(carpeta_uuid.as_str()));
        let rpc = entry_to_rpc(db.entry(en_raiz).expect("entrada en raíz"));
        assert_eq!(rpc.group_id, None);

        {
            let mut entry = db.entry_mut(en_carpeta).expect("entrada en carpeta");
            entry.move_to(sub_id).expect("mover a subgrupo");
        }
        let rpc = entry_to_rpc(db.entry(en_carpeta).expect("entrada movida"));
        assert_eq!(rpc.group_id.as_deref(), Some(sub_uuid.as_str()));
    }
}
