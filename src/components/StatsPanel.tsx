import { useEffect, useState } from 'react';
import { useStore } from '../store/useStore';
import type { Task } from '../types';

const TAILWIND_TO_HEX: Record<string, string> = {
  'bg-purple-500': '#a855f7',
  'bg-blue-500': '#3b82f6',
  'bg-green-500': '#22c55e',
  'bg-yellow-500': '#eab308',
  'bg-red-500': '#ef4444',
  'bg-pink-500': '#ec4899',
  'bg-indigo-500': '#6366f1',
  'bg-orange-500': '#f97316',
};

function toHex(color: string): string {
  return TAILWIND_TO_HEX[color] ?? '#a855f7';
}

function DeleteButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex-shrink-0 w-5 h-5 flex items-center justify-center rounded text-slate-300 hover:text-red-500 hover:bg-red-50 transition-colors cursor-pointer"
      title="Delete task"
      aria-label="Delete task"
    >
      <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2.5 4h11M6.5 4V2.5h3V4M4 4l.7 9.5h6.6L12 4M6.75 6.5v4.5M9.25 6.5v4.5" />
      </svg>
    </button>
  );
}

const UNDO_MS = 6000;

export function StatsPanel() {
  const { categories, goals, tasks, toggleSignal, deleteTask, addTask } = useStore();
  const [lastDeleted, setLastDeleted] = useState<Task | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');

  const closeSearch = () => {
    setSearchOpen(false);
    setQuery('');
  };

  useEffect(() => {
    if (!lastDeleted) return;
    const timer = setTimeout(() => setLastDeleted(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [lastDeleted]);

  const handleDelete = (task: Task) => {
    deleteTask(task.id);
    setLastDeleted(task);
  };

  const handleUndo = () => {
    if (lastDeleted) addTask(lastDeleted);
    setLastDeleted(null);
  };

  // Signal / Noise split. Noise: open tasks first, finished ones at the bottom;
  // within each group by date, undated last.
  const signalTasks = tasks.filter((t) => t.signal);
  const noiseTasks = tasks
    .filter((t) => !t.signal)
    .sort((a, b) =>
      !!a.completed !== !!b.completed
        ? (a.completed ? 1 : -1)
        : a.date === b.date ? 0 : a.date === '' ? 1 : b.date === '' ? -1 : a.date.localeCompare(b.date),
    );
  const activeSignalCount = tasks.filter((t) => t.signal && !t.completed).length;

  // Search matches the task title, notes, category and project names
  const q = query.trim().toLowerCase();
  const shownNoiseTasks = q
    ? noiseTasks.filter((t) => {
        const cat = categories.find((c) => c.id === t.categoryId);
        const goal = goals.find((g) => g.id === t.goalId);
        return [t.title, t.notes, cat?.name, goal?.name].some((s) => s?.toLowerCase().includes(q));
      })
    : noiseTasks;

  return (
    <div className="w-80 flex-shrink-0 bg-white border-l border-slate-200 flex flex-col overflow-hidden">
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-6">

        {/* Signal Section */}
        <section>
          <div className="mb-1">
            <h3 className="text-sm font-semibold text-slate-800">Signal</h3>
            <p className="text-xs text-slate-400 mt-0.5">Items that must be completed in the next 18 hours</p>
          </div>

          {signalTasks.length === 0 ? (
            <p className="text-xs text-slate-400 mt-2">No signal tasks. Check the ⚡ on a task below.</p>
          ) : (
            <div className="space-y-1.5 mt-2">
              {signalTasks.map((task) => {
                const cat = categories.find((c) => c.id === task.categoryId);
                return (
                  <div key={task.id} className={`flex items-start gap-2 p-2 rounded-lg border ${task.completed ? 'bg-slate-50 border-slate-100 opacity-60' : 'bg-purple-50 border-purple-100'}`}>
                    <button
                      onClick={() => toggleSignal(task.id)}
                      className="mt-0.5 flex-shrink-0 text-purple-500 hover:text-purple-700 cursor-pointer"
                      title="Remove from Signal"
                    >
                      ⚡
                    </button>
                    <div className="flex-1 min-w-0">
                      <div className={`text-xs font-medium text-slate-700 truncate ${task.completed ? 'line-through' : ''}`}>{task.title}</div>
                      <div className="flex items-center gap-1 mt-0.5">
                        {cat && <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: toHex(cat.color) }} />}
                        <span className="text-xs text-slate-400">{task.date || 'No date'}</span>
                      </div>
                    </div>
                    <DeleteButton onClick={() => handleDelete(task)} />
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Noise Section */}
        <section>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-semibold text-slate-800">Noise</h3>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">{activeSignalCount}/3 signal</span>
              <button
                onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
                className={`w-6 h-6 flex items-center justify-center rounded transition-colors cursor-pointer ${
                  searchOpen ? 'text-purple-600 bg-purple-50' : 'text-slate-400 hover:text-purple-600 hover:bg-slate-50'
                }`}
                title={searchOpen ? 'Close search' : 'Search tasks'}
                aria-label={searchOpen ? 'Close search' : 'Search tasks'}
                aria-expanded={searchOpen}
              >
                <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                  <circle cx="7" cy="7" r="4.5" />
                  <path d="M10.5 10.5 14 14" />
                </svg>
              </button>
            </div>
          </div>

          {searchOpen && (
            <div className="mb-2">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && closeSearch()}
                placeholder="Search tasks to promote…"
                aria-label="Search tasks"
                autoFocus
                className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-purple-500"
              />
              {q && (
                <p className="text-xs text-slate-400 mt-1">
                  {shownNoiseTasks.length} {shownNoiseTasks.length === 1 ? 'match' : 'matches'}
                  {activeSignalCount >= 3 && ' · Signal is full (3/3): clear one to promote another'}
                </p>
              )}
            </div>
          )}

          {noiseTasks.length === 0 ? (
            <p className="text-xs text-slate-400">No tasks.</p>
          ) : shownNoiseTasks.length === 0 ? (
            <p className="text-xs text-slate-400">No tasks match "{query.trim()}".</p>
          ) : (
            <div className="space-y-1">
              {shownNoiseTasks.map((task) => {
                const cat = categories.find((c) => c.id === task.categoryId);
                const canSignal = task.completed || activeSignalCount < 3;
                return (
                  <div key={task.id} className="flex items-center gap-2 py-1.5 px-2 rounded-lg hover:bg-slate-50 group">
                    <button
                      onClick={() => canSignal && toggleSignal(task.id)}
                      className={`flex-shrink-0 text-sm transition-colors cursor-pointer ${canSignal ? 'text-slate-300 hover:text-purple-500' : 'text-slate-200 cursor-not-allowed'}`}
                      title={canSignal ? 'Mark as Signal' : 'Signal limit reached (3 active tasks)'}
                    >
                      ⚡
                    </button>
                    <div className="flex-1 min-w-0">
                      <div className={`text-xs text-slate-700 truncate ${task.completed ? 'line-through text-slate-400' : ''}`}>{task.title}</div>
                    </div>
                    {cat && <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: toHex(cat.color) }} />}
                    <DeleteButton onClick={() => handleDelete(task)} />
                  </div>
                );
              })}
            </div>
          )}
        </section>

      </div>

      {lastDeleted && (
        <div className="flex items-center justify-between gap-3 mx-3 mb-3 px-3 py-2 rounded-lg bg-slate-800 text-white text-xs shadow-lg" role="status">
          <span className="truncate">Deleted "{lastDeleted.title}"</span>
          <button onClick={handleUndo} className="flex-shrink-0 font-semibold text-purple-300 hover:text-purple-200 cursor-pointer">
            Undo
          </button>
        </div>
      )}
    </div>
  );
}
