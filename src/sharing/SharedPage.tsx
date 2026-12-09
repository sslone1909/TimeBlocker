import { useMemo, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { useStore } from '../store/useStore'
import { useSharedStore } from './sharedStore'
import { leaveProject } from './sharingApi'
import { TaskModal } from '../components/TaskModal'
import type { Goal, Task } from '../types'

const TAILWIND_TO_HEX: Record<string, string> = {
  'bg-purple-500': '#a855f7', 'bg-blue-500': '#3b82f6', 'bg-green-500': '#22c55e',
  'bg-yellow-500': '#eab308', 'bg-red-500': '#ef4444', 'bg-pink-500': '#ec4899',
  'bg-indigo-500': '#6366f1', 'bg-orange-500': '#f97316',
}
const toHex = (c: string) => TAILWIND_TO_HEX[c] ?? '#a855f7'

function formatRange(start?: string, end?: string): string | null {
  if (start && end) return `${format(parseISO(start), 'MMM d')} – ${format(parseISO(end), 'MMM d, yyyy')}`
  if (start) return `Starts ${format(parseISO(start), 'MMM d, yyyy')}`
  if (end) return `Due ${format(parseISO(end), 'MMM d, yyyy')}`
  return null
}

// Projects other people have shared with you. You can add, edit and complete their tasks.
export function SharedPage() {
  const { goals, tasks, toggleTask } = useStore()
  const projects = useSharedStore((s) => s.projects)
  const loaded = useSharedStore((s) => s.loaded)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [defaults, setDefaults] = useState<{ categoryId?: string; goalId?: string } | null>(null)
  const [leaving, setLeaving] = useState<string | null>(null)
  const newTaskSlot = useMemo(() => ({ date: format(new Date(), 'yyyy-MM-dd'), startSlot: 18 }), [])

  const shared = goals.filter((g) => projects[g.id]?.role === 'member')

  const addTask = (goal: Goal) => {
    setEditingTask(null)
    setDefaults({ categoryId: goal.categoryId, goalId: goal.id })
    setModalOpen(true)
  }

  const leave = async (goal: Goal) => {
    if (!window.confirm(`Leave "${goal.name}"? It and its tasks will be removed from your app. ${projects[goal.id]?.ownerName || 'The owner'} can share it with you again.`)) return
    setLeaving(goal.id)
    try {
      await leaveProject(goal.id)
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Could not leave the project. Please try again.')
    } finally {
      setLeaving(null)
    }
  }

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50">
      <div className="max-w-4xl mx-auto px-6 py-6">
        <div className="flex items-center gap-3 mb-6">
          <h1 className="text-2xl font-bold text-slate-800">Shared with me</h1>
          <span className="text-sm text-slate-400 bg-white border border-slate-200 px-2.5 py-1 rounded-full">{shared.length} projects</span>
        </div>

        {!loaded ? (
          <p className="text-sm text-slate-400">Loading shared projects…</p>
        ) : shared.length === 0 ? (
          <div className="text-center py-16 text-slate-400">
            <div className="text-4xl mb-3">👥</div>
            <div className="text-sm">No projects have been shared with you yet.</div>
            <div className="text-xs mt-1">When someone shares a project with your email, it shows up here and on your calendar.</div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {shared.map((goal) => {
              const meta = projects[goal.id]
              const gt = tasks.filter((t) => t.goalId === goal.id)
              const done = gt.filter((t) => t.completed).length
              const pct = gt.length ? Math.round((done / gt.length) * 100) : 0
              const range = formatRange(goal.startDate, goal.endDate)
              const open = gt.filter((t) => !t.completed).sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'))
              const closed = gt.filter((t) => t.completed)
              return (
                <div key={goal.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                  <div className="px-4 pt-4 pb-3 border-b border-slate-100">
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: toHex(goal.color) }} />
                        <span className="text-sm font-semibold text-slate-800 truncate">{goal.name}</span>
                      </div>
                      <span className="text-xs text-slate-400 flex-shrink-0 ml-2">{done}/{gt.length}</span>
                    </div>
                    <p className="text-xs text-slate-400 mb-2">Shared by {meta?.ownerName || 'another user'}</p>
                    {goal.description && <p className="text-xs text-slate-500 mb-2 line-clamp-2 whitespace-pre-line" title={goal.description}>{goal.description}</p>}
                    {(range || goal.owner) && (
                      <div className="flex flex-wrap gap-x-3 text-xs text-slate-500 mb-2">
                        {range && <span>📅 {range}</span>}
                        {goal.owner && <span>👤 {goal.owner}</span>}
                      </div>
                    )}
                    <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                      <div className="h-1.5 rounded-full bg-purple-500" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <div className="flex-1">
                    {gt.length === 0 && <p className="px-4 py-3 text-xs text-slate-400">No tasks yet.</p>}
                    {[...open, ...closed].map((task) => (
                      <div key={task.id} className={`flex items-center gap-3 px-4 py-2 border-b border-slate-50 hover:bg-slate-50 ${task.completed ? 'opacity-60' : ''}`}>
                        <button
                          onClick={() => toggleTask(task.id)}
                          className={`w-4 h-4 rounded border flex-shrink-0 flex items-center justify-center cursor-pointer ${task.completed ? 'bg-purple-600 border-purple-600 text-white' : 'border-slate-300 hover:border-purple-400'}`}
                          aria-label={task.completed ? `Mark "${task.title}" not done` : `Mark "${task.title}" done`}
                        >
                          {task.completed && <svg className="w-2.5 h-2.5" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" /></svg>}
                        </button>
                        <button
                          onClick={() => { setEditingTask(task); setModalOpen(true) }}
                          className={`flex-1 text-left text-sm truncate cursor-pointer ${task.completed ? 'line-through text-slate-400' : 'text-slate-700'}`}
                        >
                          {task.title}
                        </button>
                        <span className="text-xs text-slate-400 flex-shrink-0">{task.date ? format(parseISO(task.date), 'MMM d') : 'No date'}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center justify-between px-3 py-2 bg-slate-50 border-t border-slate-100">
                    <button onClick={() => addTask(goal)} className="text-xs text-purple-600 hover:text-purple-800 font-medium cursor-pointer">+ Add Task</button>
                    <button
                      onClick={() => leave(goal)}
                      disabled={leaving === goal.id}
                      className="text-xs text-slate-400 hover:text-red-600 disabled:opacity-50 cursor-pointer"
                    >
                      {leaving === goal.id ? 'Leaving…' : 'Leave project'}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <TaskModal
        open={modalOpen}
        task={editingTask}
        prefilledSlot={editingTask ? null : newTaskSlot}
        defaults={editingTask ? null : defaults}
        onClose={() => { setModalOpen(false); setEditingTask(null) }}
      />
    </div>
  )
}
