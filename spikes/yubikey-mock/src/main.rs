use yubikey_mock::{composite_key, password_key, yubikey_response};

fn main() {
    let secret = [0x0bu8; 20];
    let seed: Vec<u8> = (0u8..32).collect();
    let password_hash = password_key("correct horse battery staple");
    let response = yubikey_response(&secret, &seed);
    let composite = composite_key(&[&password_hash], Some(&seed), Some(&secret));

    println!("response:  {}", hex::encode(response));
    println!("composite: {}", hex::encode(composite));
}
