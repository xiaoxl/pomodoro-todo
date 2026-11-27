use std::sync::{Arc, Mutex};
use std::time::Duration;

use tauri::{AppHandle, Emitter};
use tauri_plugin_notification::NotificationExt;

use crate::db::Database;
use crate::models::{AppSettings, TimerFinishedPayload, TimerMode, TimerSnapshot, TimerStatus};
use crate::tray::{show_flyout, update_tray_tooltip};

pub struct TimerInner {
    pub mode: TimerMode,
    pub status: TimerStatus,
    pub remaining_secs: u32,
    pub total_secs: u32,
    pub completed_rounds: u32,
    pub active_todo_id: Option<String>,
    pub settings: AppSettings,
    pub pinned: bool,
}

pub struct AppState {
    pub db: Arc<Database>,
    pub timer: Mutex<TimerInner>,
}

impl AppState {
    pub fn new(db: Arc<Database>) -> Self {
        let settings = db.load_settings();
        let initial_secs = settings.duration_secs(TimerMode::Focus);
        Self {
            db,
            timer: Mutex::new(TimerInner {
                mode: TimerMode::Focus,
                status: TimerStatus::Idle,
                remaining_secs: initial_secs,
                total_secs: initial_secs,
                completed_rounds: 0,
                active_todo_id: None,
                settings,
                pinned: false,
            }),
        }
    }

    pub fn snapshot(&self) -> TimerSnapshot {
        let guard = self.timer.lock().unwrap();
        let active_todo_title = guard
            .active_todo_id
            .as_deref()
            .and_then(|id| self.db.get_todo_title(id).ok().flatten());
        let today_pomodoros = self.db.count_today_pomodoros().unwrap_or(0);

        TimerSnapshot {
            mode: guard.mode,
            status: guard.status,
            remaining_secs: guard.remaining_secs,
            total_secs: guard.total_secs,
            completed_rounds: guard.completed_rounds,
            active_todo_id: guard.active_todo_id.clone(),
            active_todo_title,
            today_pomodoros,
            pinned: guard.pinned,
        }
    }

    pub fn start(&self, app: &AppHandle) -> TimerSnapshot {
        let (should_notify, mode, todo_title) = {
            let mut guard = self.timer.lock().unwrap();
            let was_idle = guard.status == TimerStatus::Idle;
            if guard.remaining_secs == 0 {
                let dur = guard.settings.duration_secs(guard.mode);
                guard.remaining_secs = dur;
                guard.total_secs = dur;
            }
            guard.status = TimerStatus::Running;
            let title = guard
                .active_todo_id
                .as_deref()
                .and_then(|id| self.db.get_todo_title(id).ok().flatten());
            (was_idle && guard.settings.notifications_enabled, guard.mode, title)
        };

        let snap = self.snapshot();
        update_tray_tooltip(app, &snap);
        let _ = app.emit("timer:tick", &snap);

        if should_notify {
            let body = match (&mode, &todo_title) {
                (TimerMode::Focus, Some(t)) => format!("开始专注：{}", t),
                (TimerMode::Focus, None) => "专注时间开始，保持心流！".to_string(),
                (TimerMode::ShortBreak, _) => "短休开始，起身活动一下吧。".to_string(),
                (TimerMode::LongBreak, _) => "长休开始，好好放松一下。".to_string(),
            };
            let _ = app
                .notification()
                .builder()
                .title(format!("FocusTray · {}开始", mode.label_zh()))
                .body(body)
                .show();
        }

        snap
    }

    pub fn pause(&self, app: &AppHandle) -> TimerSnapshot {
        {
            let mut guard = self.timer.lock().unwrap();
            if guard.status == TimerStatus::Running {
                guard.status = TimerStatus::Paused;
            }
        }
        let snap = self.snapshot();
        update_tray_tooltip(app, &snap);
        let _ = app.emit("timer:tick", &snap);
        snap
    }

    pub fn toggle(&self, app: &AppHandle) -> TimerSnapshot {
        let is_running = self.timer.lock().unwrap().status == TimerStatus::Running;
        if is_running {
            self.pause(app)
        } else {
            self.start(app)
        }
    }

    pub fn reset(&self, app: &AppHandle) -> TimerSnapshot {
        {
            let mut guard = self.timer.lock().unwrap();
            let dur = guard.settings.duration_secs(guard.mode);
            guard.remaining_secs = dur;
            guard.total_secs = dur;
            guard.status = TimerStatus::Idle;
        }
        let snap = self.snapshot();
        update_tray_tooltip(app, &snap);
        let _ = app.emit("timer:tick", &snap);
        snap
    }

    pub fn set_mode(&self, app: &AppHandle, mode: TimerMode) -> TimerSnapshot {
        {
            let mut guard = self.timer.lock().unwrap();
            guard.mode = mode;
            let dur = guard.settings.duration_secs(mode);
            guard.remaining_secs = dur;
            guard.total_secs = dur;
            guard.status = TimerStatus::Idle;
        }
        let snap = self.snapshot();
        update_tray_tooltip(app, &snap);
        let _ = app.emit("timer:tick", &snap);
        snap
    }

