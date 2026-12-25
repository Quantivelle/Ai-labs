use super::*;
use std::sync::Arc;

/// A store that always fails, like a locked or broken secure store.
struct FailingStore;

impl SecretStore for FailingStore {
    fn set(&self, _service: &str, _account: &str, _secret: &str) -> Result<(), KeyError> {
        Err(KeyError::Unavailable)
    }

    fn get(&self, _service: &str, _account: &str) -> Result<Option<String>, KeyError> {
        Err(KeyError::Unavailable)
    }

    fn delete(&self, _service: &str, _account: &str) -> Result<(), KeyError> {
        Err(KeyError::Unavailable)
    }
}

// Split so the source never contains a whole key-shaped string: push
// protection would (rightly) block it, even though this key is fake.
const KEY: &str = concat!(
    "sk-or-v1-",
    "0123456789abcdef0123456789abcdef",
    "0123456789abcdef0123456789abcdef"
);

#[test]
fn a_saved_key_is_reported_but_not_returned() {
    let service = KeyService::memory();
    let empty = KeyStatus {
        has_key: false,
        storage: KeyStorage::Session,
    };
    assert_eq!(service.status(), Ok(empty));

    let saved = service.set_openrouter_key(&format!("  {KEY}  ")).unwrap();
    assert_eq!(
        saved,
        KeyStatus {
            has_key: true,
            storage: KeyStorage::Session,
        }
    );
    // The stored key is trimmed, and stays inside Rust.
    assert_eq!(
        service.store.get(SERVICE, ACCOUNT),
        Ok(Some(KEY.to_string()))
    );
}

#[test]
fn bad_keys_are_rejected_and_nothing_is_stored() {
    let service = KeyService::memory();
    let too_long = "x".repeat(MAX_KEY_CHARS + 1);
    let bad_keys = [
        "",
        "   ",
        "short",
        "has spaces in the middle of the key",
        too_long.as_str(),
    ];
    for bad in bad_keys {
        assert_eq!(
            service.set_openrouter_key(bad),
            Err(KeyError::InvalidInput),
            "{bad:?}"
        );
    }
    assert!(!service.status().unwrap().has_key);
}

#[test]
fn a_new_key_replaces_the_old_one() {
    let service = KeyService::memory();
    service.set_openrouter_key(KEY).unwrap();
    let other = format!("sk-or-v1-{}", "f".repeat(64));
    service.set_openrouter_key(&other).unwrap();
    assert_eq!(
        service.store.get(SERVICE, ACCOUNT),
        Ok(Some(other))
    );
}

#[test]
fn deleting_a_key_is_safe_to_repeat() {
    let service = KeyService::memory();
    service.set_openrouter_key(KEY).unwrap();
    assert!(!service.delete_openrouter_key().unwrap().has_key);
    assert!(!service.delete_openrouter_key().unwrap().has_key);
    assert_eq!(service.store.get(SERVICE, ACCOUNT), Ok(None));
}

#[test]
fn a_broken_store_reports_unavailable() {
    let service = KeyService::with_store(Arc::new(FailingStore), KeyStorage::Secure);
    assert_eq!(service.status(), Err(KeyError::Unavailable));
    assert_eq!(
        service.set_openrouter_key(KEY),
        Err(KeyError::Unavailable)
    );
    assert_eq!(
        service.delete_openrouter_key(),
        Err(KeyError::Unavailable)
    );
}
