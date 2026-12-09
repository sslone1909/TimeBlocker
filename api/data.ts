// Each signed-in person's Listen to Signal data (tasks, habits, categories, goals),
// stored as one JSON document per Clerk user.
import { createClerkClient } from '@clerk/backend'
import { neon } from '@neondatabase/serverless'

const clerk = createClerkClient({
  secretKey: process.env.CLERK_SECRET_KEY,
  publishableKey: process.env.VITE_CLERK_PUBLISHABLE_KEY,
})
const sql = neon(process.env.DATABASE_URL!)

const MAX_BYTES = 2_000_000
const KEYS = ['categories', 'goals', 'tasks', 'habits'] as const
// Optional: ids of shared-project tasks this person marked as Signal (the mark is personal)
const OPTIONAL_KEYS = ['sharedSignals'] as const

async function getUserId(request: Request): Promise<string | null> {
  const state = await clerk.authenticateRequest(request)
  return state.isAuthenticated ? state.toAuth().userId : null
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })

async function handleGet(request: Request) {
  const userId = await getUserId(request)
  if (!userId) return json({ error: 'Not signed in' }, 401)

  const rows = await sql`SELECT data FROM user_data WHERE user_id = ${userId}`
  if (rows.length === 0) return json({ error: 'No data yet' }, 404)
  return json({ data: rows[0].data })
}

async function handlePut(request: Request) {
  const userId = await getUserId(request)
  if (!userId) return json({ error: 'Not signed in' }, 401)

  const text = await request.text()
  if (text.length > MAX_BYTES) return json({ error: 'Too large' }, 413)

  let body: Record<string, unknown>
  try {
    body = JSON.parse(text)
  } catch {
    return json({ error: 'Invalid JSON' }, 400)
  }
  if (!body || typeof body !== 'object' || !KEYS.every((k) => Array.isArray(body[k]))) {
    return json({ error: 'Expected categories, goals, tasks and habits arrays' }, 400)
  }

  const data = Object.fromEntries([
    ...KEYS.map((k) => [k, body[k]]),
    ...OPTIONAL_KEYS.filter((k) => Array.isArray(body[k])).map((k) => [k, body[k]]),
  ])
  await sql`
    INSERT INTO user_data (user_id, data, updated_at)
    VALUES (${userId}, ${JSON.stringify(data)}::jsonb, now())
    ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`
  return json({ ok: true })
}

// Errors (database down, missing keys) become a 500 the app can retry, not a crash.
const safe = (handler: (request: Request) => Promise<Response>) => async (request: Request) => {
  try {
    return await handler(request)
  } catch (err) {
    console.error(err)
    return json({ error: 'Server error' }, 500)
  }
}

export const GET = safe(handleGet)
export const PUT = safe(handlePut)
