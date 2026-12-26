use std::time::Instant;

use keepass::db::{CustomDataItem, CustomDataValue, Database, fields};
use vaultix_core::{KdfParams, MasterKey, Vault};

const PASSWORD: &str = "medicion-boveda-grande-2026";
const ENTRY_COUNT: usize = 10_000;

fn temp_path(tag: &str) -> std::path::PathBuf {
    let mut path = std::env::temp_dir();
    path.push(format!("vaultix-large-{tag}-{}.kdbx", std::process::id()));
    path
}

/// RSS actual o pico del proceso (VmRSS / VmHWM de /proc/self/status), en MiB.
fn rss_mb(field: &str) -> f64 {
    let status = std::fs::read_to_string("/proc/self/status").unwrap_or_default();
    status
        .lines()
        .find(|line| line.starts_with(field))
        .and_then(|line| line.split_whitespace().nth(1))
        .and_then(|value| value.parse::<u64>().ok())
        .map(|kilobytes| kilobytes as f64 / 1024.0)
        .unwrap_or(0.0)
}

/// Entrada realista parecida a las que genera la app: campos estándar,
/// un campo personalizado slugificado, etiquetas y el marcador de plantilla.
fn fill_entry(db: &mut Database, index: usize) {
    let mut root = db.root_mut();
    let mut entry = root.add_entry();
    entry.set_unprotected(
        fields::TITLE,
        format!("Cuenta {index} — servicio de ejemplo"),
    );
    entry.set_unprotected(fields::USERNAME, format!("usuario{index:05}@ejemplo.com"));
    entry.set_protected(fields::PASSWORD, format!("Clave!{index}xYz9#mA2$pQ7"));
    entry.set_unprotected(
        fields::URL,
        format!(
            "https://servicio{:03}.ejemplo.com/iniciar-sesion",
            index % 1000
        ),
    );
    entry.set_unprotected(
        fields::NOTES,
        "Nota larga de prueba con texto repetido para simular contenido real. ".repeat(6),
    );
    entry.tags = vec!["importante".to_owned(), format!("categoria-{}", index % 12)];
    entry.set_unprotected(
        "telefono-de-respaldo",
        format!("+34 6{} {:03} {:03}", index % 10, index % 997, index % 991),
    );
    entry.set_protected("custom.protected", format!("valor-protegido-{index}"));
    entry.custom_data.insert(
        "vaultix.template".to_owned(),
        CustomDataItem {
            value: Some(CustomDataValue::String("login".to_owned())),
            last_modification_time: None,
        },
    );
}

#[test]
#[ignore = "medición de bóvedas grandes (M5); correr con: cargo test --release -p vaultix-core --test large_vault -- --ignored --nocapture"]
fn large_vault_memory_and_time() {
    let key = MasterKey::password(PASSWORD);
    let path = temp_path("medicion");

    // 1. Crear, llenar y guardar (KDF de producción: Argon2id 64 MiB, 2 iteraciones).
    let start = Instant::now();
    let mut vault = Vault::create(&path, &key, KdfParams::default()).expect("crear bóveda");
    for index in 0..ENTRY_COUNT {
        fill_entry(vault.database_mut(), index);
    }
    let fill = start.elapsed();

    let start = Instant::now();
    vault.save().expect("guardar");
    let save = start.elapsed();
    let file_bytes = std::fs::metadata(&path).expect("metadata").len();
    let file_mib = file_bytes as f64 / (1024.0 * 1024.0);
    println!("creación + llenado de {ENTRY_COUNT} entradas: {fill:.0?}",);
    println!(
        "guardado: {save:.0?} | archivo: {file_mib:.1} MiB ({:.0} B/entrada) | tras crear: RSS actual {:.0} MiB, pico {:.0} MiB",
        file_bytes as f64 / ENTRY_COUNT as f64,
        rss_mb("VmRSS:"),
        rss_mb("VmHWM:"),
    );

    // 2. Abrir y listar completo (lo que hace `entries_list` vía iter_all_entries).
    let start = Instant::now();
    let mut vault = Vault::open(&path, &key).expect("abrir");
    let open = start.elapsed();
    println!(
        "apertura: {open:.0?} | tras abrir: RSS actual {:.0} MiB, pico {:.0} MiB",
        rss_mb("VmRSS:"),
        rss_mb("VmHWM:"),
    );

    let start = Instant::now();
    let listed = vault.database().iter_all_entries().count();
    let list = start.elapsed();
    assert_eq!(listed, ENTRY_COUNT, "todas las entradas deben listado");
    println!("listado completo ({listed} entradas): {list:.0?}");

    // 3. Editar una entrada y guardar (lo que hace `entry_update`).
    let first_id = vault
        .database()
        .iter_all_entries()
        .next()
        .expect("primera entrada")
        .id();
    let start = Instant::now();
    {
        let mut target = vault
            .database_mut()
            .entry_mut(first_id)
            .expect("entrada editable");
        target.set_unprotected(fields::TITLE, "Título editado en la medición");
    }
    vault.save().expect("guardar edición");
    let edit_save = start.elapsed();
    println!("edición de 1 entrada + guardado: {edit_save:.0?}");

    // 4. Reabrir y verificar que la edición persistió en el archivo grande.
    let start = Instant::now();
    let reopened = Vault::open(&path, &key).expect("reabrir");
    let reopen = start.elapsed();
    let titles: Vec<String> = reopened
        .database()
        .iter_all_entries()
        .map(|entry| entry.get(fields::TITLE).unwrap_or_default().to_owned())
        .collect();
    assert_eq!(titles.len(), ENTRY_COUNT);
    assert!(
        titles
            .iter()
            .any(|title| title == "Título editado en la medición"),
        "la edición debe persistir tras reabrir"
    );
    println!("reapertura + verificación de {ENTRY_COUNT} títulos: {reopen:.0?}");

    let _ = std::fs::remove_file(&path);
}
