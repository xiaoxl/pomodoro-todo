use std::sync::Arc;

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};
use tauri_plugin_positioner::{Position, WindowExt};

use crate::models::{TimerSnapshot, TimerStatus};
use crate::timer::AppState;

pub const TRAY_ID: &str = "focustray-main";

pub fn setup_tray(app: &AppHandle, state: Arc<AppState>) -> tauri::Result<()> {
    let toggle_item = MenuItem::with_id(app, "toggle-window", "打开 / 隐藏小窗", true, None::<&str>)?;
    let start_pause_item =
        MenuItem::with_id(app, "toggle-timer", "开始 / 暂停专注", true, None::<&str>)?;
    let reset_item = MenuItem::with_id(app, "reset-timer", "重置当前计时", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", "退出 FocusTray", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[&toggle_item, &start_pause_item, &reset_item, &sep, &quit_item],
    )?;

    let state_menu = Arc::clone(&state);

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip("FocusTray · 点击打开番茄钟")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, event| match event.id.as_ref() {
            "toggle-window" => toggle_flyout(app),
            "toggle-timer" => {
                state_menu.toggle(app);
            }
            "reset-timer" => {
                state_menu.reset(app);
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            let app = tray.app_handle();
            tauri_plugin_positioner::on_tray_event(app, &event);

            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_flyout(app);
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}

pub fn toggle_flyout(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let is_visible = window.is_visible().unwrap_or(false);
        if is_visible {
            let _ = window.hide();
        } else {
            show_flyout(app);
        }
    }
}

pub fn show_flyout(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if window.move_window(Position::TrayCenter).is_err() {
            let _ = window.move_window(Position::BottomRight);
        }
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

pub fn update_tray_tooltip(app: &AppHandle, snapshot: &TimerSnapshot) {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let mins = snapshot.remaining_secs / 60;
        let secs = snapshot.remaining_secs % 60;
        let status_prefix = match snapshot.status {
            TimerStatus::Running => format!("🍅 {} {:02}:{:02}", snapshot.mode.label_zh(), mins, secs),
            TimerStatus::Paused => format!("⏸ {} {:02}:{:02}", snapshot.mode.label_zh(), mins, secs),
            TimerStatus::Idle => format!("FocusTray · 今日 {} 🍅", snapshot.today_pomodoros),
        };

        let tooltip = match &snapshot.active_todo_title {
            Some(title) if snapshot.status != TimerStatus::Idle => {
                format!("{} · {}", status_prefix, title)
            }
            _ => status_prefix,
        };
        let _ = tray.set_tooltip(Some(tooltip));
    }
}
