// Creates (or resets) the demo account used for marketing recordings, in Clerk's
// TEST instance only. Re-run it before a recording session: it rewrites the demo
// data with dates around the current week, so the calendar always looks current.
//   node --env-file=.env.local scripts/demo-account.mjs [--no-signal]
// --no-signal leaves every task un-Signaled (for the Signal vs Noise scene).
// The demo sign-in is saved to .env.demo.local (git-ignored), never printed.
import { createClerkClient } from '@clerk/backend'
import { neon } from '@neondatabase/serverless'
import { randomBytes, randomUUID } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { addDays, format, startOfWeek } from 'date-fns'

if (!process.env.CLERK_SECRET_KEY?.startsWith('sk_test_')) {
  throw new Error('Refusing to run: the demo account belongs in the Clerk test instance (sk_test_ key).')
}
const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY })
const sql = neon(process.env.DATABASE_URL)

// --- The sign-in --------------------------------------------------------------
const NO_SIGNAL = process.argv.includes('--no-signal')
const CREDS_FILE = '.env.demo.local'
const EMAIL = 'demo+clerk_test@listentosignal.com' // +clerk_test: test-instance email, no real inbox

function loadPassword() {
  if (existsSync(CREDS_FILE)) {
    const match = /^DEMO_PASSWORD=(.+)$/m.exec(readFileSync(CREDS_FILE, 'utf8'))
    if (match) return match[1].trim()
  }
  const password = randomBytes(18).toString('base64url') // 24 characters
  writeFileSync(CREDS_FILE, `DEMO_EMAIL=${EMAIL}\nDEMO_PASSWORD=${password}\n`, { mode: 0o600 })
  return password
}
const password = loadPassword()

let [user] = (await clerk.users.getUserList({ emailAddress: [EMAIL] })).data
if (!user) {
  user = await clerk.users.createUser({
    emailAddress: [EMAIL],
    password,
    firstName: 'Maya',
    lastName: 'Reyes',
    skipPasswordChecks: true,
  })
  console.log('Created demo user')
} else {
  await clerk.users.updateUser(user.id, { password, skipPasswordChecks: true })
  console.log('Demo user already exists; password re-applied')
}

// --- Pro, without a Stripe subscription --------------------------------------
await sql`
  INSERT INTO billing (user_id, stripe_customer_id, status, current_period_end)
  VALUES (${user.id}, ${'demo_' + user.id}, 'active', now() + interval '1 year')
  ON CONFLICT (user_id) DO UPDATE SET status = 'active', current_period_end = now() + interval '1 year', updated_at = now()`
await sql`DELETE FROM assistant_usage WHERE user_id = ${user.id}`

// --- The data: a freelance brand & web designer's week -----------------------
const monday = startOfWeek(new Date(), { weekStartsOn: 1 })
const today = new Date()
const day = (offset) => format(addDays(monday, offset), 'yyyy-MM-dd') // 0 = this Monday
const rel = (offset) => format(addDays(today, offset), 'yyyy-MM-dd') // 0 = today
const todayIdx = Math.min((today.getDay() + 6) % 7, 4) // Mon..Fri; weekends show Friday's plan
const slot = (time) => {
  const [h, m] = time.split(':').map(Number)
  return h * 2 + (m >= 30 ? 1 : 0)
}

const categories = [
  { id: 'c-acme', name: 'Acme Coffee', color: 'bg-orange-500' },
  { id: 'c-north', name: 'Northwind', color: 'bg-blue-500' },
  { id: 'c-biz', name: 'My Studio', color: 'bg-purple-500' },
  { id: 'c-health', name: 'Health', color: 'bg-green-500' },
  { id: 'c-life', name: 'Personal', color: 'bg-pink-500' },
]

const goals = [
  { id: 'g-acme-brand', name: 'Brand refresh', color: 'bg-orange-500', categoryId: 'c-acme', owner: 'Maya',
    description: 'New logo, palette and type system for Acme Coffee’s 12 cafés.', startDate: rel(-18), endDate: rel(9) },
  { id: 'g-acme-web', name: 'Website redesign', color: 'bg-orange-500', categoryId: 'c-acme', owner: 'Maya',
    dependsOnPrevious: true, description: 'Rebuild acmecoffee.com on the new brand, with online ordering.', startDate: rel(10), endDate: rel(45) },
  { id: 'g-north-lp', name: 'Q1 landing pages', color: 'bg-blue-500', categoryId: 'c-north', owner: 'Maya',
    description: 'Three campaign landing pages for Northwind’s spring launch.', startDate: rel(-9), endDate: rel(16) },
  { id: 'g-north-email', name: 'Email templates', color: 'bg-blue-500', categoryId: 'c-north', owner: 'Maya',
    dependsOnPrevious: true, description: 'A reusable newsletter and promo email kit.', startDate: rel(17), endDate: rel(30) },
  { id: 'g-portfolio', name: 'Portfolio update', color: 'bg-purple-500', categoryId: 'c-biz', owner: 'Maya',
    description: 'Add the Acme and Northwind case studies to the site.', startDate: rel(-4), endDate: rel(14) },
  { id: 'g-clients', name: 'Land 2 new clients', color: 'bg-purple-500', categoryId: 'c-biz', owner: 'Maya',
    dependsOnPrevious: false, description: 'Fill the pipeline for March.', startDate: rel(0), endDate: rel(35) },
  { id: 'g-10k', name: 'Run a 10K', color: 'bg-green-500', categoryId: 'c-health', owner: 'Maya',
    description: 'Race on the first Sunday of next month.', startDate: rel(-30), endDate: rel(25) },
]

