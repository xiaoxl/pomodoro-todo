use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TimerMode {
    Focus,
    ShortBreak,
    LongBreak,
}

impl TimerMode {
    pub fn label_zh(&self) -> &'static str {
        match self {
            TimerMode::Focus => "专注",
            TimerMode::ShortBreak => "短休",
            TimerMode::LongBreak => "长休",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TimerStatus {
    Idle,
    Running,
    Paused,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AppSettings {
    pub focus_minutes: u32,
    pub short_break_minutes: u32,
    pub long_break_minutes: u32,
    pub long_break_interval: u32,
    pub auto_start_break: bool,
    pub auto_start_focus: bool,
    pub sound_enabled: bool,
    pub notifications_enabled: bool,
    pub popup_on_finish: bool,
    pub theme: String, // "system" | "light" | "dark"
    pub sync_enabled: bool,
    pub sync_url: String,
    pub sync_token: String,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            focus_minutes: 25,
            short_break_minutes: 5,
            long_break_minutes: 15,
            long_break_interval: 4,
            auto_start_break: false,
            auto_start_focus: false,
            sound_enabled: true,
            notifications_enabled: true,
            popup_on_finish: true,
            theme: "system".to_string(),
            sync_enabled: false,
            sync_url: String::new(),
            sync_token: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncResult {
    pub pushed: usize,
    pub pulled: usize,
    pub synced_at: i64,
    pub message: String,
}

impl AppSettings {
    pub fn duration_secs(&self, mode: TimerMode) -> u32 {
        match mode {
            TimerMode::Focus => self.focus_minutes.max(1) * 60,
            TimerMode::ShortBreak => self.short_break_minutes.max(1) * 60,
            TimerMode::LongBreak => self.long_break_minutes.max(1) * 60,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimerSnapshot {
    pub mode: TimerMode,
    pub status: TimerStatus,
    pub remaining_secs: u32,
    pub total_secs: u32,
    pub completed_rounds: u32,
    pub active_todo_id: Option<String>,
    pub active_todo_title: Option<String>,
    pub today_pomodoros: u32,
    pub pinned: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimerFinishedPayload {
    pub finished_mode: TimerMode,
    pub next_mode: TimerMode,
    pub active_todo_id: Option<String>,
    pub active_todo_title: Option<String>,
    pub today_pomodoros: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TodoItem {
    pub id: String,
    pub provider: String,
    pub title: String,
    pub completed: bool,
    pub pomodoros_done: u32,
    pub created_at: i64,
    pub updated_at: i64,
    pub deleted_at: Option<i64>,
    pub dirty: bool,
}
