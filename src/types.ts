export type TimerMode = 'focus' | 'short_break' | 'long_break';
export type TimerStatus = 'idle' | 'running' | 'paused';
export type ThemePreference = 'system' | 'light' | 'dark';

export interface AppSettings {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  longBreakInterval: number;
  autoStartBreak: boolean;
  autoStartFocus: boolean;
  soundEnabled: boolean;
  notificationsEnabled: boolean;
  popupOnFinish: boolean;
  theme: ThemePreference;
  syncEnabled: boolean;
  syncUrl: string;
  syncToken: string;
}

export interface SyncResult {
  pushed: number;
  pulled: number;
  syncedAt: number;
  message: string;
}

export interface TimerSnapshot {
  mode: TimerMode;
  status: TimerStatus;
  remainingSecs: number;
  totalSecs: number;
  completedRounds: number;
  activeTodoId: string | null;
  activeTodoTitle: string | null;
  todayPomodoros: number;
  pinned: boolean;
}

export interface TimerFinishedPayload {
  finishedMode: TimerMode;
  nextMode: TimerMode;
  activeTodoId: string | null;
  activeTodoTitle: string | null;
  todayPomodoros: number;
}

export interface TodoItem {
  id: string;
  provider: string;
  title: string;
  completed: boolean;
  pomodorosDone: number;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  dirty: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  longBreakInterval: 4,
  autoStartBreak: false,
  autoStartFocus: false,
  soundEnabled: true,
  notificationsEnabled: true,
  popupOnFinish: true,
  theme: 'system',
  syncEnabled: false,
  syncUrl: '',
  syncToken: '',
};
