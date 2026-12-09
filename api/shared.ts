// Shared projects: a project and its tasks that its owner has shared with other people.
//   GET  /api/shared[?resolve=1]   -> { projects: SharedProject[] }  (resolve=1 also claims
//                                     invites sent to this person's email addresses)
//   POST /api/shared { action, ... }:
//     share         { goal, tasks, email }        owner (Pro): share a project with an email address
//     sync          { projectId, goal?, upserts, deletes }  owner or member: save changes
//     remove_member { projectId, email }          owner: take someone off the project
//     leave         { projectId }                 member: leave a project shared with you
//     delete        { projectId }                 owner: delete the shared project for everyone
import { createClerkClient } from '@clerk/backend'
import { neon } from '@neondatabase/serverless'

const clerk = createClerkClient({
  secretKey: process.env.CLERK_SECRET_KEY,
  publishableKey: process.env.VITE_CLERK_PUBLISHABLE_KEY,
})
const sql = neon(process.env.DATABASE_URL!)

const PRO_STATUSES = ['active', 'trialing', 'past_due']
const MAX_BODY = 1_000_000
const MAX_MEMBERS = 25
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type Json = Record<string, unknown>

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

async function isPro(userId: string) {
  const rows = await sql`SELECT status FROM billing WHERE user_id = ${userId}`
  return rows.length > 0 && PRO_STATUSES.includes(rows[0].status as string)
}

async function verifiedEmails(userId: string): Promise<string[]> {
  const user = await clerk.users.getUser(userId)
  return user.emailAddresses
    .filter((e) => e.verification?.status === 'verified')
    .map((e) => e.emailAddress.toLowerCase())
}

async function roleIn(projectId: string, userId: string): Promise<'owner' | 'member' | null> {
  const rows = await sql`
    SELECT owner_id, EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = p.id AND m.user_id = ${userId}) AS is_member
    FROM shared_projects p WHERE p.id = ${projectId}`
  if (rows.length === 0) return null
  if (rows[0].owner_id === userId) return 'owner'
  return rows[0].is_member ? 'member' : null
}

// Tasks are stored without the personal ⚡ Signal mark and always belong to the project
function cleanTask(task: Json, projectId: string, categoryId: unknown): Json | null {
  if (!task || typeof task !== 'object' || typeof task.id !== 'string' || typeof task.title !== 'string') return null
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { signal, ...rest } = task
  return { ...rest, goalId: projectId, categoryId: typeof categoryId === 'string' ? categoryId : '' }
}

// The project fields everyone sees (the owner's order and dependency stay personal)
function cleanGoal(goal: Json): Json {
  const pick = ['id', 'name', 'color', 'categoryId', 'description', 'owner', 'startDate', 'endDate']
  return Object.fromEntries(pick.filter((k) => goal[k] !== undefined).map((k) => [k, goal[k]]))
}

async function listProjects(userId: string) {
  const projects = await sql`
    SELECT p.id, p.owner_id, p.owner_name, p.goal, p.updated_at
    FROM shared_projects p
    WHERE p.owner_id = ${userId}
       OR EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = p.id AND m.user_id = ${userId})`
  if (projects.length === 0) return []
  const ids = projects.map((p) => p.id as string)
  const tasks = await sql`SELECT project_id, task FROM shared_tasks WHERE project_id = ANY(${ids})`
  const members = await sql`SELECT project_id, email, user_id FROM project_members WHERE project_id = ANY(${ids}) ORDER BY created_at`
  return projects.map((p) => ({
    id: p.id,
    role: p.owner_id === userId ? 'owner' : 'member',
    ownerName: p.owner_name,
    goal: p.goal,
    members: members
      .filter((m) => m.project_id === p.id)
      .map((m) => ({ email: m.email, pending: m.user_id === null })),
    tasks: tasks.filter((t) => t.project_id === p.id).map((t) => t.task),
  }))
}

async function handleGet(request: Request) {
  const userId = await getUserId(request)
  if (!userId) return json({ error: 'Not signed in' }, 401)
  if (new URL(request.url).searchParams.get('resolve') === '1') {
    // Claim invites sent to this person's verified email addresses before they had an account
    const emails = await verifiedEmails(userId)
    if (emails.length) {
      await sql`UPDATE project_members SET user_id = ${userId} WHERE user_id IS NULL AND email = ANY(${emails})`
    }
  }
  return json({ projects: await listProjects(userId) })
}

