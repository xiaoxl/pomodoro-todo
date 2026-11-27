mod db;
mod models;
mod sync;
mod timer;
mod tray;

use std::sync::Arc;

use tauri::{AppHandle, Manager, State, WindowEvent};
use tauri_plugin_positioner::{Position, WindowExt};

use crate::db::Database;
use crate::models::{AppSettings, SyncResult, TimerMode, TimerSnapshot, TodoItem};
use crate::sync::{spawn_auto_sync_loop, sync_with_d1, test_d1_connection};
use crate::timer::{spawn_timer_loop, AppState};
use crate::tray::{setup_tray, update_tray_tooltip};

#[tauri::command]
fn get_timer_state(state: State<'_, Arc<AppState>>) -> TimerSnapshot {
    state.snapshot()
}

#[tauri::command]
fn timer_start(app: AppHandle, state: State<'_, Arc<AppState>>) -> TimerSnapshot {
    state.start(&app)
}

#[tauri::command]
fn timer_pause(app: AppHandle, state: State<'_, Arc<AppState>>) -> TimerSnapshot {
    state.pause(&app)
}

#[tauri::command]
fn timer_reset(app: AppHandle, state: State<'_, Arc<AppState>>) -> TimerSnapshot {
    state.reset(&app)
}

#[tauri::command]
fn timer_skip(app: AppHandle, state: State<'_, Arc<AppState>>) -> TimerSnapshot {
    state.skip(&app)
}

#[tauri::command]
fn timer_set_mode(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    mode: TimerMode,
) -> TimerSnapshot {
    state.set_mode(&app, mode)
}

#[tauri::command]
fn set_active_todo(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    todo_id: Option<String>,
) -> TimerSnapshot {
    state.set_active_todo(&app, todo_id)
}

#[tauri::command]
fn set_pin_window(state: State<'_, Arc<AppState>>, pinned: bool) -> bool {
    state.set_pinned(pinned)
}

#[tauri::command]
fn hide_window(app: AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
}

#[tauri::command]
fn list_todos(state: State<'_, Arc<AppState>>) -> Result<Vec<TodoItem>, String> {
    state.db.list_todos()
}

#[tauri::command]
fn add_todo(state: State<'_, Arc<AppState>>, title: String) -> Result<TodoItem, String> {
    state.db.add_todo(&title)
}

#[tauri::command]
fn toggle_todo(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    id: String,
) -> Result<TodoItem, String> {
    let item = state.db.toggle_todo(&id)?;
    let snap = state.snapshot();
    update_tray_tooltip(&app, &snap);
    Ok(item)
}

#[tauri::command]
fn delete_todo(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    id: String,
) -> Result<(), String> {
    state.db.delete_todo(&id)?;
    let should_clear = state
        .timer
        .lock()
        .unwrap()
        .active_todo_id
        .as_deref()
        == Some(id.as_str());
    if should_clear {
        state.set_active_todo(&app, None);
    }
    Ok(())
}

#[tauri::command]
fn get_settings(state: State<'_, Arc<AppState>>) -> AppSettings {
    state.get_settings()
}

#[tauri::command]
fn update_settings(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    settings: AppSettings,
) -> Result<TimerSnapshot, String> {
    state.update_settings(&app, settings)
}

#[tauri::command]
async fn sync_now(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<SyncResult, String> {
    let settings = state.get_settings();
    sync_with_d1(&app, &state, &settings).await
}

#[tauri::command]
async fn test_sync_connection(url: String, token: String) -> Result<String, String> {
    test_d1_connection(&url, &token).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_positioner::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve app data dir");
            let db_path = data_dir.join("focustray.db");
            let db = Arc::new(Database::open(&db_path).expect("failed to open sqlite database"));
            let state = Arc::new(AppState::new(db));

            app.manage(Arc::clone(&state));
            setup_tray(app.handle(), Arc::clone(&state))?;
            spawn_timer_loop(app.handle().clone(), Arc::clone(&state));
            spawn_auto_sync_loop(app.handle().clone(), Arc::clone(&state));

            if let Some(window) = app.get_webview_window("main") {
                #[cfg(target_os = "windows")]
                {
                    let _ = window_vibrancy::apply_acrylic(&window, Some((18, 18, 22, 160)));
                }

                let _ = window.move_window(Position::BottomRight);

                let win_clone = window.clone();
                let state_blur = Arc::clone(&state);
                window.on_window_event(move |event| match event {
                    WindowEvent::Focused(false) => {
                        if !state_blur.is_pinned() {
                            let _ = win_clone.hide();
                        }
                    }
                    WindowEvent::CloseRequested { api, .. } => {
                        // Closing the flyout hides to system tray instead of exiting
                        api.prevent_close();
                        let _ = win_clone.hide();
                    }
                    _ => {}
                });
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_timer_state,
            timer_start,
            timer_pause,
            timer_reset,
            timer_skip,
            timer_set_mode,
            set_active_todo,
            set_pin_window,
            hide_window,
            list_todos,
            add_todo,
            toggle_todo,
            delete_todo,
            get_settings,
            update_settings,
            sync_now,
            test_sync_connection,
        ])
        .run(tauri::generate_context!())
        .expect("error while running FocusTray");
}
