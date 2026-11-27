import { Pause, Play, RotateCcw, SkipForward, X } from 'lucide-react';
import type { TimerFinishedPayload, TimerMode, TimerSnapshot } from '../types';

interface TimerPanelProps {
  snapshot: TimerSnapshot;
  longBreakInterval: number;
  finishedBanner: TimerFinishedPayload | null;
  onStart: () => void;
  onPause: () => void;
  onReset: () => void;
  onSkip: () => void;
  onSelectMode: (mode: TimerMode) => void;
  onClearActiveTodo: () => void;
  onCompleteFinishedTodo: (todoId: string) => void;
  onDismissFinishBanner: () => void;
}

const MODES: { key: TimerMode; label: string }[] = [
  { key: 'focus', label: '专注' },
  { key: 'short_break', label: '短休' },
  { key: 'long_break', label: '长休' },
];

function formatClock(totalSecs: number): string {
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function TimerPanel({
  snapshot,
  longBreakInterval,
  finishedBanner,
  onStart,
  onPause,
  onReset,
  onSkip,
  onSelectMode,
  onClearActiveTodo,
  onCompleteFinishedTodo,
  onDismissFinishBanner,
}: TimerPanelProps) {
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const progress =
    snapshot.totalSecs > 0
      ? Math.max(0, Math.min(1, 1 - snapshot.remainingSecs / snapshot.totalSecs))
      : 0;
  const dashOffset = circumference * (1 - progress);

  const cycleCount = Math.max(1, longBreakInterval);
  const filledDots = snapshot.completedRounds % cycleCount;
  const isRunning = snapshot.status === 'running';

  return (
    <section className="timer-section" aria-label="番茄钟计时器">
      <div className="mode-tabs" role="tablist" aria-label="计时模式">
        {MODES.map((m) => (
          <button
            key={m.key}
            id={`mode-tab-${m.key}`}
            type="button"
            role="tab"
            aria-selected={snapshot.mode === m.key}
            className={`mode-tab ${snapshot.mode === m.key ? 'active' : ''}`}
            onClick={() => onSelectMode(m.key)}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="ring-wrapper">
        <svg className="ring-svg" viewBox="0 0 148 148" aria-hidden="true">
          <circle className="ring-track" cx="74" cy="74" r={radius} />
          <circle
            className="ring-progress"
            cx="74"
            cy="74"
            r={radius}
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <div className="ring-center">
          <div className="timer-digits" id="timer-display">
            {formatClock(snapshot.remainingSecs)}
          </div>
          <div className="round-dots" title={`本轮进度 ${filledDots}/${cycleCount}`}>
            {Array.from({ length: cycleCount }).map((_, idx) => (
              <span
                key={idx}
                className={`round-dot ${idx < filledDots ? 'filled' : ''}`}
              />
            ))}
          </div>
          <span className="timer-sublabel">
            {isRunning ? '进行中' : snapshot.status === 'paused' ? '已暂停' : '准备就绪'}
          </span>
        </div>
      </div>

      {snapshot.activeTodoTitle && (
        <div className="active-task-bar">
          <div className="active-task-text">
            <span className="active-task-label">专注</span>
            <span className="active-task-title" title={snapshot.activeTodoTitle}>
              {snapshot.activeTodoTitle}
            </span>
          </div>
          <button
            id="clear-active-todo-btn"
            type="button"
            className="active-task-clear"
            aria-label="取消关联当前任务"
            onClick={onClearActiveTodo}
          >
            <X size={13} />
          </button>
        </div>
      )}

      {finishedBanner && (
        <div className="finish-banner" role="status">
          <div className="finish-banner-title">
            {finishedBanner.finishedMode === 'focus'
              ? finishedBanner.activeTodoTitle
                ? `完成一个番茄！「${finishedBanner.activeTodoTitle}」已搞定吗？`
                : '专注结束，休息一下吧！'
              : '休息结束，准备好开始下一轮专注了吗？'}
          </div>
          <div className="finish-banner-actions">
            {finishedBanner.finishedMode === 'focus' && finishedBanner.activeTodoId && (
              <button
                id="finish-complete-todo-btn"
                type="button"
                className="btn-mini accent"
                onClick={() => onCompleteFinishedTodo(finishedBanner.activeTodoId!)}
              >
                标记任务完成
              </button>
            )}
            <button
              id="finish-start-next-btn"
              type="button"
              className={`btn-mini ${
                !(finishedBanner.finishedMode === 'focus' && finishedBanner.activeTodoId)
                  ? 'accent'
                  : ''
              }`}
              onClick={() => {
                onDismissFinishBanner();
                onStart();
              }}
            >
              {finishedBanner.nextMode === 'focus' ? '开始下一轮' : '开始休息'}
            </button>
            <button
              id="finish-dismiss-btn"
              type="button"
              className="btn-mini"
              onClick={onDismissFinishBanner}
            >
              知道了
            </button>
          </div>
        </div>
      )}

      <div className="timer-controls">
        <button
          id="timer-reset-btn"
          type="button"
          className="btn-secondary-circle"
          title="重置当前计时"
          aria-label="重置当前计时"
          onClick={onReset}
        >
          <RotateCcw size={15} />
        </button>

        <button
          id="timer-toggle-btn"
          type="button"
          className="btn-primary"
          onClick={isRunning ? onPause : onStart}
        >
          {isRunning ? <Pause size={15} /> : <Play size={15} />}
          <span>{isRunning ? '暂停' : snapshot.status === 'paused' ? '继续' : '开始专注'}</span>
        </button>

        <button
          id="timer-skip-btn"
          type="button"
          className="btn-secondary-circle"
          title="跳到下一阶段"
          aria-label="跳到下一阶段"
          onClick={onSkip}
        >
          <SkipForward size={15} />
        </button>
      </div>
    </section>
  );
}
