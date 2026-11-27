import { useState, type FormEvent } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import type { TodoItem } from '../types';

interface TodoPanelProps {
  todos: TodoItem[];
  activeTodoId: string | null;
  todayPomodoros: number;
  onAdd: (title: string) => void;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  onSelectActive: (id: string | null) => void;
}

export function TodoPanel({
  todos,
  activeTodoId,
  todayPomodoros,
  onAdd,
  onToggle,
  onDelete,
  onSelectActive,
}: TodoPanelProps) {
  const [draft, setDraft] = useState('');
  const [filter, setFilter] = useState<'active' | 'done'>('active');

  const activeTodos = todos.filter((t) => !t.completed);
  const doneTodos = todos.filter((t) => t.completed);
  const visibleTodos = filter === 'active' ? activeTodos : doneTodos;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setDraft('');
    setFilter('active');
  };

  return (
    <section className="todo-section" aria-label="待办清单">
      <div className="todo-toolbar">
        <div className="filter-tabs" role="tablist" aria-label="任务筛选">
          <button
            id="todo-filter-active"
            type="button"
            role="tab"
            aria-selected={filter === 'active'}
            className={`filter-tab ${filter === 'active' ? 'active' : ''}`}
            onClick={() => setFilter('active')}
          >
            待办 ({activeTodos.length})
          </button>
          <button
            id="todo-filter-done"
            type="button"
            role="tab"
            aria-selected={filter === 'done'}
            className={`filter-tab ${filter === 'done' ? 'active' : ''}`}
            onClick={() => setFilter('done')}
          >
            已完成 ({doneTodos.length})
          </button>
        </div>

        <span className="today-stat" title="今日完成的专注番茄数">
          🍅 今日 {todayPomodoros}
        </span>
      </div>

      <form className="todo-input-row" onSubmit={handleSubmit}>
        <input
          id="todo-quick-input"
          type="text"
          className="todo-input"
          placeholder="添加待办，点击任务可绑定番茄钟…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={120}
        />
        <button
          id="todo-add-btn"
          type="submit"
          className="todo-add-btn"
          disabled={!draft.trim()}
          aria-label="添加待办"
        >
          <Plus size={16} />
        </button>
      </form>

      <div className="todo-list" role="list">
        {visibleTodos.length === 0 ? (
          <div className="todo-empty">
            <span>{filter === 'active' ? '还没有待办事项，先记一条吧' : '暂无已完成任务'}</span>
          </div>
        ) : (
          visibleTodos.map((item) => {
            const isBound = activeTodoId === item.id;
            return (
              <div
                key={item.id}
                role="listitem"
                className={`todo-item ${isBound ? 'is-active' : ''} ${
                  item.completed ? 'is-completed' : ''
                }`}
              >
                <button
                  type="button"
                  className={`todo-checkbox ${item.completed ? 'checked' : ''}`}
                  aria-label={item.completed ? `取消完成 ${item.title}` : `完成 ${item.title}`}
                  onClick={() => onToggle(item.id)}
                >
                  {item.completed && <Check size={12} strokeWidth={3} />}
                </button>

                <button
                  type="button"
                  className="todo-body"
                  title={item.completed ? item.title : '点击绑定到当前番茄钟'}
                  onClick={() => {
                    if (item.completed) return;
                    onSelectActive(isBound ? null : item.id);
                  }}
                >
                  <span className="todo-title">{item.title}</span>
                  {(item.pomodorosDone > 0 || isBound) && (
                    <span className="todo-meta">
                      {isBound && <span className="todo-active-tag">当前专注</span>}
                      {item.pomodorosDone > 0 && <span>🍅 ×{item.pomodorosDone}</span>}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  className="todo-delete"
                  aria-label={`删除 ${item.title}`}
                  onClick={() => onDelete(item.id)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
