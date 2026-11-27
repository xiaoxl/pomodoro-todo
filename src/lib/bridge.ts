import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type SyncResult,
  type TimerFinishedPayload,
  type TimerMode,
  type TimerSnapshot,
  type TodoItem,
} from '../types';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

// ---------------------------------------------------------------------------
// Browser fallback engine (lets you test the full UI via `npm run dev` too)
// ---------------------------------------------------------------------------
const LS_TODOS = 'focustray_todos_v1';
const LS_SETTINGS = 'focustray_settings_v1';
const LS_TODAY = 'focustray_today_v1';

class BrowserFallbackEngine {
  private settings: AppSettings = DEFAULT_SETTINGS;
  private todos: TodoItem[] = [];
  private mode: TimerMode = 'focus';
  private status: 'idle' | 'running' | 'paused' = 'idle';
  private remainingSecs = 25 * 60;
  private totalSecs = 25 * 60;
  private completedRounds = 0;
  private activeTodoId: string | null = null;
  private pinned = false;
  private todayPomodoros = 0;
  private intervalId: number | null = null;
  private tickListeners = new Set<(snap: TimerSnapshot) => void>();
  private finishListeners = new Set<(payload: TimerFinishedPayload) => void>();

  constructor() {
    try {
      const savedSettings = localStorage.getItem(LS_SETTINGS);
      if (savedSettings) {
        this.settings = { ...DEFAULT_SETTINGS, ...JSON.parse(savedSettings) };
      }
      const savedTodos = localStorage.getItem(LS_TODOS);
      if (savedTodos) {
        this.todos = JSON.parse(savedTodos);
      }
      const savedToday = localStorage.getItem(LS_TODAY);
      if (savedToday) {
        const parsed = JSON.parse(savedToday);
        if (parsed.date === new Date().toDateString()) {
          this.todayPomodoros = parsed.count || 0;
        }
      }
    } catch {
      // Ignore storage errors
    }
    this.totalSecs = this.durationFor(this.mode);
    this.remainingSecs = this.totalSecs;
  }

  private durationFor(mode: TimerMode): number {
    if (mode === 'focus') return Math.max(1, this.settings.focusMinutes) * 60;
    if (mode === 'short_break') return Math.max(1, this.settings.shortBreakMinutes) * 60;
    return Math.max(1, this.settings.longBreakMinutes) * 60;
  }

  private persistTodos() {
    try {
      localStorage.setItem(LS_TODOS, JSON.stringify(this.todos));
    } catch {
      // Ignore
    }
  }

  private persistToday() {
    try {
      localStorage.setItem(
        LS_TODAY,
        JSON.stringify({ date: new Date().toDateString(), count: this.todayPomodoros }),
      );
    } catch {
      // Ignore
    }
  }

  snapshot(): TimerSnapshot {
    const active = this.todos.find((t) => t.id === this.activeTodoId && !t.deletedAt);
    return {
      mode: this.mode,
      status: this.status,
      remainingSecs: this.remainingSecs,
      totalSecs: this.totalSecs,
      completedRounds: this.completedRounds,
      activeTodoId: this.activeTodoId,
      activeTodoTitle: active ? active.title : null,
      todayPomodoros: this.todayPomodoros,
      pinned: this.pinned,
    };
  }

  private emitTick() {
    const snap = this.snapshot();
    this.tickListeners.forEach((cb) => cb(snap));
  }

  private ensureInterval() {
    if (this.intervalId !== null) return;
    this.intervalId = window.setInterval(() => {
      if (this.status !== 'running') return;
      if (this.remainingSecs > 1) {
        this.remainingSecs -= 1;
        this.emitTick();
        return;
      }

      const finishedMode = this.mode;
      if (finishedMode === 'focus') {
        this.completedRounds += 1;
        this.todayPomodoros += 1;
        this.persistToday();
        if (this.activeTodoId) {
          const item = this.todos.find((t) => t.id === this.activeTodoId);
          if (item) {
            item.pomodorosDone += 1;
            item.updatedAt = Date.now();
            this.persistTodos();
          }
        }
      }

      const nextMode: TimerMode =
        finishedMode === 'focus'
          ? this.completedRounds % Math.max(1, this.settings.longBreakInterval) === 0
            ? 'long_break'
            : 'short_break'
          : 'focus';

      this.mode = nextMode;
      this.totalSecs = this.durationFor(nextMode);
      this.remainingSecs = this.totalSecs;
      const autoStart =
        nextMode === 'focus' ? this.settings.autoStartFocus : this.settings.autoStartBreak;
      this.status = autoStart ? 'running' : 'idle';

      const active = this.todos.find((t) => t.id === this.activeTodoId);
      const payload: TimerFinishedPayload = {
        finishedMode,
        nextMode,
        activeTodoId: this.activeTodoId,
        activeTodoTitle: active ? active.title : null,
        todayPomodoros: this.todayPomodoros,
      };
      this.finishListeners.forEach((cb) => cb(payload));
      this.emitTick();
    }, 1000);
  }

  start(): TimerSnapshot {
    this.status = 'running';
    this.ensureInterval();
    this.emitTick();
    return this.snapshot();
  }

