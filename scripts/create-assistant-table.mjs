// Creates the table that counts each person's assistant use per month.
//   node --env-file=.env.local scripts/create-assistant-table.mjs
import { neon } from '@neondatabase/serverless'

const sql = neon(process.env.DATABASE_URL)

await sql`
  CREATE TABLE IF NOT EXISTS assistant_usage (
    user_id     text   NOT NULL,
    month       text   NOT NULL,          -- 'YYYY-MM' (UTC)
    requests    integer NOT NULL DEFAULT 0, -- messages the person sent
    cost_micros bigint  NOT NULL DEFAULT 0, -- estimated API cost, millionths of a dollar
    updated_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, month)
  )`

console.log('assistant_usage table ready')
