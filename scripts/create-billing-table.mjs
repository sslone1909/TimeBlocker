// One-time setup: node --env-file=.env.local scripts/create-billing-table.mjs
// One row per person who has started checkout: their Stripe customer and subscription state.
import { neon } from '@neondatabase/serverless'

const sql = neon(process.env.DATABASE_URL)
await sql`CREATE TABLE IF NOT EXISTS billing (
  user_id              text PRIMARY KEY,
  stripe_customer_id   text NOT NULL UNIQUE,
  subscription_id      text,
  status               text,
  current_period_end   timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  updated_at           timestamptz NOT NULL DEFAULT now()
)`
console.log('billing table ready')