const tasks = []
const add = (title, date, start, minutes, goalId, opts = {}) => {
  const goal = goals.find((g) => g.id === goalId)
  tasks.push({
    id: randomUUID(),
    title,
    date,
    startSlot: start === '' ? 18 : slot(start),
    durationSlots: Math.max(1, Math.round(minutes / 30)),
    categoryId: opts.categoryId ?? goal?.categoryId ?? '',
    goalId: goalId ?? '',
    cost: null,
    completed: !!opts.done,
    ...(opts.signal && !NO_SIGNAL ? { signal: true } : {}),
    customFields: [],
    notes: opts.notes ?? '',
  })
}

// Earlier this week (done)
const past = [
  ['Acme kickoff call', '10:00', 60, 'g-acme-brand'],
  ['Moodboard for Acme', '13:00', 120, 'g-acme-brand'],
  ['Northwind wireframes v1', '09:30', 150, 'g-north-lp'],
  ['Morning run (5K)', '07:00', 30, 'g-10k'],
  ['Send Northwind invoice', '16:00', 30, null, { categoryId: 'c-biz' }],
  ['Logo sketches round 1', '10:00', 180, 'g-acme-brand'],
  ['Interval run', '07:00', 60, 'g-10k'],
  ['Pitch call: Bloom Florals', '14:00', 30, 'g-clients'],
]
past.forEach(([title, start, minutes, goalId, opts], i) => {
  const offset = Math.floor(i / 3)
  if (offset < todayIdx) add(title, day(offset), start, minutes, goalId, { done: true, ...opts })
})

// Today: three Signal tasks, two meetings at the same time, and some Noise
const t = day(todayIdx)
add('Morning run', t, '07:00', 30, 'g-10k', { done: true })
add('Send Acme logo concepts', t, '09:00', 90, 'g-acme-brand', { signal: true, notes: 'Three directions, each on a cup, a sign and the app icon.' })
add('Acme feedback call', t, '11:00', 30, 'g-acme-brand')
add('Northwind standup', t, '11:00', 30, 'g-north-lp')
add('Review Northwind hero copy', t, '13:30', 60, 'g-north-lp', { signal: true })
add('Lunch with Sam', t, '12:00', 60, null, { categoryId: 'c-life' })
add('Draft Acme case study', t, '15:00', 90, 'g-portfolio')
add('Proposal for Bloom Florals', t, '16:30', 60, 'g-clients', { signal: true, notes: 'Website + brand starter package. Send before Friday.' })
add('Yoga', t, '18:30', 60, null, { categoryId: 'c-health' })

// Rest of the week
const ahead = [
  ['Acme brand guidelines PDF', '09:30', 120, 'g-acme-brand'],
  ['Northwind page 2 layout', '13:00', 150, 'g-north-lp'],
  ['Tempo run', '07:00', 45, 'g-10k'],
  ['Portfolio: new homepage', '10:00', 120, 'g-portfolio'],
  ['Coffee with Jordan (referral)', '15:00', 60, 'g-clients'],
  ['Acme final presentation', '11:00', 60, 'g-acme-brand'],
  ['Northwind QA pass', '14:00', 90, 'g-north-lp'],
  ['Weekly review & invoices', '16:30', 60, null, { categoryId: 'c-biz' }],
]
ahead.forEach(([title, start, minutes, goalId, opts], i) => {
  const offset = todayIdx + 1 + Math.floor(i / 3)
  add(title, offset <= 6 ? day(offset) : rel(offset - todayIdx), start, minutes, goalId, opts)
})
// Next week
add('Long run (8K)', day(7 + 5), '08:00', 60, 'g-10k')
add('Acme website kickoff', day(7 + 1), '10:00', 60, 'g-acme-web')
add('Northwind launch day check', day(7 + 2), '09:00', 30, 'g-north-lp')

// Noise: no date
for (const [title, goalId, categoryId] of [
  ['Update invoice template', null, 'c-biz'],
  ['Research font licenses for Acme', 'g-acme-brand'],
  ['Clean up Figma files', null, 'c-biz'],
  ['Write LinkedIn post about the Acme rebrand', 'g-clients'],
  ['Renew domain name', null, 'c-life'],
  ['Find a new running shoe', 'g-10k'],
]) add(title, '', '', 30, goalId, { categoryId })

const dates = (n) => Array.from({ length: n }, (_, i) => rel(-i - 1)).filter((_, i) => i % 3 !== 2)
const habits = [
  { id: 'h-run', name: 'Move every day', color: 'bg-green-500', completedDates: dates(12) },
  { id: 'h-phone', name: 'No phone before 9', color: 'bg-purple-500', completedDates: dates(9) },
  { id: 'h-read', name: 'Read 20 minutes', color: 'bg-blue-500', completedDates: dates(6) },
]

const data = { categories, goals, tasks, habits, sharedSignals: [] }
await sql`
  INSERT INTO user_data (user_id, data, updated_at)
  VALUES (${user.id}, ${JSON.stringify(data)}::jsonb, now())
  ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`

console.log(`Demo data written: ${categories.length} categories, ${goals.length} projects, ${tasks.length} tasks, ${habits.length} habits`)
console.log(`Sign-in saved to ${CREDS_FILE}`)
