//! Importación y exportación de la bóveda en formatos distintos de KDBX (v1):
//! JSON con fidelidad completa (ida y vuelta de las entradas de Vaultix) y CSV
//! compatible con KeePassXC (columnas Title/Username/Password/URL/Notes).
//!
//! Las funciones de conversión son puras: leen y producen `RpcEntry`/`EntryWrite`
//! de `mapping`, de modo que los comandos `vault_export`/`vault_import` solo
//! mueven bytes y las pruebas cubren el formato sin sesión abierta.

use csv::{ReaderBuilder, WriterBuilder};
use serde::Deserialize;

use crate::mapping::{EntryWrite, RpcEntry, RpcFieldIn};

const CSV_COLUMNS: [&str; 5] = ["Title", "Username", "Password", "URL", "Notes"];
const DEFAULT_TEMPLATE: &str = "login";

/// Convierte las entradas a JSON con fidelidad completa (serializa `RpcEntry`).
pub fn entries_to_json(entries: &[RpcEntry]) -> Result<String, String> {
    serde_json::to_string_pretty(entries).map_err(|error| error.to_string())
}

/// Convierte las entradas a CSV estilo KeePassXC; cita lo que haga falta.
pub fn entries_to_csv(entries: &[RpcEntry]) -> Result<String, String> {
    let mut writer = WriterBuilder::new().from_writer(Vec::new());
    writer
        .write_record(CSV_COLUMNS)
        .map_err(|error| error.to_string())?;
    for entry in entries {
        let field = |key: &str| {
            entry
                .fields
                .iter()
                .find(|field| field.key == key)
                .map(|field| field.value.clone())
                .unwrap_or_default()
        };
        let username = non_empty(&field("username"), &field("user"));
        writer
            .write_record([
                entry.title.as_str(),
                username.as_str(),
                field("password").as_str(),
                field("url").as_str(),
                field("notes").as_str(),
            ])
            .map_err(|error| error.to_string())?;
    }
    let buffer = writer.into_inner().map_err(|error| error.to_string())?;
    String::from_utf8(buffer).map_err(|error| error.to_string())
}

/// Convierte el JSON exportado (o equivalente) en payloads de escritura.
///
/// Tolera entradas a mano: `templateId`, `favorite` y `tags` son opcionales y
/// `password`-like se marca protegido solo si el archivo lo indica.
pub fn json_to_entries(text: &str) -> Result<Vec<EntryWrite>, String> {
    let parsed: Vec<ImportEntry> =
        serde_json::from_str(text).map_err(|error| format!("JSON no válido: {error}"))?;
    Ok(parsed
        .into_iter()
        .map(|entry| EntryWrite {
            title: entry.title,
            template_id: entry
                .template_id
                .unwrap_or_else(|| DEFAULT_TEMPLATE.to_string()),
            favorite: entry.favorite.unwrap_or(false),
            tags: entry.tags.unwrap_or_default(),
            group: None,
            fields: entry
                .fields
                .into_iter()
                .map(|field| RpcFieldIn {
                    key: field.key,
                    value: field.value,
                    protected: field.protected,
                })
                .collect(),
        })
        .collect())
}

/// Convierte un CSV estilo KeePassXC en payloads de escritura (plantilla login).
///
/// Requiere columna `Title`; ignora columnas extra y filas sin título.
pub fn csv_to_entries(text: &str) -> Result<Vec<EntryWrite>, String> {
    let mut reader = ReaderBuilder::new()
        .has_headers(true)
        .flexible(true)
        .from_reader(text.as_bytes());
    let headers = reader
        .headers()
        .map_err(|error| format!("CSV no válido: {error}"))?
        .clone();
    let lower: Vec<String> = headers
        .iter()
        .map(|header| header.trim().to_lowercase())
        .collect();
    let column = |name: &str| lower.iter().position(|header| header == name);
    let Some(title) = column("title") else {
        return Err("el CSV debe tener una columna Title".to_string());
    };
    let username = column("username");
    let password = column("password");
    let url = column("url");
    let notes = column("notes");

    let mut writes = Vec::new();
    for record in reader.records() {
        let record = record.map_err(|error| format!("CSV no válido: {error}"))?;
        let value = |index: Option<usize>| {
            index
                .and_then(|index| record.get(index))
                .unwrap_or_default()
                .trim()
                .to_owned()
        };
        let title = value(Some(title));
        if title.is_empty() {
            continue;
        }
        let mut fields = Vec::new();
        let mut push_field = |key: &str, raw: String, protected: bool| {
            if !raw.is_empty() {
                fields.push(RpcFieldIn {
                    key: key.to_string(),
                    value: raw,
                    protected,
                });
            }
        };
        push_field("username", value(username), false);
        push_field("password", value(password), true);
        push_field("url", value(url), false);
        push_field("notes", value(notes), false);
        writes.push(EntryWrite {
            title,
            template_id: DEFAULT_TEMPLATE.to_string(),
            favorite: false,
            tags: Vec::new(),
            group: None,
            fields,
        });
    }
    Ok(writes)
}

