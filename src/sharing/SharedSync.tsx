import { useEffect } from 'react'
import { useAuth } from '@clerk/react'
import { useStore } from '../store/useStore'
import { setTaskDeleteListener } from '../store/useStore'
import { useSharedStore, SHARED_CATEGORY, type SharedProjectMeta } from './sharedStore'
import type { Goal, Task } from '../types'
import { call, isRegistered, registerSharedSync } from './sharingApi'

// Keeps shared projects in step: loads them into the store, sends this person's changes,
// and picks up everyone else's (when the tab comes back into view and every 30 seconds).
// Only explicit deletes remove a shared task for everyone; a task merely missing from the
// store (e.g. while data reloads) is never treated as deleted.

const SAVE_DELAY_MS = 800
const POLL_MS = 30_000

interface RemoteProject {
  id: string
  role: 'owner' | 'member'
  ownerName: string
  goal: Goal
  members: { email: string; pending: boolean }[]
  tasks: Task[]
}

// How a shared task looks in this person's store (Signal is personal and handled apart)
function toLocal(task: Task, role: 'owner' | 'member', projectId: string): Task {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { signal, ...rest } = task
  return { ...rest, goalId: projectId, ...(role === 'member' ? { categoryId: SHARED_CATEGORY } : {}) } as Task
}
const fingerprint = (t: Task) => {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { signal, ...rest } = t
  return JSON.stringify(rest)
}
const goalFingerprint = (g: Goal) =>
  JSON.stringify([g.name, g.color, g.categoryId, g.description, g.owner, g.startDate, g.endDate])

