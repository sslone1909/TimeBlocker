// Stripe calls this when a subscription starts, renews, changes or ends, so the
// billing table stays current even when the person isn't on the site.
// Set up in Stripe: Developers > Webhooks > endpoint https://www.listentosignal.com/api/stripe-webhook
// with events checkout.session.completed and customer.subscription.created/updated/deleted.
import { neon } from '@neondatabase/serverless'
import Stripe from 'stripe'

const sql = neon(process.env.DATABASE_URL!)
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? '')

const SUBSCRIPTION_EVENTS = new Set([
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
])

async function userIdFor(customerId: string, metadataUserId?: string): Promise<string | null> {
  if (metadataUserId) return metadataUserId
  const rows = await sql`SELECT user_id FROM billing WHERE stripe_customer_id = ${customerId}`
  if (rows[0]) return rows[0].user_id as string
  const customer = await stripe.customers.retrieve(customerId)
  return customer.deleted ? null : customer.metadata?.userId ?? null
}

async function saveSubscription(sub: Stripe.Subscription) {
  const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer.id
  const userId = await userIdFor(customerId, sub.metadata?.userId)
  if (!userId) {
    console.warn(`No user found for Stripe customer ${customerId}`)
    return
  }
  const periodEnd = sub.items.data[0]?.current_period_end
  await sql`
    INSERT INTO billing (user_id, stripe_customer_id, subscription_id, status, current_period_end, cancel_at_period_end, updated_at)
    VALUES (${userId}, ${customerId}, ${sub.id}, ${sub.status},
            ${periodEnd ? new Date(periodEnd * 1000).toISOString() : null},
            ${sub.cancel_at_period_end || sub.cancel_at !== null}, now())
    ON CONFLICT (user_id) DO UPDATE SET
      stripe_customer_id = EXCLUDED.stripe_customer_id,
      subscription_id = EXCLUDED.subscription_id,
      status = EXCLUDED.status,
      current_period_end = EXCLUDED.current_period_end,
      cancel_at_period_end = EXCLUDED.cancel_at_period_end,
      updated_at = now()
    -- An old subscription ending mustn't overwrite a newer, active one
    WHERE billing.subscription_id IS NULL
       OR billing.subscription_id = EXCLUDED.subscription_id
       OR billing.status NOT IN ('active', 'trialing', 'past_due')`
}

export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  const signature = request.headers.get('stripe-signature')
  if (!secret || !signature) return new Response('Not configured', { status: 400 })

  let event: Stripe.Event
  try {
    event = await stripe.webhooks.constructEventAsync(await request.text(), signature, secret)
  } catch (err) {
    console.error('Bad Stripe signature', err)
    return new Response('Bad signature', { status: 400 })
  }

  try {
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object
      if (session.mode === 'subscription' && session.subscription) {
        const subId = typeof session.subscription === 'string' ? session.subscription : session.subscription.id
        await saveSubscription(await stripe.subscriptions.retrieve(subId))
      }
    } else if (SUBSCRIPTION_EVENTS.has(event.type)) {
      await saveSubscription(event.data.object as Stripe.Subscription)
    }
  } catch (err) {
    // A 500 makes Stripe retry the event later
    console.error(err)
    return new Response('Server error', { status: 500 })
  }
  return new Response('ok')
}
