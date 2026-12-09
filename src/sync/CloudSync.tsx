import { useEffect, useState } from 'react'
import { useAuth } from '@clerk/react'
import { useStore, emptyUserData, pickUserData, type UserData } from '../store/useStore'
import { sharedProjectIds, memberProjectIds } from '../sharing/sharedStore'

// Before accounts, tasks were saved in the browser under this key. The first
// person to sign in on that browser gets them moved into their account.
const LEGACY_KEY = 'timeblock-data'
const SAVE_DELAY_MS = 800
const RETRY_DELAY_MS = 5000
const KEEPALIVE_LIMIT = 60_000 // browsers cap keepalive request bodies at 64 KB

function readLegacyData(): UserData | null {
  try {
    const raw = localStorage.getItem(LEGACY_KEY)
    if (!raw) return null
    const saved = JSON.parse(raw)?.state ?? {}
    const base = emptyUserData()
    return {
      categories: Array.isArray(saved.categories) ? saved.categories : base.categories,
      goals: Array.isArray(saved.goals) ? saved.goals : base.goals,
      tasks: Array.isArray(saved.tasks) ? saved.tasks : base.tasks,
      habits: Array.isArray(saved.habits) ? saved.habits : base.habits,
    }
  } catch {
    return null
  }
}

let finishRef: (() => Promise<void>) | null = null

/** Saves any pending change and stops syncing. Call before signing out. */
// eslint-disable-next-line react-refresh/only-export-components -- shared with the logout button
export async function finishCloudSync() {
  await finishRef?.()
}

type Status = 'loading' | 'ready' | 'error'

export default function CloudSync({ children }: { children: React.ReactNode }) {
  const { getToken, userId } = useAuth()
  const [status, setStatus] = useState<Status>('loading')
  const [saveFailed, setSaveFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!userId) return
    let stopped = false
    let applyingRemote = false
    let dirty = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let unsubscribe: (() => void) | undefined

    const call = async (method: 'GET' | 'PUT', body?: UserData, keepalive = false) => {
      const token = await getToken()
      const payload = body ? JSON.stringify(body) : undefined
      return fetch('/api/data', {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(payload ? { 'Content-Type': 'application/json' } : {}),
        },
        body: payload,
        keepalive: keepalive && !!payload && payload.length < KEEPALIVE_LIMIT,
      })
    }

    // Shared projects and their tasks aren't in the private data (SharedSync loads them),
    // so keep the ones already on screen when private data arrives.
    const apply = (data: UserData) => {
      const shared = sharedProjectIds()
      const memberOf = memberProjectIds()
      const current = useStore.getState()
      applyingRemote = true
      useStore.setState({
        ...data,
        sharedSignals: data.sharedSignals ?? [],
        goals: [...data.goals.filter((g) => !memberOf.has(g.id)), ...current.goals.filter((g) => memberOf.has(g.id))],
        tasks: [...data.tasks.filter((t) => !shared.has(t.goalId)), ...current.tasks.filter((t) => shared.has(t.goalId))],
      })
      applyingRemote = false
    }

    const save = async (keepalive = false) => {
      clearTimeout(timer)
      timer = undefined
      if (!dirty) return
      dirty = false
      try {
        const res = await call('PUT', pickUserData(useStore.getState()), keepalive)
        if (!res.ok) throw new Error(`Save failed: ${res.status}`)
        setSaveFailed(false)
      } catch {
        dirty = true
        setSaveFailed(true)
        if (!stopped) timer = setTimeout(() => save(), RETRY_DELAY_MS)
      }
    }

    const load = async () => {
      const res = await call('GET')
      if (res.status === 404) {
        // New account: start from this browser's old tasks, if any.
        const initial = readLegacyData() ?? emptyUserData()
        apply(initial)
        const put = await call('PUT', initial)
        if (!put.ok) throw new Error(`Save failed: ${put.status}`)
        localStorage.removeItem(LEGACY_KEY)
        return
      }
      if (!res.ok) throw new Error(`Load failed: ${res.status}`)
      const { data } = await res.json()
      apply({ ...emptyUserData(), ...data })
    }

    // Coming back to the tab: pick up changes made on another device,
    // unless there are unsaved changes here. Leaving it: save right away.
    const onVisibility = async () => {
      if (document.visibilityState === 'hidden') {
        if (dirty) save(true)
        return
      }
      if (dirty || timer) return
      try {
        const res = await call('GET')
        if (res.ok && !dirty && !stopped) apply((await res.json()).data)
      } catch {
        // Offline: keep what's on screen.
      }
    }

    const stop = async () => {
      if (stopped) return
      stopped = true
      unsubscribe?.()
      document.removeEventListener('visibilitychange', onVisibility)
      if (finishRef === stop) finishRef = null
      await save()
    }

    load()
      .then(() => {
        if (stopped) return
        unsubscribe = useStore.subscribe((s, prev) => {
          if (applyingRemote) return
          if (s.categories === prev.categories && s.goals === prev.goals && s.tasks === prev.tasks && s.habits === prev.habits) return
          dirty = true
          clearTimeout(timer)
          timer = setTimeout(() => save(), SAVE_DELAY_MS)
        })
        document.addEventListener('visibilitychange', onVisibility)
        finishRef = stop
        setStatus('ready')
      })
      .catch(() => {
        if (!stopped) setStatus('error')
      })

    return () => {
      stop()
    }
  }, [userId, getToken, attempt])

  if (status === 'loading') {
    return <FullScreen>Loading your tasks…</FullScreen>
  }
  if (status === 'error') {
    return (
      <FullScreen>
        <p>We couldn't load your tasks. Check your connection and try again.</p>
        <button
          onClick={() => { setStatus('loading'); setAttempt((n) => n + 1) }}
          className="mt-4 bg-purple-600 hover:bg-purple-700 text-white text-sm font-medium px-4 py-2 rounded-lg cursor-pointer"
        >
          Try again
        </button>
      </FullScreen>
    )
  }
  return (
    <>
      {saveFailed && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-lg px-4 py-2 shadow">
          Couldn't save your latest changes. Retrying…
        </div>
      )}
      {children}
    </>
  )
}

function FullScreen({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-screen flex flex-col items-center justify-center bg-slate-50 text-slate-600 text-sm text-center px-4">
      {children}
    </div>
  )
}
