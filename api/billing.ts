// Billing for the signed-in person: their plan, Stripe Checkout to subscribe to Pro,
// and the Stripe customer portal to manage or cancel.
//   GET  /api/billing                      -> { plan, status, currentPeriodEnd, cancelAtPeriodEnd }
//   POST /api/billing { action: 'checkout' } -> { url }  (Stripe Checkout)
//   POST /api/billing { action: 'portal' }   -> { url }  (Stripe customer portal)
//   POST /api/billing { action: 'refresh' }  -> same as GET, after re-reading Stripe
// The webhook (api/stripe-webhook.ts) keeps the billing table current between visits.
import { createClerkClient } from '@clerk/backend'
import { neon } from '@neondatabase/serverless'
import Stripe from 'stripe'

const clerk = createClerkClient({
  secretKey: process.env.CLERK_SECRET_KEY,
  publishableKey: process.env.VITE_CLERK_PUBLISHABLE_KEY,
})
const sql = neon(process.env.DATABASE_URL!)
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? '')
const PRICE_ID = process.env.STRIPE_PRICE_ID ?? ''

// Subscription states that count as Pro. past_due keeps Pro while Stripe retries the card.
const PRO_STATUSES = new Set(['active', 'trialing', 'past_due'])

async function getUserId(request: Request): Promise<string | null> {
  const state = await clerk.authenticateRequest(request)
  return state.isAuthenticated ? state.toAuth().userId : null
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })

const appUrl = (request: Request) => process.env.APP_URL || new URL(request.url).origin

interface BillingRow {
  stripe_customer_id: string
  subscription_id: string | null
  status: string | null
  current_period_end: string | null
  cancel_at_period_end: boolean | null
}

async function getRow(userId: string): Promise<BillingRow | null> {
  const rows = await sql`SELECT stripe_customer_id, subscription_id, status, current_period_end, cancel_at_period_end
                         FROM billing WHERE user_id = ${userId}`
  return (rows[0] as BillingRow | undefined) ?? null
}

const statusBody = (row: BillingRow | null) => ({
  plan: row?.status && PRO_STATUSES.has(row.status) ? 'pro' : 'free',
  status: row?.status ?? null,
  currentPeriodEnd: row?.current_period_end ?? null,
  cancelAtPeriodEnd: row?.cancel_at_period_end ?? false,
})

// Save a subscription's state against the person it belongs to
async function saveSubscription(userId: string, customerId: string, sub: Stripe.Subscription | null) {
  const periodEnd = sub?.items.data[0]?.current_period_end
  await sql`
    INSERT INTO billing (user_id, stripe_customer_id, subscription_id, status, current_period_end, cancel_at_period_end, updated_at)
    VALUES (${userId}, ${customerId}, ${sub?.id ?? null}, ${sub?.status ?? null},
            ${periodEnd ? new Date(periodEnd * 1000).toISOString() : null},
            ${sub ? sub.cancel_at_period_end || sub.cancel_at !== null : false}, now())
    ON CONFLICT (user_id) DO UPDATE SET
      stripe_customer_id = EXCLUDED.stripe_customer_id,
      subscription_id = EXCLUDED.subscription_id,
      status = EXCLUDED.status,
      current_period_end = EXCLUDED.current_period_end,
      cancel_at_period_end = EXCLUDED.cancel_at_period_end,
      updated_at = now()`
}

// Re-read the person's latest subscription from Stripe (doesn't wait on the webhook)
async function refreshFromStripe(userId: string, customerId: string) {
  const subs = await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 10 })
  const current = subs.data.find((s) => PRO_STATUSES.has(s.status)) ?? subs.data[0] ?? null
  await saveSubscription(userId, customerId, current)
}

async function getOrCreateCustomer(userId: string): Promise<string> {
  const row = await getRow(userId)
  if (row) return row.stripe_customer_id
  const user = await clerk.users.getUser(userId)
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ') || undefined
  const customer = await stripe.customers.create({
    email: user.primaryEmailAddress?.emailAddress,
    name,
    metadata: { userId },
  })
  await saveSubscription(userId, customer.id, null)
  return customer.id
}

async function handleGet(request: Request) {
  const userId = await getUserId(request)
  if (!userId) return json({ error: 'Not signed in' }, 401)
  return json(statusBody(await getRow(userId)))
}

async function handlePost(request: Request) {
  const userId = await getUserId(request)
  if (!userId) return json({ error: 'Not signed in' }, 401)
  if (!process.env.STRIPE_SECRET_KEY || !PRICE_ID) return json({ error: 'Billing is not set up yet' }, 503)

  let action: unknown
  try {
    action = (await request.json())?.action
  } catch {
    return json({ error: 'Invalid JSON' }, 400)
  }

  if (action === 'refresh') {
    const row = await getRow(userId)
    if (row) await refreshFromStripe(userId, row.stripe_customer_id)
    return json(statusBody(await getRow(userId)))
  }

  if (action === 'checkout') {
    const customerId = await getOrCreateCustomer(userId)
    // Already subscribed: send them to manage it instead of paying twice
    await refreshFromStripe(userId, customerId)
    if (statusBody(await getRow(userId)).plan === 'pro') {
      const portal = await stripe.billingPortal.sessions.create({ customer: customerId, return_url: `${appUrl(request)}/profile` })
      return json({ url: portal.url })
    }
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      client_reference_id: userId,
      line_items: [{ price: PRICE_ID, quantity: 1 }],
      subscription_data: { metadata: { userId } },
      allow_promotion_codes: true,
      success_url: `${appUrl(request)}/profile?checkout=success`,
      cancel_url: `${appUrl(request)}/profile?checkout=canceled`,
    })
    return json({ url: session.url })
  }

  if (action === 'portal') {
    const row = await getRow(userId)
    if (!row) return json({ error: 'No billing account yet' }, 404)
    const portal = await stripe.billingPortal.sessions.create({
      customer: row.stripe_customer_id,
      return_url: `${appUrl(request)}/profile`,
    })
    return json({ url: portal.url })
  }

  return json({ error: 'Unknown action' }, 400)
}

// Errors (database down, missing keys) become a 500 the app can show, not a crash.
const safe = (handler: (request: Request) => Promise<Response>) => async (request: Request) => {
  try {
    return await handler(request)
  } catch (err) {
    console.error(err)
    return json({ error: 'Server error' }, 500)
  }
}

export const GET = safe(handleGet)
export const POST = safe(handlePost)