    pub fn skip(&self, app: &AppHandle) -> TimerSnapshot {
        {
            let mut guard = self.timer.lock().unwrap();
            let next_mode = match guard.mode {
                TimerMode::Focus => {
                    let interval = guard.settings.long_break_interval.max(1);
                    if (guard.completed_rounds + 1) % interval == 0 {
                        TimerMode::LongBreak
                    } else {
                        TimerMode::ShortBreak
                    }
                }
                TimerMode::ShortBreak | TimerMode::LongBreak => TimerMode::Focus,
            };
            guard.mode = next_mode;
            let dur = guard.settings.duration_secs(next_mode);
            guard.remaining_secs = dur;
            guard.total_secs = dur;
            guard.status = TimerStatus::Idle;
        }
        let snap = self.snapshot();
        update_tray_tooltip(app, &snap);
        let _ = app.emit("timer:tick", &snap);
        snap
    }

    pub fn set_active_todo(&self, app: &AppHandle, todo_id: Option<String>) -> TimerSnapshot {
        {
            let mut guard = self.timer.lock().unwrap();
            guard.active_todo_id = todo_id;
        }
        let snap = self.snapshot();
        update_tray_tooltip(app, &snap);
        let _ = app.emit("timer:tick", &snap);
        snap
    }

    pub fn set_pinned(&self, pinned: bool) -> bool {
        let mut guard = self.timer.lock().unwrap();
        guard.pinned = pinned;
        guard.pinned
    }

    pub fn is_pinned(&self) -> bool {
        self.timer.lock().unwrap().pinned
    }

    pub fn get_settings(&self) -> AppSettings {
        self.timer.lock().unwrap().settings.clone()
    }

    pub fn update_settings(&self, app: &AppHandle, new_settings: AppSettings) -> Result<TimerSnapshot, String> {
        self.db.save_settings(&new_settings)?;
        {
            let mut guard = self.timer.lock().unwrap();
            let was_idle = guard.status == TimerStatus::Idle;
            guard.settings = new_settings;
            if was_idle {
                let dur = guard.settings.duration_secs(guard.mode);
                guard.remaining_secs = dur;
                guard.total_secs = dur;
            }
        }
        let snap = self.snapshot();
        update_tray_tooltip(app, &snap);
        let _ = app.emit("timer:tick", &snap);
        Ok(snap)
    }
}

pub fn spawn_timer_loop(app: AppHandle, state: Arc<AppState>) {
    tauri::async_runtime::spawn(async move {
        let mut ticker = tokio::time::interval(Duration::from_secs(1));
        ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);

        loop {
            ticker.tick().await;

            let finished_info = {
                let mut guard = state.timer.lock().unwrap();
                if guard.status != TimerStatus::Running {
                    continue;
                }

                if guard.remaining_secs > 1 {
                    guard.remaining_secs -= 1;
                    None
                } else {
                    let finished_mode = guard.mode;
                    let finished_duration = guard.total_secs;
                    let active_todo_id = guard.active_todo_id.clone();

                    let next_mode = match finished_mode {
                        TimerMode::Focus => {
                            guard.completed_rounds += 1;
                            let interval = guard.settings.long_break_interval.max(1);
                            if guard.completed_rounds % interval == 0 {
                                TimerMode::LongBreak
                            } else {
                                TimerMode::ShortBreak
                            }
                        }
                        TimerMode::ShortBreak | TimerMode::LongBreak => TimerMode::Focus,
                    };

                    let next_dur = guard.settings.duration_secs(next_mode);
                    guard.mode = next_mode;
                    guard.remaining_secs = next_dur;
                    guard.total_secs = next_dur;

                    let auto_start = match next_mode {
                        TimerMode::Focus => guard.settings.auto_start_focus,
                        TimerMode::ShortBreak | TimerMode::LongBreak => {
                            guard.settings.auto_start_break
                        }
                    };
                    guard.status = if auto_start {
                        TimerStatus::Running
                    } else {
                        TimerStatus::Idle
                    };

                    Some((
                        finished_mode,
                        next_mode,
                        finished_duration,
                        active_todo_id,
                        guard.settings.notifications_enabled,
                        guard.settings.popup_on_finish,
                    ))
                }
            };

            if let Some((
                finished_mode,
                next_mode,
                finished_duration,
                active_todo_id,
                notifications_enabled,
                popup_on_finish,
            )) = finished_info
            {
                let today_pomodoros = if finished_mode == TimerMode::Focus {
                    state
                        .db
                        .record_completed_focus(active_todo_id.as_deref(), finished_duration)
                        .unwrap_or(0)
                } else {
                    state.db.count_today_pomodoros().unwrap_or(0)
                };

                let active_todo_title = active_todo_id
                    .as_deref()
                    .and_then(|id| state.db.get_todo_title(id).ok().flatten());

                let payload = TimerFinishedPayload {
                    finished_mode,
                    next_mode,
                    active_todo_id,
                    active_todo_title: active_todo_title.clone(),
                    today_pomodoros,
                };

                if notifications_enabled {
                    let (title, body) = match finished_mode {
                        TimerMode::Focus => {
                            let task_hint = active_todo_title
                                .map(|t| format!("任务「{}」已完成一个番茄！", t))
                                .unwrap_or_else(|| "完成一个专注番茄！".to_string());
                            (
                                "FocusTray · 专注结束 🍅",
                                format!("{} 建议休息一下。", task_hint),
                            )
                        }
                        TimerMode::ShortBreak | TimerMode::LongBreak => (
                            "FocusTray · 休息结束",
                            "精力已恢复，准备好开始下一轮专注了吗？".to_string(),
                        ),
                    };
                    let _ = app.notification().builder().title(title).body(body).show();
                }

                if popup_on_finish {
                    show_flyout(&app);
                }

                let _ = app.emit("timer:finished", &payload);
            }

            let snap = state.snapshot();
            update_tray_tooltip(&app, &snap);
            let _ = app.emit("timer:tick", &snap);
        }
    });
}
