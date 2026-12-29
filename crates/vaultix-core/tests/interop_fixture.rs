use std::path::Path;

use vaultix_core::keys::MasterKey;
use vaultix_core::vault::{KdfParams, Vault};

fn add_entry(
    db: &mut keepass::Database,
    title: &str,
    template: &str,
    favorite: bool,
    tags: &[&str],
    fields: &[(&str, &str, bool)],
) {
    let mut root = db.root_mut();
    let mut entry = root.add_entry();
    entry.set_unprotected("Title", title);
    for &(key, value, protected) in fields {
        if protected {
            entry.set_protected(key, value);
        } else {
            entry.set_unprotected(key, value);
        }
    }
    entry.set_unprotected("vaultix.template", template);
    entry.set_unprotected("vaultix.favorite", if favorite { "true" } else { "false" });
    entry.tags = tags.iter().map(|tag| (*tag).to_owned()).collect();
    entry.times.last_modification = Some(chrono::Utc::now().naive_utc());
}

fn create(vault_path: &Path, password: &str) {
    let mut vault = Vault::create(
        vault_path,
        &MasterKey::password(password),
        KdfParams::default(),
    )
    .expect("crear bóveda");
    {
        let db = vault.database_mut();
        add_entry(
            db,
            "GitHub",
            "login",
            true,
            &["dev", "trabajo"],
            &[
                ("UserName", "hiko@example.com", false),
                ("Password", "token-interop-001", true),
                ("URL", "https://github.com", false),
                ("TOTP Seed", "JBSWY3DPEHPK3PXP", true),
                (
                    "otp",
                    "otpauth://totp/GitHub:hiko%40example.com?secret=JBSWY3DPEHPK3PXP",
                    true,
                ),
                ("Notes", "Cuenta de prueba de interop", false),
            ],
        );
        add_entry(
            db,
            "Passkey de prueba",
            "passkey",
            false,
            &["passkey"],
            &[
                ("KPEX_PASSKEY_RELYING_PARTY", "example.com", false),
                ("KPEX_PASSKEY_USERNAME", "hiko@example.com", false),
                // Nombre real del campo passkey (formato KeePassXC); falso positivo de generic-api-key.
                ("KPEX_PASSKEY_USER_HANDLE", "uid-interop-001", true), // gitleaks:allow
                ("KPEX_PASSKEY_CREDENTIAL_ID", "cred-interop-0001", true),
                (
                    "KPEX_PASSKEY_PUBLIC_KEY_PEM",
                    "-----BEGIN PUBLIC KEY-----\nMCwCQHRlc3QtaW50ZXJvcA==\n-----END PUBLIC KEY-----",
                    false,
                ),
                (
                    "KPEX_PASSKEY_PRIVATE_KEY_PEM",
                    "-----BEGIN PRIVATE KEY-----\nfake-key-interop\n-----END PRIVATE KEY-----",
                    true,
                ),
                ("KPEX_PASSKEY_SIGN_COUNT", "0", false),
                ("KPEX_PASSKEY_TRANSPORTS", "internal,hybrid", false),
            ],
        );
        add_entry(
            db,
            "Nota segura",
            "secure-note",
            false,
            &[],
            &[("content", "Contenido secreto de la nota", true)],
        );
        add_entry(
            db,
            "Tarjeta de prueba",
            "credit-card",
            false,
            &["finanzas"],
            &[
                ("cardholder", "Hiko Tester", false),
                ("cardNumber", "4111111111111111", true),
                ("expiry", "12/29", false),
                ("cvv", "123", true),
                ("pin", "4321", true),
                ("issuer", "Banco Prueba", false),
            ],
        );
        add_entry(
            db,
            "WiFi Casa",
            "wifi",
            false,
            &["casa"],
            &[
                ("SSID", "RedInterop", false),
                ("security", "WPA2", false),
                ("Password", "wifi-interop-pass", true),
                ("hidden", "false", false),
                ("BSSID", "aa:bb:cc:dd:ee:ff", false),
            ],
        );
        add_entry(
            db,
            "Entrada personalizada",
            "login",
            true,
            &["interop", "personalizada"],
            &[
                ("UserName", "usuario.personal", false),
                ("Password", "pass-personal-002", true),
                ("URL", "https://example.com", false),
                ("telefono-de-respaldo", "+54 9 11 2345-6789", false),
                ("correo-electronico", "personal@example.com", false),
                ("nota-confidencial", "Texto sensible personalizado", true),
            ],
        );
    }
    vault.save().expect("guardar bóveda");
    println!("fixture creada: {}", vault_path.display());

    if let (Ok(keyfile_hex), Ok(keyfile_vault)) = (
        std::env::var("INTEROP_KEYFILE_HEX"),
        std::env::var("INTEROP_VAULT_KEYFILE"),
    ) {
        let raw: Vec<u8> = (0u8..32)
            .map(|i| i.wrapping_mul(7).wrapping_add(13))
            .collect();
        let hex: String = raw.iter().map(|byte| format!("{byte:02x}")).collect();
        std::fs::write(&keyfile_hex, &hex).expect("escribir keyfile hex");
        let key = MasterKey::from_hex_keyfile(Some(password), Some(Path::new(&keyfile_hex)))
            .expect("master key con keyfile hex");
        let mut vault = Vault::create(Path::new(&keyfile_vault), &key, KdfParams::default())
            .expect("crear bóveda con keyfile");
        {
            let db = vault.database_mut();
            add_entry(
                db,
                "Entrada con keyfile",
                "login",
                false,
                &["keyfile"],
                &[
                    ("UserName", "keyfile-user", false),
                    ("Password", "keyfile-pass-003", true),
                    ("URL", "https://keyfile.example.com", false),
                ],
            );
        }
        vault.save().expect("guardar bóveda con keyfile");
        println!("fixture keyfile: {keyfile_vault}");
    }
}

