import { useStore } from '../store/useStore'
import type { Goal } from '../types'

// Server calls for shared projects, used by the app's buttons and by SharedSync.
// SharedSync registers the sign-in token and its save/refresh functions here.

type GetToken = () => Promise<string | null>

let tokenGetter: GetToken | null = null
let stopRef: (() => Promise<void>) | null = null
let refreshRef: ((resolve?: boolean) => Promise<void>) | null = null

export function registerSharedSync(handles: { getToken: GetToken | null; stop: typeof stopRef; refresh: typeof refreshRef }) {
  tokenGetter = handles.getToken
  stopRef = handles.stop
  refreshRef = handles.refresh
}
export const isRegistered = (stop: unknown) => stopRef === stop


export async function call(method: 'GET' | 'POST', body?: unknown, query = '') {
  const token = await tokenGetter?.()
  const res = await fetch(`/api/shared${query}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`) as Error & { code?: string }
    err.code = data?.code
    throw err
  }
  return data
}

/** Saves pending shared changes and stops syncing. Call before signing out. */
export async function finishSharedSync() {
  await stopRef?.()
}

/** Re-reads shared projects now (e.g. right after sharing). */
export async function refreshShared() {
  await refreshRef?.(true)
}

/** Shares a project (and its tasks) with an email address. */
export async function shareProject(goal: Goal, email: string) {
  const tasks = useStore.getState().tasks.filter((t) => t.goalId === goal.id)
  const result = await call('POST', { action: 'share', goal, tasks, email })
  await refreshShared()
  return result as { invited: boolean; hasAccount: boolean }
}

export async function removeMember(projectId: string, email: string) {
  await call('POST', { action: 'remove_member', projectId, email })
  await refreshShared()
}

/** Leaves a project shared with you: it and its tasks disappear from your app. */
export async function leaveProject(projectId: string) {
  await call('POST', { action: 'leave', projectId })
  await refreshShared()
}

/** Owner: deletes the shared copy for everyone. Your own copy of the tasks stays, unassigned. */
export async function deleteSharedProject(projectId: string) {
  await call('POST', { action: 'delete', projectId })
  await refreshShared()
}

