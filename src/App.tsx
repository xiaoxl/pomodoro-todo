import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Minus, Moon, Pin, PinOff, RefreshCw, Settings, Sun } from 'lucide-react';
import { TimerPanel } from './components/TimerPanel';
import { TodoPanel } from './components/TodoPanel';
import { SettingsView } from './components/SettingsView';
import { api, isTauriRuntime } from './lib/bridge';
import { playChime } from './lib/sound';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type TimerFinishedPayload,
  type TimerMode,
  type TimerSnapshot,
  type TodoItem,
} from './types';

const INITIAL_SNAPSHOT: TimerSnapshot = {
  mode: 'focus',
  status: 'idle',
  remainingSecs: 25 * 60,
  totalSecs: 25 * 60,
  completedRounds: 0,
  activeTodoId: null,
  activeTodoTitle: null,
  todayPomodoros: 0,
  pinned: false,
};

export default function App() {
  const [snapshot, setSnapshot] = useState<TimerSnapshot>(INITIAL_SNAPSHOT);
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [view, setView] = useState<'main' | 'settings'>('main');
  const [finishedBanner, setFinishedBanner] = useState<TimerFinishedPayload | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  const resolvedTheme: 'light' | 'dark' =
    settings.theme === 'system' ? (systemDark ? 'dark' : 'light') : settings.theme;

  const refreshTodos = useCallback(async () => {
    const list = await api.listTodos();
    setTodos(list);
  }, []);

  const triggerSilentSync = useCallback(
    async (cfg: AppSettings) => {
      if (!cfg.syncEnabled || !cfg.syncUrl.trim() || !cfg.syncToken.trim()) return;
      setSyncing(true);
      try {
        await api.syncNow();
        await refreshTodos();
      } catch {
        // Silent background sync: keep local-first UX uninterrupted offline
      } finally {
        setSyncing(false);
      }
    },
    [refreshTodos],
  );

  useEffect(() => {
    let active = true;
    (async () => {
      const [snap, list, cfg] = await Promise.all([
        api.getTimerState(),
        api.listTodos(),
        api.getSettings(),
      ]);
      if (!active) return;
      setSnapshot(snap);
      setTodos(list);
      setSettings(cfg);
      if (cfg.syncEnabled && cfg.syncUrl.trim() && cfg.syncToken.trim()) {
        triggerSilentSync(cfg);
      }
    })();

    return () => {
      active = false;
    };
  }, [triggerSilentSync]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  useEffect(() => {
    let unlistenTick: (() => void) | undefined;
    let unlistenFinished: (() => void) | undefined;
    let unlistenSynced: (() => void) | undefined;

    (async () => {
      unlistenTick = await api.onTimerTick((nextSnap) => {
        setSnapshot(nextSnap);
      });
      unlistenFinished = await api.onTimerFinished((payload) => {
        setFinishedBanner(payload);
        if (settings.soundEnabled) {
          playChime('finish');
        }
        refreshTodos();
        triggerSilentSync(settings);
      });
      unlistenSynced = await api.onTodosSynced(() => {
        refreshTodos();
      });
    })();

    return () => {
      unlistenTick?.();
      unlistenFinished?.();
      unlistenSynced?.();
    };
  }, [settings, refreshTodos, triggerSilentSync]);

  const handleStart = async () => {
    setFinishedBanner(null);
    if (snapshot.status === 'idle' && settings.soundEnabled) {
      playChime('start');
    }
    setSnapshot(await api.timerStart());
  };

  const handlePause = async () => {
    setSnapshot(await api.timerPause());
  };

  const handleReset = async () => {
    setFinishedBanner(null);
    setSnapshot(await api.timerReset());
  };

  const handleSkip = async () => {
    setFinishedBanner(null);
    setSnapshot(await api.timerSkip());
  };

  const handleSelectMode = async (mode: TimerMode) => {
    setFinishedBanner(null);
    setSnapshot(await api.timerSetMode(mode));
  };

  const handleAddTodo = async (title: string) => {
    await api.addTodo(title);
    await refreshTodos();
    triggerSilentSync(settings);
  };

  const handleToggleTodo = async (id: string) => {
    await api.toggleTodo(id);
    await refreshTodos();
    triggerSilentSync(settings);
  };

  const handleDeleteTodo = async (id: string) => {
    await api.deleteTodo(id);
    await refreshTodos();
    setSnapshot(await api.getTimerState());
    triggerSilentSync(settings);
  };

  const handleSelectActiveTodo = async (id: string | null) => {
    setSnapshot(await api.setActiveTodo(id));
  };

  const handleCompleteFinishedTodo = async (todoId: string) => {
    const target = todos.find((t) => t.id === todoId);
    if (target && !target.completed) {
      await api.toggleTodo(todoId);
    }
    await api.setActiveTodo(null);
    await refreshTodos();
    setSnapshot(await api.getTimerState());
    setFinishedBanner(null);
    triggerSilentSync(settings);
  };

  const handleUpdateSettings = async (next: AppSettings) => {
    setSettings(next);
    const snap = await api.updateSettings(next);
    setSnapshot(snap);
  };

  const handleTogglePin = async () => {
    const nextPinned = await api.setPinWindow(!snapshot.pinned);
    setSnapshot((prev) => ({ ...prev, pinned: nextPinned }));
  };

  const handleQuickThemeToggle = () => {
    const nextTheme = resolvedTheme === 'dark' ? 'light' : 'dark';
    handleUpdateSettings({ ...settings, theme: nextTheme });
  };

  const tauriMode = isTauriRuntime();

  const shell = (
    <div
      className="flyout-shell"
      data-theme={resolvedTheme}
      data-mode={snapshot.mode}
    >
      <header className="app-header" data-tauri-drag-region>
        <div className="brand-group" data-tauri-drag-region>
          {view === 'settings' ? (
            <button
              id="back-to-main-btn"
              type="button"
              className="icon-btn"
              aria-label="返回主界面"
              onClick={() => setView('main')}
            >
              <ArrowLeft size={15} />
            </button>
          ) : (
            <span className="brand-dot" aria-hidden="true" />
          )}
          <h1 className="brand-title" data-tauri-drag-region>
            {view === 'settings' ? '偏好设置' : 'FocusTray'}
          </h1>
        </div>

        <div className="header-actions">
          {settings.syncEnabled && (
            <button
              id="quick-sync-btn"
              type="button"
              className="icon-btn"
              title="立即同步 Cloudflare D1"
              aria-label="立即同步"
              disabled={syncing}
              onClick={() => triggerSilentSync(settings)}
            >
              <RefreshCw size={13} className={syncing ? 'spin' : ''} />
            </button>
          )}

          <button
            id="pin-window-btn"
            type="button"
            className={`icon-btn ${snapshot.pinned ? 'active' : ''}`}
            title={snapshot.pinned ? '取消固定（失焦自动隐藏）' : '固定窗口（失焦不隐藏）'}
            aria-label="固定窗口"
            onClick={handleTogglePin}
          >
            {snapshot.pinned ? <Pin size={14} /> : <PinOff size={14} />}
          </button>

          <button
            id="theme-toggle-btn"
            type="button"
            className="icon-btn"
            title="切换浅色 / 深色"
            aria-label="切换浅色或深色主题"
            onClick={handleQuickThemeToggle}
          >
            {resolvedTheme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
          </button>

          <button
            id="settings-toggle-btn"
            type="button"
            className={`icon-btn ${view === 'settings' ? 'active' : ''}`}
            title="偏好设置"
            aria-label="偏好设置"
            onClick={() => setView(view === 'settings' ? 'main' : 'settings')}
          >
            <Settings size={14} />
          </button>

          {tauriMode && (
            <button
              id="hide-to-tray-btn"
              type="button"
              className="icon-btn"
              title="隐藏到系统托盘"
              aria-label="隐藏到系统托盘"
              onClick={() => api.hideWindow()}
            >
              <Minus size={15} />
            </button>
          )}
        </div>
      </header>

      <main className="main-content">
        {view === 'settings' ? (
          <SettingsView
            settings={settings}
            onChange={handleUpdateSettings}
            onSyncComplete={() => refreshTodos()}
          />
        ) : (
          <>
            <TimerPanel
              snapshot={snapshot}
              longBreakInterval={settings.longBreakInterval}
              finishedBanner={finishedBanner}
              onStart={handleStart}
              onPause={handlePause}
              onReset={handleReset}
              onSkip={handleSkip}
              onSelectMode={handleSelectMode}
              onClearActiveTodo={() => handleSelectActiveTodo(null)}
              onCompleteFinishedTodo={handleCompleteFinishedTodo}
              onDismissFinishBanner={() => setFinishedBanner(null)}
            />
            <TodoPanel
              todos={todos}
              activeTodoId={snapshot.activeTodoId}
              todayPomodoros={snapshot.todayPomodoros}
              onAdd={handleAddTodo}
              onToggle={handleToggleTodo}
              onDelete={handleDeleteTodo}
              onSelectActive={handleSelectActiveTodo}
            />
          </>
        )}
      </main>
    </div>
  );

  if (tauriMode) {
    return <div className="is-tauri" style={{ height: '100%', width: '100%' }}>{shell}</div>;
  }

  return (
    <div className="browser-stage" data-theme={resolvedTheme}>
      {shell}
    </div>
  );
}
