//! API keys. Only this module talks to the operating system's secure store.
//!
//! The UI sends a key here once. Afterwards it only learns whether a key
//! exists; the key itself never goes back to the UI, into logs, or into
//! errors.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock, PoisonError};

use serde::Serialize;

/// The app's name in the secure store.
const SERVICE: &str = "com.quantivelle.ailabs";
/// Only one user: the person who installed the app.
const ACCOUNT: &str = "openrouter-api-key";
const MIN_KEY_CHARS: usize = 20;
const MAX_KEY_CHARS: usize = 512;

/// Sent to the UI as a code. The UI owns the wording.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum KeyError {
    InvalidInput,
    Unavailable,
}

/// Where a key is kept, told to the UI so it can warn the user.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum KeyStorage {
    /// The operating system's secure store.
    Secure,
    /// Only in memory, until the app closes.
    Session,
}

/// What the UI may know about the key: whether one exists, and where it is.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KeyStatus {
    pub has_key: bool,
    pub storage: KeyStorage,
}

/// A place that keeps secrets. The OS store is used normally; memory is the
/// fallback when no secure store is available, and in tests.
trait SecretStore: Send + Sync {
    fn set(&self, service: &str, account: &str, secret: &str) -> Result<(), KeyError>;
    fn get(&self, service: &str, account: &str) -> Result<Option<String>, KeyError>;
    fn delete(&self, service: &str, account: &str) -> Result<(), KeyError>;
}

/// The operating system's secure store, through the `keyring-core` crates:
/// Android Keystore on Android, Keychain on macOS, Credential Manager on
/// Windows and the Secret Service on Linux.
struct OsStore;

impl OsStore {
    /// Sets the platform store as the default, once. False means memory only.
    fn available() -> bool {
        static AVAILABLE: OnceLock<bool> = OnceLock::new();
        *AVAILABLE.get_or_init(|| match use_os_store() {
            Ok(()) => true,
            Err(error) => {
                // Creating a store involves no secret, so the error is safe.
                log::warn!("No secure key store: {error}. Keys stay in memory.");
                false
            }
        })
    }
}

impl SecretStore for OsStore {
    fn set(&self, service: &str, account: &str, secret: &str) -> Result<(), KeyError> {
        entry(service, account)?
            .set_password(secret)
            .map_err(|_| store_failed("saved"))
    }

    fn get(&self, service: &str, account: &str) -> Result<Option<String>, KeyError> {
        match entry(service, account)?.get_password() {
            Ok(secret) => Ok(Some(secret)),
            Err(keyring_core::Error::NoEntry) => Ok(None),
            Err(_) => Err(store_failed("read")),
        }
    }

    fn delete(&self, service: &str, account: &str) -> Result<(), KeyError> {
        match entry(service, account)?.delete_credential() {
            Ok(()) => Ok(()),
            // Deleting a key that is already gone is not an error.
            Err(keyring_core::Error::NoEntry) => Ok(()),
            Err(_) => Err(store_failed("deleted")),
        }
    }
}

fn entry(service: &str, account: &str) -> Result<keyring_core::Entry, KeyError> {
    keyring_core::Entry::new(service, account).map_err(|_| store_failed("opened"))
}

/// Logs a fixed message. Store errors are never logged: some carry the
/// stored bytes, and those bytes are the secret.
fn store_failed(action: &str) -> KeyError {
    log::error!("The secure key store could not be {action}.");
    KeyError::Unavailable
}

/// Chooses the store for this operating system and makes it the default.
/// This follows the small sample code in the `keyring` crate's `cli` module.
#[allow(unused_variables)]
fn use_os_store() -> Result<(), keyring_core::Error> {
    let config: HashMap<&str, &str> = HashMap::new();
    #[cfg(target_os = "android")]
    {
        use android_native_keyring_store::Store;
        keyring_core::set_default_store(Store::new_with_configuration(&config)?);
        Ok(())
    }
    #[cfg(target_os = "macos")]
    {
        use apple_native_keyring_store::keychain::Store;
        keyring_core::set_default_store(Store::new_with_configuration(&config)?);
        Ok(())
    }
    #[cfg(target_os = "windows")]
    {
        use windows_native_keyring_store::Store;
        keyring_core::set_default_store(Store::new_with_configuration(&config)?);
        Ok(())
    }
    #[cfg(all(
        unix,
        not(any(target_os = "macos", target_os = "ios", target_os = "android"))
    ))]
    {
        use zbus_secret_service_keyring_store::Store;
        keyring_core::set_default_store(Store::new_with_configuration(&config)?);
        Ok(())
    }
    #[cfg(not(any(
        target_os = "android",
        target_os = "macos",
        target_os = "windows",
        all(
            unix,
            not(any(target_os = "macos", target_os = "ios", target_os = "android"))
        )
    )))]
    {
        Err(keyring_core::Error::NotSupportedByStore(
            "No secure store on this platform".to_string(),
        ))
    }
}

