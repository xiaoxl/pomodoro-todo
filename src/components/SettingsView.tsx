import { Volume2 } from 'lucide-react';
import type { AppSettings, ThemePreference } from '../types';
import { playChime } from '../lib/sound';

interface SettingsViewProps {
  settings: AppSettings;
  onChange: (next: AppSettings) => void;
}

export function SettingsView({ settings, onChange }: SettingsViewProps) {
  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  const step = (
    key: 'focusMinutes' | 'shortBreakMinutes' | 'longBreakMinutes' | 'longBreakInterval',
    delta: number,
    min: number,
    max: number,
  ) => {
    const nextVal = Math.max(min, Math.min(max, settings[key] + delta));
    update(key, nextVal);
  };

  return (
    <div className="settings-view" aria-label="偏好设置">
      <div className="settings-group">
        <div className="settings-group-title">计时时长（分钟）</div>
        <div className="settings-card">
          <div className="setting-row">
            <span>专注时长</span>
            <div className="number-stepper">
              <button
                type="button"
                className="stepper-btn"
                onClick={() => step('focusMinutes', -5, 1, 90)}
              >
                −
              </button>
              <span className="stepper-value">{settings.focusMinutes}</span>
              <button
                type="button"
                className="stepper-btn"
                onClick={() => step('focusMinutes', 5, 1, 90)}
              >
                +
              </button>
            </div>
          </div>

          <div className="setting-row">
            <span>短休时长</span>
            <div className="number-stepper">
              <button
                type="button"
                className="stepper-btn"
                onClick={() => step('shortBreakMinutes', -1, 1, 30)}
              >
                −
              </button>
              <span className="stepper-value">{settings.shortBreakMinutes}</span>
              <button
                type="button"
                className="stepper-btn"
                onClick={() => step('shortBreakMinutes', 1, 1, 30)}
              >
                +
              </button>
            </div>
          </div>

          <div className="setting-row">
            <span>长休时长</span>
            <div className="number-stepper">
              <button
                type="button"
                className="stepper-btn"
                onClick={() => step('longBreakMinutes', -5, 5, 60)}
              >
                −
              </button>
              <span className="stepper-value">{settings.longBreakMinutes}</span>
              <button
                type="button"
                className="stepper-btn"
                onClick={() => step('longBreakMinutes', 5, 5, 60)}
              >
                +
              </button>
            </div>
          </div>

          <div className="setting-row">
            <span>长休间隔（轮次）</span>
            <div className="number-stepper">
              <button
                type="button"
                className="stepper-btn"
                onClick={() => step('longBreakInterval', -1, 2, 8)}
              >
                −
              </button>
              <span className="stepper-value">{settings.longBreakInterval}</span>
              <button
                type="button"
                className="stepper-btn"
                onClick={() => step('longBreakInterval', 1, 2, 8)}
              >
                +
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="settings-group">
        <div className="settings-group-title">提醒与自动化</div>
        <div className="settings-card">
          <div className="setting-row">
            <div>
              <div>结束时自动弹出小窗</div>
              <div className="setting-hint">托盘常驻时提醒你休息或继续</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.popupOnFinish}
              className={`switch-btn ${settings.popupOnFinish ? 'checked' : ''}`}
              onClick={() => update('popupOnFinish', !settings.popupOnFinish)}
            />
          </div>

          <div className="setting-row">
            <div>
              <div>Windows 系统通知</div>
              <div className="setting-hint">开始与结束发送系统横幅提醒</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.notificationsEnabled}
              className={`switch-btn ${settings.notificationsEnabled ? 'checked' : ''}`}
              onClick={() => update('notificationsEnabled', !settings.notificationsEnabled)}
            />
          </div>

          <div className="setting-row">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>提示铃声</span>
              <button
                type="button"
                className="icon-btn"
                title="试听提示音"
                onClick={() => playChime('finish')}
              >
                <Volume2 size={14} />
              </button>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.soundEnabled}
              className={`switch-btn ${settings.soundEnabled ? 'checked' : ''}`}
              onClick={() => update('soundEnabled', !settings.soundEnabled)}
            />
          </div>

          <div className="setting-row">
            <span>专注结束后自动开始休息</span>
            <button
              type="button"
              role="switch"
              aria-checked={settings.autoStartBreak}
              className={`switch-btn ${settings.autoStartBreak ? 'checked' : ''}`}
              onClick={() => update('autoStartBreak', !settings.autoStartBreak)}
            />
          </div>

          <div className="setting-row">
            <span>休息结束后自动开始专注</span>
            <button
              type="button"
              role="switch"
              aria-checked={settings.autoStartFocus}
              className={`switch-btn ${settings.autoStartFocus ? 'checked' : ''}`}
              onClick={() => update('autoStartFocus', !settings.autoStartFocus)}
            />
          </div>
        </div>
      </div>

      <div className="settings-group">
        <div className="settings-group-title">外观</div>
        <div className="settings-card">
          <div className="setting-row">
            <span>主题</span>
            <div className="theme-pills">
              {(
                [
                  ['system', '跟随系统'],
                  ['light', '浅色'],
                  ['dark', '深色'],
                ] as [ThemePreference, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`theme-pill ${settings.theme === key ? 'active' : ''}`}
                  onClick={() => update('theme', key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="settings-group">
        <div className="settings-group-title">数据与未来同步</div>
        <div className="settings-card">
          <div className="sync-note">
            当前使用本地 <strong>SQLite</strong> 存储（0 延迟、断网可用），数据表已预留{' '}
            <code>UUID / updated_at / deleted_at / dirty</code>{' '}
            字段，后续可直接接入 Cloudflare D1 或 Google Tasks。
          </div>
        </div>
      </div>
    </div>
  );
}
