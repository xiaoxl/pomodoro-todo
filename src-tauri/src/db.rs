use std::path::Path;
use std::sync::Mutex;

use chrono::{Datelike, Local, TimeZone, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use uuid::Uuid;

use crate::models::{AppSettings, TodoItem};

pub struct Database {
    conn: Mutex<Connection>,
}

impl Database {
    pub fn open(db_path: &Path) -> Result<Self, String> {
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let conn = Connection::open(db_path).map_err(|e| e.to_string())?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;

            CREATE TABLE IF NOT EXISTS todos (
                id TEXT PRIMARY KEY,
                provider TEXT NOT NULL DEFAULT 'local',
                title TEXT NOT NULL,
                completed INTEGER NOT NULL DEFAULT 0,
                pomodoros_done INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                deleted_at INTEGER,
                dirty INTEGER NOT NULL DEFAULT 1
            );

            CREATE TABLE IF NOT EXISTS focus_sessions (
                id TEXT PRIMARY KEY,
                todo_id TEXT,
                duration_secs INTEGER NOT NULL,
                completed_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS kv_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            ",
        )
        .map_err(|e| e.to_string())?;

        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub fn list_todos(&self) -> Result<Vec<TodoItem>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, provider, title, completed, pomodoros_done, created_at, updated_at, deleted_at, dirty
                 FROM todos
                 WHERE deleted_at IS NULL
                 ORDER BY completed ASC, created_at DESC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| {
                Ok(TodoItem {
                    id: row.get(0)?,
                    provider: row.get(1)?,
                    title: row.get(2)?,
                    completed: row.get::<_, i64>(3)? != 0,
                    pomodoros_done: row.get(4)?,
                    created_at: row.get(5)?,
                    updated_at: row.get(6)?,
                    deleted_at: row.get(7)?,
                    dirty: row.get::<_, i64>(8)? != 0,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut items = Vec::new();
        for row in rows {
            items.push(row.map_err(|e| e.to_string())?);
        }
        Ok(items)
    }

    pub fn get_todo_title(&self, id: &str) -> Result<Option<String>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT title FROM todos WHERE id = ?1 AND deleted_at IS NULL",
            params![id],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())
    }

    pub fn add_todo(&self, title: &str) -> Result<TodoItem, String> {
        let trimmed = title.trim();
        if trimmed.is_empty() {
            return Err("任务标题不能为空".to_string());
        }
        let now = Utc::now().timestamp_millis();
        let item = TodoItem {
            id: Uuid::new_v4().to_string(),
            provider: "local".to_string(),
            title: trimmed.to_string(),
            completed: false,
            pomodoros_done: 0,
            created_at: now,
            updated_at: now,
            deleted_at: None,
            dirty: true,
        };

        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO todos (id, provider, title, completed, pomodoros_done, created_at, updated_at, deleted_at, dirty)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, NULL, 1)",
            params![
                item.id,
                item.provider,
                item.title,
                0,
                item.pomodoros_done,
                item.created_at,
                item.updated_at
            ],
        )
        .map_err(|e| e.to_string())?;

        Ok(item)
    }

    pub fn toggle_todo(&self, id: &str) -> Result<TodoItem, String> {
        let now = Utc::now().timestamp_millis();
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE todos
             SET completed = CASE WHEN completed = 0 THEN 1 ELSE 0 END,
                 updated_at = ?2,
                 dirty = 1
             WHERE id = ?1 AND deleted_at IS NULL",
            params![id, now],
        )
        .map_err(|e| e.to_string())?;

        conn.query_row(
            "SELECT id, provider, title, completed, pomodoros_done, created_at, updated_at, deleted_at, dirty
             FROM todos WHERE id = ?1",
            params![id],
            |row| {
                Ok(TodoItem {
                    id: row.get(0)?,
                    provider: row.get(1)?,
                    title: row.get(2)?,
                    completed: row.get::<_, i64>(3)? != 0,
                    pomodoros_done: row.get(4)?,
                    created_at: row.get(5)?,
                    updated_at: row.get(6)?,
                    deleted_at: row.get(7)?,
                    dirty: row.get::<_, i64>(8)? != 0,
                })
            },
        )
        .map_err(|e| e.to_string())
    }

    pub fn delete_todo(&self, id: &str) -> Result<(), String> {
        let now = Utc::now().timestamp_millis();
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        // Soft-delete to keep Local-First sync compatible (Cloudflare D1 / Supabase / etc.)
        conn.execute(
            "UPDATE todos SET deleted_at = ?2, updated_at = ?2, dirty = 1 WHERE id = ?1",
            params![id, now],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn record_completed_focus(
        &self,
        todo_id: Option<&str>,
        duration_secs: u32,
    ) -> Result<u32, String> {
        let now = Utc::now().timestamp_millis();
        let session_id = Uuid::new_v4().to_string();
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        conn.execute(
            "INSERT INTO focus_sessions (id, todo_id, duration_secs, completed_at)
             VALUES (?1, ?2, ?3, ?4)",
            params![session_id, todo_id, duration_secs, now],
        )
        .map_err(|e| e.to_string())?;

        if let Some(tid) = todo_id {
            conn.execute(
                "UPDATE todos
                 SET pomodoros_done = pomodoros_done + 1, updated_at = ?2, dirty = 1
                 WHERE id = ?1 AND deleted_at IS NULL",
                params![tid, now],
            )
            .map_err(|e| e.to_string())?;
        }

        drop(conn);
        self.count_today_pomodoros()
    }

    pub fn count_today_pomodoros(&self) -> Result<u32, String> {
        let now_local = Local::now();
        let start_of_day = Local
            .with_ymd_and_hms(
                now_local.year(),
                now_local.month(),
                now_local.day(),
                0,
                0,
                0,
            )
            .single()
            .map(|dt| dt.timestamp_millis())
            .unwrap_or(0);

        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let count: u32 = conn
            .query_row(
                "SELECT COUNT(*) FROM focus_sessions WHERE completed_at >= ?1",
                params![start_of_day],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?;
        Ok(count)
    }

    pub fn load_settings(&self) -> AppSettings {
        let conn = match self.conn.lock() {
            Ok(c) => c,
            Err(_) => return AppSettings::default(),
        };
        let raw: Option<String> = conn
            .query_row(
                "SELECT value FROM kv_settings WHERE key = 'app_settings'",
                [],
                |row| row.get(0),
            )
            .optional()
            .unwrap_or(None);

        raw.and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default()
    }

    pub fn save_settings(&self, settings: &AppSettings) -> Result<(), String> {
        let json = serde_json::to_string(settings).map_err(|e| e.to_string())?;
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO kv_settings (key, value) VALUES ('app_settings', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![json],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn list_dirty_todos(&self) -> Result<Vec<TodoItem>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, provider, title, completed, pomodoros_done, created_at, updated_at, deleted_at, dirty
                 FROM todos
                 WHERE dirty = 1",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| {
                Ok(TodoItem {
                    id: row.get(0)?,
                    provider: row.get(1)?,
                    title: row.get(2)?,
                    completed: row.get::<_, i64>(3)? != 0,
                    pomodoros_done: row.get(4)?,
                    created_at: row.get(5)?,
                    updated_at: row.get(6)?,
                    deleted_at: row.get(7)?,
                    dirty: row.get::<_, i64>(8)? != 0,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut items = Vec::new();
        for row in rows {
            items.push(row.map_err(|e| e.to_string())?);
        }
        Ok(items)
    }

    pub fn mark_todos_synced(&self, items: &[TodoItem]) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        for item in items {
            // Only clear dirty flag if the row wasn't edited again while the network request was in flight
            conn.execute(
                "UPDATE todos SET dirty = 0 WHERE id = ?1 AND updated_at <= ?2",
                params![item.id, item.updated_at],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn upsert_remote_todos(&self, items: &[TodoItem]) -> Result<usize, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut applied = 0usize;
        for item in items {
            let changed = conn
                .execute(
                    "INSERT INTO todos (id, provider, title, completed, pomodoros_done, created_at, updated_at, deleted_at, dirty)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0)
                     ON CONFLICT(id) DO UPDATE SET
                       provider = excluded.provider,
                       title = excluded.title,
                       completed = excluded.completed,
                       pomodoros_done = excluded.pomodoros_done,
                       updated_at = excluded.updated_at,
                       deleted_at = excluded.deleted_at,
                       dirty = 0
                     WHERE excluded.updated_at >= todos.updated_at",
                    params![
                        item.id,
                        item.provider,
                        item.title,
                        if item.completed { 1 } else { 0 },
                        item.pomodoros_done,
                        item.created_at,
                        item.updated_at,
                        item.deleted_at,
                    ],
                )
                .map_err(|e| e.to_string())?;
            applied += changed;
        }
        Ok(applied)
    }

    pub fn get_last_sync_at(&self) -> i64 {
        let conn = match self.conn.lock() {
            Ok(c) => c,
            Err(_) => return 0,
        };
        conn.query_row(
            "SELECT value FROM kv_settings WHERE key = 'd1_last_sync_at'",
            [],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .unwrap_or(None)
        .and_then(|s| s.parse::<i64>().ok())
        .unwrap_or(0)
    }

    pub fn set_last_sync_at(&self, ts: i64) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO kv_settings (key, value) VALUES ('d1_last_sync_at', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![ts.to_string()],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }
}