/// Secrets in memory only. Used when no secure store exists, and in tests.
struct MemoryStore {
    secrets: Mutex<HashMap<(String, String), String>>,
}

impl MemoryStore {
    fn new() -> Self {
        Self {
            secrets: Mutex::new(HashMap::new()),
        }
    }
}

impl SecretStore for MemoryStore {
    fn set(&self, service: &str, account: &str, secret: &str) -> Result<(), KeyError> {
        let mut secrets = self.secrets.lock().unwrap_or_else(PoisonError::into_inner);
        secrets.insert(
            (service.to_string(), account.to_string()),
            secret.to_string(),
        );
        Ok(())
    }

    fn get(&self, service: &str, account: &str) -> Result<Option<String>, KeyError> {
        let secrets = self.secrets.lock().unwrap_or_else(PoisonError::into_inner);
        Ok(secrets
            .get(&(service.to_string(), account.to_string()))
            .cloned())
    }

    fn delete(&self, service: &str, account: &str) -> Result<(), KeyError> {
        let mut secrets = self.secrets.lock().unwrap_or_else(PoisonError::into_inner);
        secrets.remove(&(service.to_string(), account.to_string()));
        Ok(())
    }
}

/// Saves and removes the OpenRouter key.
#[derive(Clone)]
pub struct KeyService {
    store: Arc<dyn SecretStore>,
    storage: KeyStorage,
}

impl KeyService {
    /// The OS secure store if there is one, otherwise memory for this session.
    pub fn new_default() -> Self {
        if OsStore::available() {
            Self::with_store(Arc::new(OsStore), KeyStorage::Secure)
        } else {
            Self::with_store(Arc::new(MemoryStore::new()), KeyStorage::Session)
        }
    }

    fn with_store(store: Arc<dyn SecretStore>, storage: KeyStorage) -> Self {
        Self { store, storage }
    }

    #[cfg(test)]
    fn memory() -> Self {
        Self::with_store(Arc::new(MemoryStore::new()), KeyStorage::Session)
    }

    pub fn status(&self) -> Result<KeyStatus, KeyError> {
        Ok(KeyStatus {
            has_key: self.store.get(SERVICE, ACCOUNT)?.is_some(),
            storage: self.storage,
        })
    }

    /// The saved key, for Rust code that calls OpenRouter. This never
    /// goes to the UI, into logs, or into errors.
    pub fn get_key(&self) -> Result<Option<String>, KeyError> {
        self.store.get(SERVICE, ACCOUNT)
    }

    pub fn set_openrouter_key(&self, api_key: &str) -> Result<KeyStatus, KeyError> {
        let cleaned = clean_key(api_key)?;
        self.store.set(SERVICE, ACCOUNT, &cleaned)?;
        self.status()
    }

    pub fn delete_openrouter_key(&self) -> Result<KeyStatus, KeyError> {
        self.store.delete(SERVICE, ACCOUNT)?;
        self.status()
    }
}

/// Trims the key and checks its basic shape. Whether OpenRouter accepts it
/// is only known when the key is used, in the AI chat work.
fn clean_key(api_key: &str) -> Result<String, KeyError> {
    let cleaned = api_key.trim();
    let length = cleaned.chars().count();
    let has_space_or_control = cleaned
        .chars()
        .any(|character| character.is_whitespace() || character.is_control());
    if !(MIN_KEY_CHARS..=MAX_KEY_CHARS).contains(&length) || has_space_or_control {
        Err(KeyError::InvalidInput)
    } else {
        Ok(cleaned.to_string())
    }
}

#[cfg(test)]
#[path = "keys_tests.rs"]
mod tests;