export default function SharedSync({ children }: { children: React.ReactNode }) {
  const { getToken, userId } = useAuth()

  useEffect(() => {
    if (!userId) return
    let stopped = false
    let applying = false
    let timer: ReturnType<typeof setTimeout> | undefined
    // What the server last had, per project: task fingerprints and the goal
    const synced = new Map<string, { tasks: Map<string, string>; goal: string }>()
    const pendingDeletes = new Map<string, Set<string>>() // projectId -> task ids
    const dirty = new Set<string>() // projects with unsent changes

    const apply = (projects: RemoteProject[]) => {
      const meta: Record<string, SharedProjectMeta> = {}
      for (const p of projects) meta[p.id] = { id: p.id, role: p.role, ownerName: p.ownerName, members: p.members }
      const state = useStore.getState()
      const prevIds = new Set(Object.keys(useSharedStore.getState().projects))
      const nowIds = new Set(projects.map((p) => p.id))
      const signalled = new Set([
        ...state.sharedSignals,
        ...state.tasks.filter((t) => t.signal).map((t) => t.id),
      ])

      let goals = state.goals
      let tasks = state.tasks
      for (const p of projects) {
        if (dirty.has(p.id)) continue // our own unsent changes win until they're saved
        const remote = p.tasks.map((t) => ({ ...toLocal(t, p.role, p.id), signal: signalled.has(t.id) }))
        const remoteIds = new Set(remote.map((t) => t.id))
        tasks = [...tasks.filter((t) => t.goalId !== p.id && !remoteIds.has(t.id)), ...remote]
        if (p.role === 'member') {
          const goal: Goal = { ...p.goal, id: p.id, categoryId: SHARED_CATEGORY }
          goals = goals.some((g) => g.id === p.id) ? goals.map((g) => (g.id === p.id ? goal : g)) : [...goals, goal]
        }
        synced.set(p.id, {
          tasks: new Map(remote.map((t) => [t.id, fingerprint(t)])),
          goal: p.role === 'owner' ? goalFingerprint(goals.find((g) => g.id === p.id) ?? p.goal) : '',
        })
      }
      // No longer shared with us (removed, left or deleted): drop projects we were a member of.
      // Projects we owned keep their tasks, which go back to being private.
      for (const id of prevIds) {
        if (nowIds.has(id)) continue
        const was = useSharedStore.getState().projects[id]
        if (was?.role === 'member') {
          goals = goals.filter((g) => g.id !== id)
          tasks = tasks.filter((t) => t.goalId !== id)
        }
        synced.delete(id)
      }

      applying = true
      useSharedStore.setState({ loaded: true, projects: meta })
      useStore.setState({ goals, tasks })
      applying = false
    }

    const load = async (resolve = false) => {
      if (stopped) return
      try {
        const { projects } = await call('GET', undefined, resolve ? '?resolve=1' : '')
        if (!stopped) apply(projects)
      } catch {
        // Offline or server error: keep what's on screen and try again later
      }
    }

    const save = async () => {
      clearTimeout(timer)
      timer = undefined
      const projects = useSharedStore.getState().projects
      const { tasks, goals } = useStore.getState()
      for (const id of [...dirty]) {
        const meta = projects[id]
        const last = synced.get(id)
        if (!meta || !last) { dirty.delete(id); continue }
        const current = tasks.filter((t) => t.goalId === id)
        const upserts = current.filter((t) => last.tasks.get(t.id) !== fingerprint(t))
        // Tasks moved to another project, plus explicit deletes
        const moved = [...last.tasks.keys()].filter((tid) => {
          const t = tasks.find((x) => x.id === tid)
          return t !== undefined && t.goalId !== id
        })
        const deletes = [...new Set([...moved, ...(pendingDeletes.get(id) ?? [])])]
        const goal = meta.role === 'owner' ? goals.find((g) => g.id === id) : undefined
        const goalChanged = goal !== undefined && goalFingerprint(goal) !== last.goal
        dirty.delete(id)
        if (!upserts.length && !deletes.length && !goalChanged) continue
        try {
          await call('POST', { action: 'sync', projectId: id, upserts, deletes, ...(goalChanged ? { goal } : {}) })
          for (const t of upserts) last.tasks.set(t.id, fingerprint(t))
          for (const tid of deletes) last.tasks.delete(tid)
          if (goalChanged && goal) last.goal = goalFingerprint(goal)
          pendingDeletes.delete(id)
        } catch (err) {
          if ((err as { code?: string }).code === 'not_member') { load(); continue }
          dirty.add(id) // try again shortly
          if (!stopped) timer = setTimeout(save, 5000)
        }
      }
    }

    const markDirty = (projectId: string) => {
      dirty.add(projectId)
      clearTimeout(timer)
      timer = setTimeout(save, SAVE_DELAY_MS)
    }

    setTaskDeleteListener((task) => {
      if (!synced.get(task.goalId)?.tasks.has(task.id)) return
      if (!pendingDeletes.has(task.goalId)) pendingDeletes.set(task.goalId, new Set())
      pendingDeletes.get(task.goalId)!.add(task.id)
      markDirty(task.goalId)
    })

    const unsubscribe = useStore.subscribe((s, prev) => {
      if (applying || (s.tasks === prev.tasks && s.goals === prev.goals)) return
      const shared = new Set(Object.keys(useSharedStore.getState().projects))
      if (shared.size === 0) return
      const touched = new Set<string>()
      const prevById = new Map(prev.tasks.map((t) => [t.id, t]))
      for (const t of s.tasks) {
        const before = prevById.get(t.id)
        if (before === t) continue
        if (shared.has(t.goalId)) touched.add(t.goalId)
        if (before && before.goalId !== t.goalId && shared.has(before.goalId)) touched.add(before.goalId)
      }
      if (s.goals !== prev.goals) for (const g of s.goals) if (shared.has(g.id)) touched.add(g.id)
      touched.forEach(markDirty)
    })

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') { if (dirty.size) save(); return }
      if (!dirty.size) load(true)
    }
    document.addEventListener('visibilitychange', onVisibility)
    const poll = setInterval(() => { if (document.visibilityState === 'visible' && !dirty.size) load() }, POLL_MS)

    let stopping: Promise<void> | null = null
    const stop = () => {
      stopping ??= (async () => {
        await save()
        stopped = true
        unsubscribe()
        setTaskDeleteListener(null)
        clearInterval(poll)
        document.removeEventListener('visibilitychange', onVisibility)
        if (isRegistered(stop)) registerSharedSync({ getToken: null, stop: null, refresh: null })
      })()
      return stopping
    }
    // Register first: loading needs the sign-in token
    registerSharedSync({ getToken, stop, refresh: load })
    load(true)

    return () => { stop() }
  }, [userId, getToken])

  return <>{children}</>
}
