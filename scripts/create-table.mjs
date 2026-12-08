// One-time setup: node --env-file=.env.local scripts/create-table.mjs
import { neon } from '@neondatabase/serverless'

const sql = neon(process.env.DATABASE_URL)
await sql`CREATE TABLE IF NOT EXISTS user_data (
  user_id    text PRIMARY KEY,
  data       jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
)`
console.log('user_data table ready')