async function share(request: Request, userId: string, body: Json) {
  const goal = body.goal as Json
  const tasks = Array.isArray(body.tasks) ? (body.tasks as Json[]) : []
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (!goal || typeof goal.id !== 'string' || typeof goal.name !== 'string') return json({ error: 'Missing project' }, 400)
  if (!EMAIL_RE.test(email)) return json({ error: 'Enter a valid email address.' }, 400)
  if (!(await isPro(userId))) return json({ error: 'Sharing projects is a Pro feature.', code: 'pro_required' }, 402)
  if ((await verifiedEmails(userId)).includes(email)) return json({ error: "That's your own email address." }, 400)

  const projectId = goal.id
  const role = await roleIn(projectId, userId)
  if (role === 'member') return json({ error: 'Only the project owner can share it.' }, 403)

  if (role === null) {
    // Not shared yet: move the project and its tasks into shared storage
    const taken = await sql`SELECT 1 FROM shared_projects WHERE id = ${projectId}`
    if (taken.length) return json({ error: 'Only the project owner can share it.' }, 403)
    const owner = await clerk.users.getUser(userId)
    const ownerName =
      [owner.firstName, owner.lastName].filter(Boolean).join(' ') || owner.primaryEmailAddress?.emailAddress || ''
    const g = cleanGoal(goal)
    await sql`INSERT INTO shared_projects (id, owner_id, owner_name, goal) VALUES (${projectId}, ${userId}, ${ownerName}, ${JSON.stringify(g)}::jsonb)`
    for (const raw of tasks) {
      const t = cleanTask(raw, projectId, g.categoryId)
      if (!t) continue
      await sql`INSERT INTO shared_tasks (id, project_id, task, updated_by) VALUES (${t.id as string}, ${projectId}, ${JSON.stringify(t)}::jsonb, ${userId})
                ON CONFLICT (id) DO NOTHING`
    }
  }

  const count = await sql`SELECT count(*)::int AS n FROM project_members WHERE project_id = ${projectId}`
  if ((count[0].n as number) >= MAX_MEMBERS) return json({ error: `A project can be shared with up to ${MAX_MEMBERS} people.` }, 400)

  // Link to their account if they have one; otherwise Clerk emails them a sign-up invite
  const existing = await clerk.users.getUserList({ emailAddress: [email], limit: 1 })
  const memberId = existing.data[0]?.id ?? null
  if (memberId === userId) return json({ error: "That's your own email address." }, 400)
  await sql`INSERT INTO project_members (project_id, email, user_id, invited_by) VALUES (${projectId}, ${email}, ${memberId}, ${userId})
            ON CONFLICT (project_id, email) DO NOTHING`
  let invited = false
  if (!memberId) {
    try {
      await clerk.invitations.createInvitation({
        emailAddress: email,
        redirectUrl: `${appUrl(request)}/signup`,
        ignoreExisting: true,
        notify: true,
      })
      invited = true
    } catch (err) {
      console.error('Clerk invitation failed', err)
    }
  }
  return json({ ok: true, invited, hasAccount: !!memberId, projects: await listProjects(userId) })
}

async function sync(userId: string, body: Json) {
  const projectId = typeof body.projectId === 'string' ? body.projectId : ''
  const role = await roleIn(projectId, userId)
  if (!role) return json({ error: 'Not shared with you', code: 'not_member' }, 404)

  let categoryId: unknown
  if (role === 'owner' && body.goal && typeof body.goal === 'object') {
    const g = cleanGoal({ ...(body.goal as Json), id: projectId })
    await sql`UPDATE shared_projects SET goal = ${JSON.stringify(g)}::jsonb, updated_at = now() WHERE id = ${projectId}`
    categoryId = g.categoryId
  } else {
    const rows = await sql`SELECT goal->>'categoryId' AS category_id FROM shared_projects WHERE id = ${projectId}`
    categoryId = rows[0]?.category_id ?? ''
  }

  const upserts = Array.isArray(body.upserts) ? (body.upserts as Json[]) : []
  for (const raw of upserts) {
    const t = cleanTask(raw, projectId, categoryId)
    if (!t) continue
    // A task id already in another project can't be taken over
    await sql`
      INSERT INTO shared_tasks (id, project_id, task, updated_by, updated_at)
      VALUES (${t.id as string}, ${projectId}, ${JSON.stringify(t)}::jsonb, ${userId}, now())
      ON CONFLICT (id) DO UPDATE SET task = EXCLUDED.task, updated_by = EXCLUDED.updated_by, updated_at = now()
      WHERE shared_tasks.project_id = EXCLUDED.project_id`
  }
  const deletes = Array.isArray(body.deletes) ? body.deletes.filter((d): d is string => typeof d === 'string') : []
  if (deletes.length) {
    await sql`DELETE FROM shared_tasks WHERE project_id = ${projectId} AND id = ANY(${deletes})`
  }
  if (upserts.length || deletes.length) {
    await sql`UPDATE shared_projects SET updated_at = now() WHERE id = ${projectId}`
  }
  return json({ ok: true })
}

async function handlePost(request: Request) {
  const userId = await getUserId(request)
  if (!userId) return json({ error: 'Not signed in' }, 401)
  const text = await request.text()
  if (text.length > MAX_BODY) return json({ error: 'Too large' }, 413)
  let body: Json
  try {
    body = JSON.parse(text)
  } catch {
    return json({ error: 'Invalid JSON' }, 400)
  }
  const projectId = typeof body.projectId === 'string' ? body.projectId : ''

  switch (body.action) {
    case 'share':
      return share(request, userId, body)
    case 'sync':
      return sync(userId, body)
    case 'remove_member': {
      if ((await roleIn(projectId, userId)) !== 'owner') return json({ error: 'Only the owner can do that.' }, 403)
      const email = typeof body.email === 'string' ? body.email.toLowerCase() : ''
      await sql`DELETE FROM project_members WHERE project_id = ${projectId} AND email = ${email}`
      return json({ ok: true, projects: await listProjects(userId) })
    }
    case 'leave': {
      await sql`DELETE FROM project_members WHERE project_id = ${projectId} AND user_id = ${userId}`
      return json({ ok: true })
    }
    case 'delete': {
      if ((await roleIn(projectId, userId)) !== 'owner') return json({ error: 'Only the owner can do that.' }, 403)
      await sql`DELETE FROM shared_projects WHERE id = ${projectId}`
      return json({ ok: true })
    }
    default:
      return json({ error: 'Unknown action' }, 400)
  }
}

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
