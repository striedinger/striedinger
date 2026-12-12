use std::sync::{Mutex, MutexGuard, PoisonError};

pub fn lean_slot() -> MutexGuard<'static, ()> {
    static SLOT: Mutex<()> = Mutex::new(());
    SLOT.lock().unwrap_or_else(PoisonError::into_inner)
}
