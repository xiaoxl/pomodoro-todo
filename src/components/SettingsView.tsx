import { useState } from 'react';
import { Volume2 } from 'lucide-react';
import type { AppSettings, SyncResult, ThemePreference } from '../types';
import { playChime } from '../lib/sound';
import { api } from '../lib/bridge';

interface SettingsViewProps {
  settings: AppSettings;
  onChange: (next: AppSettings) => void;
  onSyncComplete: (result: SyncResult) => void;
}

export function SettingsView({ settings, onChange, onSyncComplete }: SettingsViewProps) {
  const [busy, setBusy] = useState<'test' | 'sync' | null>(null);
  const [syncNotice, setSyncNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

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

  const handleTest = async () => {
    setBusy('test');
    setSyncNotice(null);
    try {
      const msg = await api.testSyncConnection(settings.syncUrl, settings.syncToken);
      setSyncNotice({ kind: 'ok', text: msg });
    } catch (err) {
      setSyncNotice({ kind: 'err', text: String(err) });
    } finally {
      setBusy(null);
    }
  };

  const handleSyncNow = async () => {
    setBusy('sync');
    setSyncNotice(null);
    try {
      const result = await api.syncNow();
      setSyncNotice({ kind: 'ok', text: result.message });
      onSyncComplete(result);
    } catch (err) {
      setSyncNotice({ kind: 'err', text: String(err) });
    } finally {
      setBusy(null);
    }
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
        <div className="settings-group-title">Cloudflare D1 云同步</div>
        <div className="settings-card">
          <div className="setting-row">
            <div>
              <div>启用多端自动同步</div>
              <div className="setting-hint">Win11 / Android / iPhone 共享同一 D1 库</div>
            </div>
            <button
              id="sync-enabled-switch"
              type="button"
              role="switch"
              aria-checked={settings.syncEnabled}
              className={`switch-btn ${settings.syncEnabled ? 'checked' : ''}`}
              onClick={() => update('syncEnabled', !settings.syncEnabled)}
            />
          </div>

          <div className="sync-fields">
            <label className="sync-field-label">
              <span>Worker 地址</span>
              <input
                id="sync-url-input"
                type="url"
                className="sync-input"
                placeholder="https://focustray-sync.your-name.workers.dev"
                value={settings.syncUrl}
                onChange={(e) => update('syncUrl', e.target.value)}
              />
            </label>

            <label className="sync-field-label">
              <span>访问密钥 (SYNC_TOKEN)</span>
              <input
                id="sync-token-input"
                type="password"
                className="sync-input"
                placeholder="你在 Wrangler 设置的 SYNC_TOKEN"
                value={settings.syncToken}
                onChange={(e) => update('syncToken', e.target.value)}
              />
            </label>
          </div>

          <div className="sync-actions">
            <button
              id="sync-test-btn"
              type="button"
              className="btn-mini"
              disabled={busy !== null}
              onClick={handleTest}
            >
              {busy === 'test' ? '测试中…' : '测试连接'}
            </button>
            <button
              id="sync-now-btn"
              type="button"
              className="btn-mini accent"
              disabled={busy !== null}
              onClick={handleSyncNow}
            >
              {busy === 'sync' ? '同步中…' : '立即同步'}
            </button>
          </div>

          {syncNotice && (
            <div className={`sync-status ${syncNotice.kind}`} role="status">
              {syncNotice.text}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
