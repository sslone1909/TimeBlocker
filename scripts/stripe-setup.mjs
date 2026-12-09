// One-time Stripe setup for Listen to Signal (safe to re-run: it reuses what exists).
//   node --env-file=<file with STRIPE_SECRET_KEY> scripts/stripe-setup.mjs [--webhook <url> --secret-out <file>]
// Creates the Pro product with a $5/month price (lookup key "pro_monthly"), a customer
// portal configuration, and optionally the webhook endpoint. Prints the price ID; the
// webhook signing secret is written only to --secret-out, never printed.
import Stripe from 'stripe'
import { writeFileSync } from 'node:fs'

const key = process.env.STRIPE_SECRET_KEY
if (!key) throw new Error('STRIPE_SECRET_KEY is not set')
const stripe = new Stripe(key)
const mode = key.startsWith('sk_live_') || key.startsWith('rk_live_') ? 'LIVE' : 'test'

const arg = (name) => {
  const i = process.argv.indexOf(name)
  return i === -1 ? undefined : process.argv[i + 1]
}

const LOOKUP_KEY = 'pro_monthly'
const AMOUNT_CENTS = 500

// Product + price
let price = (await stripe.prices.list({ lookup_keys: [LOOKUP_KEY], active: true, limit: 1 })).data[0]
if (!price) {
  const product = await stripe.products.create({
    name: 'Listen to Signal Pro',
    description: 'Unlimited categories and projects.',
    metadata: { app: 'listentosignal' },
  })
  price = await stripe.prices.create({
    product: product.id,
    currency: 'usd',
    unit_amount: AMOUNT_CENTS,
    recurring: { interval: 'month' },
    lookup_key: LOOKUP_KEY,
  })
  console.log(`Created product ${product.id} and price`)
} else {
  console.log('Price already exists')
}
console.log(`[${mode}] STRIPE_PRICE_ID=${price.id}  (${price.unit_amount / 100} ${price.currency}/${price.recurring?.interval})`)

// Customer portal: update card, see invoices, cancel at the end of the period
const configs = await stripe.billingPortal.configurations.list({ is_default: true, limit: 1 })
if (configs.data.length === 0) {
  await stripe.billingPortal.configurations.create({
    business_profile: { headline: 'Manage your Listen to Signal subscription' },
    features: {
      customer_update: { enabled: true, allowed_updates: ['email', 'name'] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: 'at_period_end' },
    },
  })
  console.log('Created customer portal configuration')
} else {
  console.log('Customer portal configuration already exists')
}

// Webhook endpoint
const webhookUrl = arg('--webhook')
if (webhookUrl) {
  const secretOut = arg('--secret-out')
  if (!secretOut) throw new Error('--webhook needs --secret-out <file> for the signing secret')
  const events = [
    'checkout.session.completed',
    'customer.subscription.created',
    'customer.subscription.updated',
    'customer.subscription.deleted',
  ]
  const existing = (await stripe.webhookEndpoints.list({ limit: 100 })).data.find((w) => w.url === webhookUrl)
  if (existing) {
    console.log(`Webhook for ${webhookUrl} already exists (${existing.id}); its secret is only shown when created. Delete it in Stripe to make a new one.`)
  } else {
    const endpoint = await stripe.webhookEndpoints.create({ url: webhookUrl, enabled_events: events, description: 'Listen to Signal billing' })
    writeFileSync(secretOut, endpoint.secret, { mode: 0o600 })
    console.log(`Created webhook ${endpoint.id}; signing secret written to ${secretOut}`)
  }
}
