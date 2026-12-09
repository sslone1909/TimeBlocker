import { create } from 'zustand'
import type { Category, Goal } from '../types'

// The price shown on the site. The amount actually charged is the Stripe price
// (STRIPE_PRICE_ID): change both together.
export const PRO_PRICE_LABEL = '$5'
export const PRO_PRICE_PERIOD = 'month'

export const FREE_LIMITS = {
  categories: 5,
  projectsPerCategory: 3,
}

export type Plan = 'free' | 'pro'

interface PlanState {
  plan: Plan
  loaded: boolean
  status: string | null
  currentPeriodEnd: string | null
  cancelAtPeriodEnd: boolean
  // The reason shown in the upgrade dialog; null when it's closed
  upgradeReason: string | null
}

export const usePlanStore = create<PlanState>()(() => ({
  plan: 'free',
  loaded: false,
  status: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  upgradeReason: null,
}))

export const isPro = () => usePlanStore.getState().plan === 'pro'

export const openUpgrade = (reason: string) => usePlanStore.setState({ upgradeReason: reason })
export const closeUpgrade = () => usePlanStore.setState({ upgradeReason: null })

// Projects are counted per category; projects with no category count together
const categoryKey = (categoryId?: string) => categoryId || '__unassigned__'

/** True if a category can be added; otherwise opens the upgrade dialog. */
export function checkCanAddCategory(categories: Category[]): boolean {
  if (isPro() || categories.length < FREE_LIMITS.categories) return true
  openUpgrade(`The Free plan includes ${FREE_LIMITS.categories} categories.`)
  return false
}

/** True if a project can be added to (or moved into) this category; otherwise opens the upgrade dialog. */
export function checkCanAddProject(goals: Goal[], categoryId?: string, movingGoalId?: string): boolean {
  if (isPro()) return true
  const key = categoryKey(categoryId)
  const count = goals.filter((g) => g.id !== movingGoalId && categoryKey(g.categoryId) === key).length
  if (count < FREE_LIMITS.projectsPerCategory) return true
  openUpgrade(`The Free plan includes ${FREE_LIMITS.projectsPerCategory} projects in each category.`)
  return false
}

type GetToken = () => Promise<string | null>

async function call(getToken: GetToken, method: 'GET' | 'POST', action?: string) {
  const token = await getToken()
  const res = await fetch('/api/billing', {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(action ? { 'Content-Type': 'application/json' } : {}),
    },
    body: action ? JSON.stringify({ action }) : undefined,
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body?.error || `Billing request failed (${res.status})`)
  return body
}

function applyStatus(body: { plan?: Plan; status?: string | null; currentPeriodEnd?: string | null; cancelAtPeriodEnd?: boolean }) {
  usePlanStore.setState({
    plan: body.plan === 'pro' ? 'pro' : 'free',
    status: body.status ?? null,
    currentPeriodEnd: body.currentPeriodEnd ?? null,
    cancelAtPeriodEnd: !!body.cancelAtPeriodEnd,
    loaded: true,
  })
}

/** Loads the plan; with refresh, re-reads it from Stripe first. */
export async function loadPlan(getToken: GetToken, refresh = false) {
  applyStatus(await call(getToken, refresh ? 'POST' : 'GET', refresh ? 'refresh' : undefined))
}

/** Sends the browser to Stripe Checkout (or the billing portal if already subscribed). */
export async function startCheckout(getToken: GetToken) {
  const { url } = await call(getToken, 'POST', 'checkout')
  window.location.assign(url)
}

/** Sends the browser to the Stripe customer portal. */
export async function openBillingPortal(getToken: GetToken) {
  const { url } = await call(getToken, 'POST', 'portal')
  window.location.assign(url)
}
