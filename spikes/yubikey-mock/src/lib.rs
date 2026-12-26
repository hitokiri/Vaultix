use hmac::{Hmac, KeyInit, Mac};
use sha1::Sha1;
use sha2::{Digest, Sha256};

pub const CHALLENGE_BLOCK_SIZE: usize = 64;
pub const RESPONSE_SIZE: usize = 20;

type HmacSha1 = Hmac<Sha1>;

pub fn pad_challenge(challenge: &[u8]) -> Vec<u8> {
    assert!(
        challenge.len() <= CHALLENGE_BLOCK_SIZE,
        "YubiKey challenges cannot exceed {CHALLENGE_BLOCK_SIZE} bytes"
    );

    let mut padded = Vec::with_capacity(CHALLENGE_BLOCK_SIZE);
    padded.extend_from_slice(challenge);

    let pad_len = CHALLENGE_BLOCK_SIZE - challenge.len();
    if pad_len > 0 {
        padded.extend(std::iter::repeat_n(pad_len as u8, pad_len));
    }

    padded
}

pub fn hmac_sha1(key: &[u8], data: &[u8]) -> [u8; RESPONSE_SIZE] {
    let mut mac = HmacSha1::new_from_slice(key).expect("HMAC accepts keys of any length");
    mac.update(data);
    mac.finalize()
        .into_bytes()
        .as_slice()
        .try_into()
        .expect("HMAC-SHA1 always produces 20 bytes")
}

pub fn yubikey_response(secret: &[u8], challenge: &[u8]) -> [u8; RESPONSE_SIZE] {
    hmac_sha1(secret, &pad_challenge(challenge))
}

pub fn sha256(parts: &[&[u8]]) -> [u8; 32] {
    let mut digest = Sha256::new();
    for part in parts {
        digest.update(part);
    }
    digest.finalize().into()
}

pub fn password_key(password: &str) -> [u8; 32] {
    sha256(&[password.as_bytes()])
}

pub fn challenge_result(responses: &[&[u8]]) -> Option<[u8; 32]> {
    if responses.is_empty() {
        None
    } else {
        Some(sha256(responses))
    }
}

pub fn composite_key_from_responses(
    static_key_elements: &[&[u8]],
    responses: &[&[u8]],
) -> [u8; 32] {
    let mut parts: Vec<&[u8]> = static_key_elements.to_vec();
    let challenge = challenge_result(responses);
    if let Some(challenge) = &challenge {
        parts.push(challenge);
    }
    sha256(&parts)
}

pub fn composite_key(
    static_key_elements: &[&[u8]],
    challenge_seed: Option<&[u8]>,
    yubikey_secret: Option<&[u8]>,
) -> [u8; 32] {
    let response = match (challenge_seed, yubikey_secret) {
        (Some(seed), Some(secret)) => Some(yubikey_response(secret, seed)),
        _ => None,
    };
    let responses: Vec<&[u8]> = response
        .as_ref()
        .map(|response| response.as_slice())
        .into_iter()
        .collect();

    composite_key_from_responses(static_key_elements, &responses)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SECRET: [u8; 20] = [0x0b; 20];

    #[test]
    fn padding_matches_keepassxc() {
        assert_eq!(pad_challenge(&[0u8; 32]), {
            let mut expected = vec![0u8; 32];
            expected.extend(std::iter::repeat_n(0x20u8, 32));
            expected
        });
        assert_eq!(pad_challenge(&[0u8; 64]), vec![0u8; 64]);
        assert_eq!(pad_challenge(&[0u8; 8]), {
            let mut expected = vec![0u8; 8];
            expected.extend(std::iter::repeat_n(0x38u8, 56));
            expected
        });
    }

    #[test]
    fn hmac_sha1_matches_known_vector() {
        let response = yubikey_response(&SECRET, b"Hi There");
        assert_eq!(
            hex::encode(response),
            "d84ecfa1c5bef7b09175dbed49763c07a59a1e3e"
        );
    }

    #[test]
    fn composite_key_matches_keepassxc_formula() {
        let password_hash = password_key("correct horse battery staple");
        let seed: Vec<u8> = (0u8..32).collect();
        let composite = composite_key(&[&password_hash], Some(&seed), Some(&SECRET));

        assert_eq!(
            hex::encode(composite),
            "f0f71f397de9c3b59ad5dcd33115e2cf9427515bb7eb0a476ac1238d44694a1d"
        );
        assert_eq!(
            hex::encode(composite_key(&[&password_hash], None, None)),
            "b867db875479bcc0287352cdaa4a1755689b8338777d0915e9acd9f6edbc96cb"
        );
    }

    #[test]
    fn multiple_challenge_responses_are_hashed_together() {
        let r1 = yubikey_response(&SECRET, &[1u8; 32]);
        let r2 = yubikey_response(&SECRET, &[2u8; 32]);
        let combined = challenge_result(&[&r1, &r2]).expect("challenge result");
        assert_eq!(combined, sha256(&[&r1, &r2]));
    }

    #[test]
    fn keepass_crate_local_challenge_is_not_compatible() {
        let password_hash = password_key("correct horse battery staple");
        let seed: Vec<u8> = (0u8..32).collect();

        let keepassxc = composite_key(&[&password_hash], Some(&seed), Some(&SECRET));

        let raw_hmac = hmac_sha1(&SECRET, &seed);
        let crate_formula = sha256(&[&password_hash, &raw_hmac]);

        assert_ne!(keepassxc, crate_formula);
    }
}
