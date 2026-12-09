import { useEffect, useState } from 'react'
import { useAuth } from '@clerk/react'
import { closeUpgrade, loadPlan, startCheckout, usePlanStore, FREE_LIMITS, PRO_PRICE_LABEL, PRO_PRICE_PERIOD } from './plan'

// Keeps the person's plan loaded on signed-in pages and shows the upgrade dialog when a
// free limit is reached.
export default function PlanSync({ children }: { children: React.ReactNode }) {
  const { getToken, userId } = useAuth()

  useEffect(() => {
    if (!userId) return
    const load = () => loadPlan(getToken).catch(() => { /* stay on Free until it loads */ })
    load()
    const onVisible = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [userId, getToken])

  return (
    <>
      {children}
      <UpgradeDialog />
    </>
  )
}

function UpgradeDialog() {
  const reason = usePlanStore((s) => s.upgradeReason)
  const { getToken } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!reason) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeUpgrade() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [reason])

  if (!reason) return null

  const upgrade = async () => {
    setBusy(true)
    setError(null)
    try {
      await startCheckout(getToken)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center px-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.4)' }}
      onClick={(e) => { if (e.target === e.currentTarget) closeUpgrade() }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="upgrade-title" className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
        <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-600 flex items-center justify-center mb-4 text-lg" aria-hidden="true">⚡</div>
        <h2 id="upgrade-title" className="text-lg font-bold text-slate-900 mb-1">Upgrade to Pro</h2>
        <p className="text-sm text-slate-500 mb-4">{reason} Pro removes the limits.</p>
        <ul className="text-sm text-slate-600 space-y-1.5 mb-5">
          <li>✓ Unlimited categories (Free: {FREE_LIMITS.categories})</li>
          <li>✓ Unlimited projects in every category (Free: {FREE_LIMITS.projectsPerCategory})</li>
          <li>✓ Cancel anytime</li>
        </ul>
        {error && <p className="text-xs text-red-600 mb-3">{error}</p>}
        <div className="flex gap-2">
          <button
            onClick={upgrade}
            disabled={busy}
            className="flex-1 py-2.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer"
          >
            {busy ? 'Opening checkout…' : `Upgrade for ${PRO_PRICE_LABEL}/${PRO_PRICE_PERIOD}`}
          </button>
          <button onClick={closeUpgrade} className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 text-sm rounded-lg cursor-pointer">
            Not now
          </button>
        </div>
      </div>
    </div>
  )
}
