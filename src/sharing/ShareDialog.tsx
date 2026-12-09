import { useEffect, useState } from 'react'
import { useSharedStore } from './sharedStore'
import { removeMember, shareProject } from './sharingApi'
import { isPro, openUpgrade } from '../billing/plan'
import type { Goal } from '../types'
import type { SharedMember } from './sharedStore'

// One shared empty list: a selector that returns a new [] each time makes zustand
// re-render forever, which crashed the dialog for projects not shared yet.
const NO_MEMBERS: SharedMember[] = []

// Share a project (owner): add people by email, see who has access, remove them.
export function ShareDialog({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const members = useSharedStore((s) => s.projects[goal.id]?.members ?? NO_MEMBERS)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const submit = async () => {
    const address = email.trim()
    if (!address) return
    if (!isPro()) {
      onClose()
      openUpgrade('Sharing projects is a Pro feature.')
      return
    }
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const result = await shareProject(goal, address)
      setNotice(
        result.hasAccount
          ? `Shared with ${address}. It's in their "Shared with me" tab now.`
          : result.invited
          ? `We emailed ${address} an invite. The project will be waiting when they sign up.`
          : `Shared with ${address}. They'll see it when they sign up with that email.`
      )
      setEmail('')
    } catch (err) {
      if ((err as { code?: string }).code === 'pro_required') {
        onClose()
        openUpgrade('Sharing projects is a Pro feature.')
        return
      }
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const remove = async (address: string) => {
    setRemoving(address)
    setError(null)
    try {
      await removeMember(goal.id, address)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setRemoving(null)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="share-title" className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
        <div className="flex items-start justify-between mb-1">
          <h2 id="share-title" className="text-lg font-bold text-slate-900">Share "{goal.name}"</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-xl leading-none cursor-pointer" aria-label="Close">×</button>
        </div>
        <p className="text-sm text-slate-500 mb-4">
          People you add can see and edit this project's tasks, and its dated tasks appear on their calendar.
        </p>

        <form className="flex gap-2 mb-2" onSubmit={(e) => { e.preventDefault(); submit() }}>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            aria-label="Email address to share with"
            autoFocus
            className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
          />
          <button
            type="submit"
            disabled={busy || !email.trim()}
            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg cursor-pointer"
          >
            {busy ? 'Sharing…' : 'Share'}
          </button>
        </form>
        {notice && <p className="text-xs text-purple-800 bg-purple-50 border border-purple-100 rounded-lg px-3 py-2 mb-2">{notice}</p>}
        {error && <p className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2 mb-2">{error}</p>}

        <div className="mt-4">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">People with access</p>
          <div className="flex items-center justify-between py-1.5 text-sm">
            <span className="text-slate-700">You</span>
            <span className="text-xs text-slate-400">Owner</span>
          </div>
          {members.map((m) => (
            <div key={m.email} className="flex items-center justify-between py-1.5 text-sm border-t border-slate-100">
              <span className="text-slate-700 truncate">
                {m.email}
                {m.pending && <span className="ml-2 text-[10px] font-medium text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">Invited</span>}
              </span>
              <button
                onClick={() => remove(m.email)}
                disabled={removing === m.email}
                className="text-xs text-red-500 hover:text-red-700 disabled:opacity-50 cursor-pointer flex-shrink-0 ml-2"
              >
                {removing === m.email ? 'Removing…' : 'Remove'}
              </button>
            </div>
          ))}
          {members.length === 0 && <p className="text-xs text-slate-400 py-1.5 border-t border-slate-100">Not shared with anyone yet.</p>}
        </div>
      </div>
    </div>
  )
}
