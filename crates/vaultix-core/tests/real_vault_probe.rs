use std::path::Path;
use std::time::Instant;

use vaultix_core::{MasterKey, Vault};

fn ms(start: Instant) -> f64 {
    start.elapsed().as_secs_f64() * 1000.0
}

#[test]
#[ignore]
fn probe_real_vault() {
    let path = std::env::var("VAULTIX_TEST_PATH").expect("VAULTIX_TEST_PATH");
    let pass = std::env::var("VAULTIX_TEST_PASS").expect("VAULTIX_TEST_PASS");
    let key = MasterKey::password(pass);

    let t = Instant::now();
    let bytes_len = std::fs::metadata(Path::new(&path))
        .map(|m| m.len())
        .unwrap_or(0);
    println!("file: {} bytes ({:.1} ms stat)", bytes_len, ms(t));

    let t = Instant::now();
    let mut vault = Vault::open(Path::new(&path), &key).unwrap();
    println!("open (read+argon2+parse): {:.0} ms", ms(t));
    println!("kdf: {:?}", vault.database().config.kdf_config);
    println!("entries: {}", vault.database().num_entries());

    let tmp = std::env::temp_dir().join("vaultix-real-vault-probe.kdbx");
    let t = Instant::now();
    vault.save_as(&tmp).unwrap();
    println!("save-as-copy (argon2+enc+write): {:.0} ms", ms(t));
    let _ = std::fs::remove_file(&tmp);

    let t = Instant::now();
    let _reopened = Vault::open(Path::new(&path), &key).unwrap();
    println!("open#2: {:.0} ms", ms(t));
}
