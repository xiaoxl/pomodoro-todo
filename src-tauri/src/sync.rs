use crate::models::TodoItem;

/// Abstraction layer for future remote sync providers (Cloudflare D1, Google Tasks, etc.).
/// Local SQLite already tracks `id (UUID)`, `updated_at`, `deleted_at`, and `dirty`
/// so plugging in a remote sync engine requires zero UI or timer changes.
#[allow(dead_code)]
pub trait TodoSyncProvider: Send + Sync {
    fn provider_name(&self) -> &'static str;
    fn push_dirty(&self, dirty_items: &[TodoItem]) -> Result<Vec<String>, String>;
    fn pull_since(&self, since_ms: i64) -> Result<Vec<TodoItem>, String>;
}
