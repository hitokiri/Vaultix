use std::path::PathBuf;

use vaultix_core::keys::decode_hex_keyfile;
use vaultix_core::{CoreError, KdfParams, MasterKey, Vault};

const PASSWORD: &str = "correct horse battery staple";

fn test_kdf() -> KdfParams {
    KdfParams {
        iterations: 1,
        memory_bytes: 1024 * 1024,
        parallelism: 1,
    }
}

fn temp_path(tag: &str, ext: &str) -> PathBuf {
    let mut path = std::env::temp_dir();
    path.push(format!("vaultix-m3-{tag}-{}.{ext}", std::process::id()));
    path
}

fn expect_err(result: Result<Vault, CoreError>) -> CoreError {
    match result {
        Err(err) => err,
        Ok(_) => panic!("expected an error, got Ok"),
    }
}

#[test]
fn decodifica_hex_valido() {
    assert_eq!(
        decode_hex_keyfile(b"deadBEEF").unwrap(),
        vec![0xde, 0xad, 0xbe, 0xef]
    );
    assert_eq!(decode_hex_keyfile(b"  ff00\n").unwrap(), vec![0xff, 0x00]);
    assert!(matches!(
        decode_hex_keyfile(b"  \n ").unwrap_err(),
        CoreError::InvalidKeyfile
    ));
}

#[test]
fn rechaza_hex_invalido() {
    assert!(matches!(
        decode_hex_keyfile(b"abc").unwrap_err(),
        CoreError::InvalidKeyfile
    ));
    assert!(matches!(
        decode_hex_keyfile(b"zz").unwrap_err(),
        CoreError::InvalidKeyfile
    ));
    assert!(matches!(
        decode_hex_keyfile(b"0xff").unwrap_err(),
        CoreError::InvalidKeyfile
    ));
    assert!(matches!(
        decode_hex_keyfile(&[0xff, 0xfe, 0xfd]).unwrap_err(),
        CoreError::InvalidKeyfile
    ));
}

#[test]
fn keyfile_ausente_da_error_claro() {
    let missing = temp_path("no-existe", "key");
    let err = MasterKey::from_files(Some(PASSWORD), Some(&missing)).unwrap_err();
    assert!(
        matches!(err, CoreError::KeyfileNotFound { .. }),
        "got: {err:?}"
    );
    assert!(err.to_string().contains("no existe"));

    let err = MasterKey::from_hex_keyfile(Some(PASSWORD), Some(&missing)).unwrap_err();
    assert!(
        matches!(err, CoreError::KeyfileNotFound { .. }),
        "got: {err:?}"
    );
}

#[test]
fn hex_keyfile_invalido_en_apertura() {
    let keyfile = temp_path("hex-invalido", "key");
    std::fs::write(&keyfile, "no-es-hex").unwrap();
    let path = temp_path("hex-invalido-vault", "kdbx");
    let key = MasterKey::password(PASSWORD);
    let mut vault = Vault::create(&path, &key, test_kdf()).unwrap();
    vault.save().unwrap();

    let broken = MasterKey::from_hex_keyfile(Some(PASSWORD), Some(&keyfile)).unwrap_err();
    assert!(
        matches!(broken, CoreError::InvalidKeyfile),
        "got: {broken:?}"
    );

    std::fs::remove_file(&path).ok();
    std::fs::remove_file(&keyfile).ok();
}

#[test]
fn roundtrip_con_hex_keyfile() {
    let keyfile = temp_path("hex-valido", "key");
    std::fs::write(&keyfile, "00112233445566778899aabbccddeeff").unwrap();
    let path = temp_path("hex-valido-vault", "kdbx");

    let key = MasterKey::from_hex_keyfile(Some(PASSWORD), Some(&keyfile)).unwrap();
    let mut vault = Vault::create(&path, &key, test_kdf()).unwrap();
    vault.save().unwrap();

    let reopened = MasterKey::from_hex_keyfile(Some(PASSWORD), Some(&keyfile)).unwrap();
    let vault = Vault::open(&path, &reopened).unwrap();
    assert_eq!(vault.database().num_entries(), 0);

    let sin_hex = MasterKey::from_files(Some(PASSWORD), Some(&keyfile)).unwrap();
    let err = expect_err(Vault::open(&path, &sin_hex));
    assert!(matches!(err, CoreError::IncorrectKey), "got: {err:?}");

    std::fs::remove_file(&path).ok();
    std::fs::remove_file(&keyfile).ok();
}

#[test]
fn archivo_basura_es_rechazado_como_corrupto() {
    let path = temp_path("basura", "kdbx");
    std::fs::write(&path, b"esto no es un kdbx para nada").unwrap();

    let key = MasterKey::password(PASSWORD);
    let err = expect_err(Vault::open(&path, &key));
    assert!(
        matches!(err, CoreError::CorruptedFile { .. }),
        "got: {err:?}"
    );
    assert!(err.to_string().contains("no parece una bóveda"));

    let truncado = temp_path("truncado", "kdbx");
    let mut vault = Vault::create(&truncado, &key, test_kdf()).unwrap();
    vault.save().unwrap();
    let bytes = std::fs::read(&truncado).unwrap();
    std::fs::write(&truncado, &bytes[..bytes.len() / 2]).unwrap();

    let err = expect_err(Vault::open(&truncado, &key));
    assert!(
        matches!(err, CoreError::CorruptedFile { .. }),
        "got: {err:?}"
    );

    std::fs::remove_file(&path).ok();
    std::fs::remove_file(&truncado).ok();
}
