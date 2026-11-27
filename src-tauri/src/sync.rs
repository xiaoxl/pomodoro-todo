use std::sync::Arc;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

use crate::models::{AppSettings, SyncResult, TodoItem};
use crate::timer::AppState;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SyncRequestPayload<'a> {
    since: i64,
    changes: &'a [TodoItem],
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RemoteTodoRecord {
    id: String,
    provider: String,
    title: String,
    completed: bool,
    pomodoros_done: u32,
    created_at: i64,
    updated_at: i64,
    deleted_at: Option<i64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SyncResponsePayload {
    server_time: i64,
    pushed_count: usize,
    pulled: Vec<RemoteTodoRecord>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct HealthResponse {
    ok: bool,
    total_todos: Option<u64>,
}

fn normalize_base_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Err("请先填写 Cloudflare Worker 地址".to_string());
    }
    if !trimmed.starts_with("http://") && !trimmed.starts_with("https://") {
        return Err("Worker 地址必须以 https:// 或 http:// 开头".to_string());
    }
    Ok(trimmed.to_string())
}

fn build_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|e| format!("初始化 HTTP 客户端失败: {}", e))
}

pub async fn test_d1_connection(url: &str, token: &str) -> Result<String, String> {
    let base = normalize_base_url(url)?;
    let token = token.trim();
    if token.is_empty() {
        return Err("请先填写访问密钥 (SYNC_TOKEN)".to_string());
    }

    let client = build_client()?;
    let resp = client
        .get(format!("{}/health", base))
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("无法连接到 Worker: {}", e))?;

    if resp.status().as_u16() == 401 {
        return Err("鉴权失败：SYNC_TOKEN 不正确".to_string());
    }
    if !resp.status().is_success() {
        return Err(format!("服务端返回错误状态码: {}", resp.status()));
    }

    let body: HealthResponse = resp
        .json()
        .await
        .map_err(|e| format!("解析响应失败: {}", e))?;

    if body.ok {
        Ok(format!(
            "连接成功！云端 D1 当前共有 {} 条任务记录",
            body.total_todos.unwrap_or(0)
        ))
    } else {
        Err("服务端返回异常状态".to_string())
    }
}

pub async fn sync_with_d1(
    app: &AppHandle,
    state: &Arc<AppState>,
    settings: &AppSettings,
) -> Result<SyncResult, String> {
    let base = normalize_base_url(&settings.sync_url)?;
    let token = settings.sync_token.trim();
    if token.is_empty() {
        return Err("请先填写访问密钥 (SYNC_TOKEN)".to_string());
    }

    let dirty_items = state.db.list_dirty_todos()?;
    let since = state.db.get_last_sync_at();

    let client = build_client()?;
    let resp = client
        .post(format!("{}/sync", base))
        .bearer_auth(token)
        .json(&SyncRequestPayload {
            since,
            changes: &dirty_items,
        })
        .send()
        .await
        .map_err(|e| format!("同步请求失败: {}", e))?;

    if resp.status().as_u16() == 401 {
        return Err("同步失败：SYNC_TOKEN 不正确".to_string());
    }
    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        return Err(format!("同步失败 ({}): {}", status, text));
    }

    let payload: SyncResponsePayload = resp
        .json()
        .await
        .map_err(|e| format!("解析同步结果失败: {}", e))?;

    if !dirty_items.is_empty() {
        state.db.mark_todos_synced(&dirty_items)?;
    }

    let remote_todos: Vec<TodoItem> = payload
        .pulled
        .into_iter()
        .map(|r| TodoItem {
            id: r.id,
            provider: r.provider,
            title: r.title,
            completed: r.completed,
            pomodoros_done: r.pomodoros_done,
            created_at: r.created_at,
            updated_at: r.updated_at,
            deleted_at: r.deleted_at,
            dirty: false,
        })
        .collect();

    let pulled_count = remote_todos.len();
    if !remote_todos.is_empty() {
        state.db.upsert_remote_todos(&remote_todos)?;
    }

    let max_remote_ts = remote_todos
        .iter()
        .map(|t| t.updated_at)
        .max()
        .unwrap_or(0);
    let next_cursor = payload.server_time.max(max_remote_ts);
    state.db.set_last_sync_at(next_cursor)?;

    let result = SyncResult {
        pushed: payload.pushed_count,
        pulled: pulled_count,
        synced_at: next_cursor,
        message: format!("已同步：上传 {} 条，拉取 {} 条", payload.pushed_count, pulled_count),
    };

    let _ = app.emit("todos:synced", &result);
    Ok(result)
}

pub fn spawn_auto_sync_loop(app: AppHandle, state: Arc<AppState>) {
    tauri::async_runtime::spawn(async move {
        let mut ticker = tokio::time::interval(Duration::from_secs(60));
        ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);

        loop {
            ticker.tick().await;
            let settings = state.get_settings();
            if !settings.sync_enabled
                || settings.sync_url.trim().is_empty()
                || settings.sync_token.trim().is_empty()
            {
                continue;
            }
            let _ = sync_with_d1(&app, &state, &settings).await;
        }
    });
}