fn dump(vault_path: &Path, password: &str) {
    let vault = Vault::open(vault_path, &MasterKey::password(password)).expect("abrir bóveda");
    let entries: Vec<_> = vault.database().iter_all_entries().collect();
    println!("ENTRADAS: {}", entries.len());
    for entry in entries {
        println!("---");
        println!("TITULO: {}", entry.get("Title").unwrap_or_default());
        for (key, value) in entry.fields.iter() {
            let flag = if value.is_protected() {
                "protected"
            } else {
                "plain"
            };
            let shown = value.get().replace('\n', "\\n");
            println!("CAMPO {key} ({flag}): {shown}");
        }
        println!("ETIQUETAS: {}", entry.tags.join(", "));
    }
}

fn mutate(vault_path: &Path, password: &str) {
    let mut vault = Vault::open(vault_path, &MasterKey::password(password)).expect("abrir bóveda");
    let ids: Vec<(String, _)> = vault
        .database()
        .iter_all_entries()
        .map(|entry| {
            (
                entry.get("Title").unwrap_or_default().to_owned(),
                entry.id(),
            )
        })
        .collect();
    for (title, id) in ids {
        if title == "GitHub" {
            let mut entry = vault.database_mut().entry_mut(id).expect("entrada GitHub");
            entry.set_unprotected("Title", "GitHub (editada desde Vaultix)");
            entry.set_protected("Password", "nueva-pass-desde-vaultix");
            entry.set_unprotected("campo-editado-desde-vaultix", "valor-789");
            entry.tags.push("editada-desde-vaultix".to_owned());
            entry.times.last_modification = Some(chrono::Utc::now().naive_utc());
        }
        if title == "Nota segura" {
            vault
                .database_mut()
                .entry_mut(id)
                .expect("entrada nota")
                .remove();
        }
    }
    vault.save().expect("guardar bóveda");
    println!("mutate aplicado: GitHub editada, Nota segura eliminada");
}

#[test]
fn interop_fixture() {
    let mode = match std::env::var("INTEROP_MODE") {
        Ok(mode) => mode,
        Err(_) => return,
    };
    let vault = std::env::var("INTEROP_VAULT").expect("INTEROP_VAULT definido");
    let password = std::env::var("INTEROP_PASSWORD").expect("INTEROP_PASSWORD definido");
    match mode.as_str() {
        "create" => create(Path::new(&vault), &password),
        "dump" => dump(Path::new(&vault), &password),
        "mutate" => mutate(Path::new(&vault), &password),
        other => panic!("INTEROP_MODE desconocido: {other}"),
    }
}
