//! Reads that take seconds, one at a time for each key.

use std::collections::HashMap;
use std::hash::Hash;
use std::sync::{Arc, Mutex, PoisonError};

/// Held while the key's report is read.
type Turn = tokio::sync::Mutex<()>;

/// One turn per key. Someone trying out periods must not take up the service's
/// connections.
#[derive(Debug)]
pub(super) struct Turns<K>(Mutex<HashMap<K, Arc<Turn>>>);

impl<K> Default for Turns<K> {
    fn default() -> Self {
        Self(Mutex::default())
    }
}

impl<K: Eq + Hash> Turns<K> {
    /// Waits for the key's turn. Drops the turns nobody holds or waits for.
    pub(super) async fn wait(&self, key: K) -> tokio::sync::OwnedMutexGuard<()> {
        let turn = {
            let mut turns = self.0.lock().unwrap_or_else(PoisonError::into_inner);
            turns.retain(|_, turn| Arc::strong_count(turn) > 1);
            turns.entry(key).or_default().clone()
        };
        turn.lock_owned().await
    }
}