fn non_empty(primary: &str, fallback: &str) -> String {
    if primary.is_empty() {
        fallback.to_string()
    } else {
        primary.to_string()
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ImportField {
    key: String,
    #[serde(default)]
    value: String,
    #[serde(default)]
    protected: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ImportEntry {
    title: String,
    #[serde(default)]
    template_id: Option<String>,
    #[serde(default)]
    favorite: Option<bool>,
    #[serde(default)]
    tags: Option<Vec<String>>,
    #[serde(default)]
    fields: Vec<ImportField>,
}

#[cfg(test)]
mod tests {
    use super::{csv_to_entries, entries_to_csv, entries_to_json, json_to_entries};
    use crate::mapping::{RpcEntry, RpcField};

    fn sample() -> RpcEntry {
        RpcEntry {
            id: "11111111-1111-1111-1111-111111111111".to_string(),
            group_id: None,
            title: "GitHub, ana".to_string(),
            tags: vec!["dev".to_string()],
            favorite: true,
            template_id: Some("login".to_string()),
            updated_at: None,
            fields: vec![
                RpcField {
                    key: "username".to_string(),
                    value: "ana@example.com".to_string(),
                    protected: false,
                },
                RpcField {
                    key: "password".to_string(),
                    value: "se,cre\"to".to_string(),
                    protected: true,
                },
                RpcField {
                    key: "url".to_string(),
                    value: "https://github.com".to_string(),
                    protected: false,
                },
                RpcField {
                    key: "notes".to_string(),
                    value: "línea 1\nlínea 2".to_string(),
                    protected: false,
                },
            ],
        }
    }

    #[test]
    fn el_csv_cita_comas_comillas_y_saltos_de_linea() {
        let csv = entries_to_csv(&[sample()]).expect("csv");
        assert!(csv.starts_with("Title,Username,Password,URL,Notes\n"));
        assert!(csv.contains("\"GitHub, ana\""));
        assert!(csv.contains("\"se,cre\"\"to\""));
        assert!(csv.contains("línea 1\nlínea 2"));
    }

    #[test]
    fn el_csv_prefiere_username_sobre_user() {
        let mut entry = sample();
        entry.fields.push(RpcField {
            key: "user".to_string(),
            value: "otro".to_string(),
            protected: false,
        });
        let csv = entries_to_csv(&[entry]).expect("csv");
        assert!(csv.contains("ana@example.com"));
        assert!(!csv.contains("otro"));
    }

    #[test]
    fn el_json_hace_ida_y_vuelta_con_marcadores() {
        let json = entries_to_json(&[sample()]).expect("json");
        let writes = json_to_entries(&json).expect("json a writes");
        assert_eq!(writes.len(), 1);
        let write = &writes[0];
        assert_eq!(write.title, "GitHub, ana");
        assert_eq!(write.template_id, "login");
        assert!(write.favorite);
        assert_eq!(write.tags, vec!["dev".to_string()]);
        let password = write
            .fields
            .iter()
            .find(|field| field.key == "password")
            .expect("password");
        assert!(password.protected);
        assert_eq!(password.value, "se,cre\"to");
    }

    #[test]
    fn el_json_a_mano_acepta_valores_por_defecto() {
        let writes =
            json_to_entries(r#"[{"title":"Manual","fields":[{"key":"username","value":"ana"}]}]"#)
                .expect("json");
        assert_eq!(writes[0].template_id, "login");
        assert!(!writes[0].favorite);
        assert!(writes[0].tags.is_empty());
        assert!(!writes[0].fields[0].protected);
    }

    #[test]
    fn el_csv_a_entradas_usa_la_plantilla_login() {
        let csv = "Title,Username,Password,URL,Notes\nGitHub,ana,secreto,https://github.com,nota\n";
        let writes = csv_to_entries(csv).expect("csv a writes");
        assert_eq!(writes.len(), 1);
        assert_eq!(writes[0].title, "GitHub");
        assert_eq!(writes[0].template_id, "login");
        let password = writes[0]
            .fields
            .iter()
            .find(|field| field.key == "password")
            .expect("password");
        assert!(password.protected);
        assert_eq!(password.value, "secreto");
    }

    #[test]
    fn el_csv_ignora_filas_sin_titulo_y_columnas_extra() {
        let csv = "Title,Username,Extra\nGitHub,ana,x\n,ota,y\n";
        let writes = csv_to_entries(csv).expect("csv a writes");
        assert_eq!(writes.len(), 1);
        assert_eq!(writes[0].title, "GitHub");
    }

    #[test]
    fn el_csv_sin_columna_title_falla_claro() {
        let error = csv_to_entries("Nombre,Clave\nGitHub,secreto\n").expect_err("debe fallar");
        assert!(error.contains("Title"));
    }
}
