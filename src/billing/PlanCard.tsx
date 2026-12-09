import { useEffect, useRef, useState } from 'react'
import { useAuth } from '@clerk/react'
import { useSearchParams } from 'react-router-dom'
import { format, parseISO } from 'date-fns'
import { loadPlan, openBillingPortal, startCheckout, usePlanStore, FREE_LIMITS, PRO_PRICE_LABEL, PRO_PRICE_PERIOD } from './plan'

// Plan & billing on My Profile: the current plan, Upgrade (Stripe Checkout) and
// Manage billing (Stripe customer portal). Handles the return from Checkout.
export default function PlanCard() {
  const { getToken } = useAuth()
  const { plan, loaded, status, currentPeriodEnd, cancelAtPeriodEnd } = usePlanStore()
  const [params, setParams] = useSearchParams()
  const [busy, setBusy] = useState<'checkout' | 'portal' | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Set when coming back from Stripe Checkout (?checkout=success or canceled)
  const [returnedFrom] = useState(() => params.get('checkout'))
  const notice =
    returnedFrom === 'success' ? 'Thanks for upgrading! Your Pro plan is active.'
    : returnedFrom === 'canceled' ? 'Checkout canceled. You have not been charged.'
    : null
  const handledReturn = useRef(false)

  // Re-read the subscription from Stripe so a new Pro plan shows straight away
  useEffect(() => {
    if (handledReturn.current) return
    handledReturn.current = true
    loadPlan(getToken, true).catch(() => {})
    // Stripe can take a moment to confirm a new subscription; check again shortly
    if (returnedFrom === 'success') setTimeout(() => loadPlan(getToken, true).catch(() => {}), 3000)
    if (returnedFrom) setParams({}, { replace: true })
  }, [returnedFrom, setParams, getToken])

  const run = async (kind: 'checkout' | 'portal') => {
    setBusy(kind)
    setError(null)
    try {
      await (kind === 'checkout' ? startCheckout(getToken) : openBillingPortal(getToken))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
      setBusy(null)
    }
  }

  const periodEnd = currentPeriodEnd ? format(parseISO(currentPeriodEnd), 'MMMM d, yyyy') : null
  const isPro = plan === 'pro'

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 mb-6 w-full max-w-[880px]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-800 mb-1">Plan &amp; billing</h2>
          {!loaded ? (
            <p className="text-sm text-slate-400">Loading your plan…</p>
          ) : isPro ? (
            <>
              <p className="text-sm text-slate-600">
                You're on <span className="font-semibold text-purple-700">Pro</span> ({PRO_PRICE_LABEL}/{PRO_PRICE_PERIOD}): unlimited categories and projects.
              </p>
              {status === 'past_due' && (
                <p className="text-sm text-amber-700 mt-1">Your last payment didn't go through. Update your card in Manage billing to keep Pro.</p>
              )}
              {periodEnd && (
                <p className="text-xs text-slate-400 mt-1">
                  {cancelAtPeriodEnd ? `Cancels on ${periodEnd}. You keep Pro until then.` : `Renews on ${periodEnd}.`}
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-slate-600">
              You're on the <span className="font-semibold">Free</span> plan: up to {FREE_LIMITS.categories} categories and {FREE_LIMITS.projectsPerCategory} projects in each.
            </p>
          )}
        </div>
        {loaded && (
          <div className="flex flex-wrap gap-2">
            {!isPro && (
              <button
                onClick={() => run('checkout')}
                disabled={busy !== null}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                {busy === 'checkout' ? 'Opening checkout…' : `Upgrade to Pro: ${PRO_PRICE_LABEL}/${PRO_PRICE_PERIOD}`}
              </button>
            )}
            {(isPro || status) && (
              <button
                onClick={() => run('portal')}
                disabled={busy !== null}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-slate-700 text-sm font-medium rounded-lg cursor-pointer"
              >
                {busy === 'portal' ? 'Opening…' : 'Manage billing'}
              </button>
            )}
          </div>
        )}
      </div>
      {notice && <p className="mt-4 text-sm text-purple-800 bg-purple-50 border border-purple-100 rounded-lg px-3 py-2">{notice}</p>}
      {error && <p className="mt-4 text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{error}</p>}
    </section>
  )
}