  pause(): TimerSnapshot {
    if (this.status === 'running') this.status = 'paused';
    this.emitTick();
    return this.snapshot();
  }

  reset(): TimerSnapshot {
    this.status = 'idle';
    this.totalSecs = this.durationFor(this.mode);
    this.remainingSecs = this.totalSecs;
    this.emitTick();
    return this.snapshot();
  }

  skip(): TimerSnapshot {
    const nextMode: TimerMode =
      this.mode === 'focus'
        ? (this.completedRounds + 1) % Math.max(1, this.settings.longBreakInterval) === 0
          ? 'long_break'
          : 'short_break'
        : 'focus';
    return this.setMode(nextMode);
  }

  setMode(mode: TimerMode): TimerSnapshot {
    this.mode = mode;
    this.status = 'idle';
    this.totalSecs = this.durationFor(mode);
    this.remainingSecs = this.totalSecs;
    this.emitTick();
    return this.snapshot();
  }

  setActiveTodo(todoId: string | null): TimerSnapshot {
    this.activeTodoId = todoId;
    this.emitTick();
    return this.snapshot();
  }

  setPinned(pinned: boolean): boolean {
    this.pinned = pinned;
    this.emitTick();
    return this.pinned;
  }

  listTodos(): TodoItem[] {
    return [...this.todos]
      .filter((t) => !t.deletedAt)
      .sort((a, b) => Number(a.completed) - Number(b.completed) || b.createdAt - a.createdAt);
  }

  addTodo(title: string): TodoItem {
    const now = Date.now();
    const item: TodoItem = {
      id: crypto.randomUUID ? crypto.randomUUID() : String(now),
      provider: 'local',
      title: title.trim(),
      completed: false,
      pomodorosDone: 0,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      dirty: true,
    };
    this.todos.unshift(item);
    this.persistTodos();
    return item;
  }

  toggleTodo(id: string): TodoItem {
    const item = this.todos.find((t) => t.id === id);
    if (!item) throw new Error('Todo not found');
    item.completed = !item.completed;
    item.updatedAt = Date.now();
    item.dirty = true;
    this.persistTodos();
    return { ...item };
  }

  deleteTodo(id: string): void {
    const item = this.todos.find((t) => t.id === id);
    if (item) {
      item.deletedAt = Date.now();
      item.updatedAt = Date.now();
      item.dirty = true;
      this.persistTodos();
    }
    if (this.activeTodoId === id) {
      this.activeTodoId = null;
      this.emitTick();
    }
  }

  getSettings(): AppSettings {
    return { ...this.settings };
  }

  updateSettings(next: AppSettings): TimerSnapshot {
    this.settings = { ...next };
    try {
      localStorage.setItem(LS_SETTINGS, JSON.stringify(this.settings));
    } catch {
      // Ignore
    }
    if (this.status === 'idle') {
      this.totalSecs = this.durationFor(this.mode);
      this.remainingSecs = this.totalSecs;
    }
    this.emitTick();
    return this.snapshot();
  }

  onTick(cb: (snap: TimerSnapshot) => void): () => void {
    this.tickListeners.add(cb);
    return () => this.tickListeners.delete(cb);
  }

  onFinished(cb: (payload: TimerFinishedPayload) => void): () => void {
    this.finishListeners.add(cb);
    return () => this.finishListeners.delete(cb);
  }

  async testSyncConnection(url: string, token: string): Promise<string> {
    const base = url.trim().replace(/\/+$/, '');
    if (!base) throw new Error('请先填写 Cloudflare Worker 地址');
    if (!token.trim()) throw new Error('请先填写访问密钥 (SYNC_TOKEN)');
    const resp = await fetch(`${base}/health`, {
      headers: { Authorization: `Bearer ${token.trim()}` },
    });
    if (resp.status === 401) throw new Error('鉴权失败：SYNC_TOKEN 不正确');
    if (!resp.ok) throw new Error(`服务端返回错误状态码: ${resp.status}`);
    const data = (await resp.json()) as { ok?: boolean; totalTodos?: number };
    return `连接成功！云端 D1 当前共有 ${data.totalTodos ?? 0} 条任务记录`;
  }

