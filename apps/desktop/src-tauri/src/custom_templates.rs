use std::path::{Path, PathBuf};

use serde_json::Value;

/// Almacén JSON de las plantillas personalizadas del diseñador de plantillas.
pub fn store_path(config_dir: &Path) -> PathBuf {
    config_dir.join("custom_templates.json")
}

pub fn load(config_dir: &Path) -> Vec<Value> {
    std::fs::read_to_string(store_path(config_dir))
        .ok()
        .and_then(|raw| serde_json::from_str::<Vec<Value>>(&raw).ok())
        .unwrap_or_default()
}

/// Inserta o reemplaza la plantilla por `id`; solo acepta ids de diseñador.
pub fn upsert(list: &mut Vec<Value>, template: &Value) -> Result<(), String> {
    let id = template
        .get("id")
        .and_then(Value::as_str)
        .ok_or("La plantilla no trae id")?;
    if !id.starts_with("custom-") {
        return Err("Solo se pueden guardar plantillas personalizadas".to_string());
    }
    match list
        .iter_mut()
        .find(|item| item.get("id").and_then(Value::as_str) == Some(id))
    {
        Some(slot) => *slot = template.clone(),
        None => list.push(template.clone()),
    }
    Ok(())
}

pub fn save(config_dir: &Path, templates: &[Value]) -> Result<(), String> {
    let json = serde_json::to_string_pretty(templates).map_err(|error| error.to_string())?;
    std::fs::write(store_path(config_dir), json).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{load, save, store_path, upsert};

    #[test]
    fn round_trip_con_directorio_temporal() {
        let dir = tempfile::tempdir().unwrap();
        assert!(load(dir.path()).is_empty());

        let first = json!({ "id": "custom-a", "name": "A" });
        let second = json!({ "id": "custom-b", "name": "B" });
        let mut list = vec![first.clone()];
        upsert(&mut list, &second).unwrap();
        save(dir.path(), &list).unwrap();

        assert_eq!(load(dir.path()), vec![first, second]);
    }

    #[test]
    fn upsert_reemplaza_por_id_y_rechaza_ids_ajenos() {
        let mut list = vec![json!({ "id": "custom-a", "name": "Viejo" })];
        upsert(&mut list, &json!({ "id": "custom-a", "name": "Nuevo" })).unwrap();
        assert_eq!(list, vec![json!({ "id": "custom-a", "name": "Nuevo" })]);
        assert!(upsert(&mut list, &json!({ "id": "login", "name": "X" })).is_err());
        assert!(upsert(&mut list, &json!({ "name": "X" })).is_err());
    }

    #[test]
    fn load_toler_a_basura() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(store_path(dir.path()), "{no-es-json").unwrap();
        assert!(load(dir.path()).is_empty());
    }
}
