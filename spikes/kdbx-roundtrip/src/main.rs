use kdbx_roundtrip::{fixture, open, save};

fn main() {
    let before = fixture();
    let bytes = save(&before);
    let after = open(&bytes);
    let entry = after.iter_all_entries().next().expect("entry");

    println!(
        "KDBX {:?}, {} bytes, {} entry, {} fields, {} entry custom data items",
        after.config.version,
        bytes.len(),
        after.num_entries(),
        entry.fields.len(),
        entry.custom_data.len()
    );
}