  async syncNow(): Promise<SyncResult> {
    const base = this.settings.syncUrl.trim().replace(/\/+$/, '');
    const token = this.settings.syncToken.trim();
    if (!base) throw new Error('请先填写 Cloudflare Worker 地址');
    if (!token) throw new Error('请先填写访问密钥 (SYNC_TOKEN)');

    const since = Number(localStorage.getItem('focustray_last_sync_at') || '0');
    const dirty = this.todos.filter((t) => t.dirty);

    const resp = await fetch(`${base}/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ since, changes: dirty }),
    });
    if (resp.status === 401) throw new Error('同步失败：SYNC_TOKEN 不正确');
    if (!resp.ok) throw new Error(`同步失败 (${resp.status})`);

    const data = (await resp.json()) as {
      serverTime: number;
      pushedCount: number;
      pulled: TodoItem[];
    };

    dirty.forEach((d) => {
      const local = this.todos.find((t) => t.id === d.id);
      if (local && local.updatedAt <= d.updatedAt) local.dirty = false;
    });

    for (const remote of data.pulled || []) {
      const idx = this.todos.findIndex((t) => t.id === remote.id);
      if (idx === -1) {
        this.todos.push({ ...remote, dirty: false });
      } else if (remote.updatedAt >= this.todos[idx].updatedAt) {
        this.todos[idx] = { ...remote, dirty: false };
      }
    }

    this.persistTodos();
    localStorage.setItem('focustray_last_sync_at', String(data.serverTime));

    return {
      pushed: data.pushedCount,
      pulled: (data.pulled || []).length,
      syncedAt: data.serverTime,
      message: `已同步：上传 ${data.pushedCount} 条，拉取 ${(data.pulled || []).length} 条`,
    };
  }
}

let fallback: BrowserFallbackEngine | null = null;
function getFallback(): BrowserFallbackEngine {
  if (!fallback) fallback = new BrowserFallbackEngine();
  return fallback;
}

// ---------------------------------------------------------------------------
// Public API used by React components
// ---------------------------------------------------------------------------
export const api = {
  getTimerState: (): Promise<TimerSnapshot> =>
    isTauriRuntime() ? invoke('get_timer_state') : Promise.resolve(getFallback().snapshot()),

  timerStart: (): Promise<TimerSnapshot> =>
    isTauriRuntime() ? invoke('timer_start') : Promise.resolve(getFallback().start()),

  timerPause: (): Promise<TimerSnapshot> =>
    isTauriRuntime() ? invoke('timer_pause') : Promise.resolve(getFallback().pause()),

  timerReset: (): Promise<TimerSnapshot> =>
    isTauriRuntime() ? invoke('timer_reset') : Promise.resolve(getFallback().reset()),

  timerSkip: (): Promise<TimerSnapshot> =>
    isTauriRuntime() ? invoke('timer_skip') : Promise.resolve(getFallback().skip()),

  timerSetMode: (mode: TimerMode): Promise<TimerSnapshot> =>
    isTauriRuntime() ? invoke('timer_set_mode', { mode }) : Promise.resolve(getFallback().setMode(mode)),

  setActiveTodo: (todoId: string | null): Promise<TimerSnapshot> =>
    isTauriRuntime()
      ? invoke('set_active_todo', { todoId })
      : Promise.resolve(getFallback().setActiveTodo(todoId)),

  setPinWindow: (pinned: boolean): Promise<boolean> =>
    isTauriRuntime()
      ? invoke('set_pin_window', { pinned })
      : Promise.resolve(getFallback().setPinned(pinned)),

  hideWindow: (): Promise<void> =>
    isTauriRuntime() ? invoke('hide_window') : Promise.resolve(),

  listTodos: (): Promise<TodoItem[]> =>
    isTauriRuntime() ? invoke('list_todos') : Promise.resolve(getFallback().listTodos()),

  addTodo: (title: string): Promise<TodoItem> =>
    isTauriRuntime() ? invoke('add_todo', { title }) : Promise.resolve(getFallback().addTodo(title)),

  toggleTodo: (id: string): Promise<TodoItem> =>
    isTauriRuntime() ? invoke('toggle_todo', { id }) : Promise.resolve(getFallback().toggleTodo(id)),

  deleteTodo: (id: string): Promise<void> =>
    isTauriRuntime()
      ? invoke('delete_todo', { id })
      : Promise.resolve(getFallback().deleteTodo(id)),

  getSettings: (): Promise<AppSettings> =>
    isTauriRuntime() ? invoke('get_settings') : Promise.resolve(getFallback().getSettings()),

  updateSettings: (settings: AppSettings): Promise<TimerSnapshot> =>
    isTauriRuntime()
      ? invoke('update_settings', { settings })
      : Promise.resolve(getFallback().updateSettings(settings)),

  syncNow: (): Promise<SyncResult> =>
    isTauriRuntime() ? invoke('sync_now') : getFallback().syncNow(),

  testSyncConnection: (url: string, token: string): Promise<string> =>
    isTauriRuntime()
      ? invoke('test_sync_connection', { url, token })
      : getFallback().testSyncConnection(url, token),

  onTimerTick: async (cb: (snap: TimerSnapshot) => void): Promise<UnlistenFn> => {
    if (isTauriRuntime()) {
      return listen<TimerSnapshot>('timer:tick', (event) => cb(event.payload));
    }
    return getFallback().onTick(cb);
  },

  onTimerFinished: async (cb: (payload: TimerFinishedPayload) => void): Promise<UnlistenFn> => {
    if (isTauriRuntime()) {
      return listen<TimerFinishedPayload>('timer:finished', (event) => cb(event.payload));
    }
    return getFallback().onFinished(cb);
  },

  onTodosSynced: async (cb: (result: SyncResult) => void): Promise<UnlistenFn> => {
    if (isTauriRuntime()) {
      return listen<SyncResult>('todos:synced', (event) => cb(event.payload));
    }
    return () => {};
  },
};
