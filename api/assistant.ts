// In-app assistant (Pro). The browser keeps the conversation and carries out the
// actions; this function checks the plan and the monthly allowance, then asks Claude.
//   GET  /api/assistant                        -> { usage }
//   POST /api/assistant { messages, context }  -> { content, stopReason, plans, usage }
//
// Everyday requests run on Claude Haiku 5.5. When it calls plan_project, this
// function has Claude Opus 5.5 write the project and its dated tasks, and returns
// that plan with the reply (keyed by the tool call's id) for the browser to create.
import Anthropic from '@anthropic-ai/sdk'
import { createClerkClient } from '@clerk/backend'
import { neon } from '@neondatabase/serverless'

const clerk = createClerkClient({
  secretKey: process.env.CLERK_SECRET_KEY,
  publishableKey: process.env.VITE_CLERK_PUBLISHABLE_KEY,
})
const sql = neon(process.env.DATABASE_URL!)
const anthropic = new Anthropic()

const CHAT_MODEL = 'claude-haiku-5-5'
const PLAN_MODEL = 'claude-opus-5-5'
const MONTHLY_REQUESTS = 500
// A backstop on spend per person per month, in case someone scripts the endpoint.
const MONTHLY_COST_CAP_MICROS = 10_000_000 // $10
const MAX_BODY = 400_000
const MAX_MESSAGES = 80
const MAX_CONTEXT = 40_000
const PRO_STATUSES = ['active', 'trialing', 'past_due']

// Dollars per million tokens: [input, output, cache write, cache read]
const PRICES: Record<string, [number, number, number, number]> = {
  [CHAT_MODEL]: [0.1, 0.5, 0.125, 0.01],
  [PLAN_MODEL]: [4, 20, 5, 0.2],
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })

async function getUserId(request: Request): Promise<string | null> {
  const state = await clerk.authenticateRequest(request)
  return state.isAuthenticated ? state.toAuth().userId : null
}

async function isPro(userId: string) {
  const rows = await sql`SELECT status FROM billing WHERE user_id = ${userId}`
  return rows.length > 0 && PRO_STATUSES.includes(rows[0].status as string)
}

const thisMonth = () => new Date().toISOString().slice(0, 7)

async function getUsage(userId: string) {
  const rows = await sql`SELECT requests, cost_micros FROM assistant_usage WHERE user_id = ${userId} AND month = ${thisMonth()}`
  return { used: rows[0] ? Number(rows[0].requests) : 0, costMicros: rows[0] ? Number(rows[0].cost_micros) : 0 }
}

async function recordUsage(userId: string, requests: number, costMicros: number) {
  await sql`
    INSERT INTO assistant_usage (user_id, month, requests, cost_micros)
    VALUES (${userId}, ${thisMonth()}, ${requests}, ${Math.round(costMicros)})
    ON CONFLICT (user_id, month) DO UPDATE SET
      requests = assistant_usage.requests + EXCLUDED.requests,
      cost_micros = assistant_usage.cost_micros + EXCLUDED.cost_micros,
      updated_at = now()`
}

function costMicros(model: string, usage: Anthropic.Usage | Anthropic.Beta.BetaUsage) {
  const [inp, out, write, read] = PRICES[model]
  return (
    usage.input_tokens * inp +
    usage.output_tokens * out +
    (usage.cache_creation_input_tokens ?? 0) * write +
    (usage.cache_read_input_tokens ?? 0) * read
  ) // tokens x $/M tokens = micro-dollars
}

const usageView = (used: number) => ({ used, limit: MONTHLY_REQUESTS })

// ---------------------------------------------------------------------------
// The everyday assistant (Haiku)

const SYSTEM = `You are the assistant inside Listen to Signal, a planner where people organize their time into categories, projects and tasks, and mark the few tasks that matter most as Signal. You help by acting on the user's data with the tools provided.

How to work:
- A system message at the end of the conversation gives today's date, the current time, the user's timezone, and their categories, projects and upcoming tasks, each with an id in square brackets. Use those ids in tool calls. If you can't find a task the user means, call search_tasks.
- Work out relative dates and times ("today at 6pm", "next Friday morning") from that date and time. Times are 24-hour "HH:MM" in 30-minute steps. If no length is given, a task takes 30 minutes. If the user gives a day but no time, use 09:00 and say so. Use an empty date only when the user wants a task with no date.
- When a project is named, put the task in that project; otherwise leave project_id empty and pick the category that fits, or leave it empty.
- When the user asks for a plan, campaign, launch or any piece of work that needs several dated steps (for example "build me a marketing plan for Project A"), call plan_project once. A planning specialist writes the project and its dated tasks. If they name an existing project, pass its id as existing_project_id so the tasks go into it.
- You cannot delete anything. If the user wants something removed, tell them to use Undo on the change or delete it in the app.
- Only say you did something if you called a tool for it. The app shows a card for every change you make, so keep your reply to one short sentence and don't repeat the details on the card. If you need more information, ask one short question instead of guessing.
- You help with this user's tasks, projects and schedule. For anything else, say briefly that you can help with planning in Listen to Signal.`

const TIME_RE = '^([01][0-9]|2[0-3]):(00|30)$'
const DATE_OR_EMPTY = 'A date as YYYY-MM-DD, or "" for no date'

const TOOLS: Anthropic.Tool[] = [
  {
    name: 'add_task',
    description: 'Add one task to the user\'s calendar or task list.',
    input_schema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short task title' },
        date: { type: 'string', description: DATE_OR_EMPTY },
        start_time: { type: 'string', description: 'Start time "HH:MM", 24-hour, on the hour or half hour' },
        duration_minutes: { type: 'integer', description: 'Length in minutes, a multiple of 30' },
        project_id: { type: 'string', description: 'Id of the project it belongs to, or ""' },
        category_id: { type: 'string', description: 'Id of the category, or "" (ignored when project_id is set)' },
        notes: { type: 'string', description: 'Optional notes, or ""' },
      },
      required: ['title', 'date', 'start_time', 'duration_minutes', 'project_id', 'category_id', 'notes'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_task',
    description: 'Change an existing task. Only include the fields to change.',
    input_schema: {
      type: 'object',
      properties: {
        task_id: { type: 'string' },
        title: { type: 'string' },
        date: { type: 'string', description: DATE_OR_EMPTY },
        start_time: { type: 'string', description: '"HH:MM", 24-hour' },
        duration_minutes: { type: 'integer' },
        project_id: { type: 'string', description: 'Move to this project, or "" for none' },
        notes: { type: 'string' },
      },
      required: ['task_id'],
      additionalProperties: false,
    },
  },
  {
    name: 'complete_task',
    description: 'Mark a task done, or not done.',
    input_schema: {
      type: 'object',
      properties: { task_id: { type: 'string' }, completed: { type: 'boolean' } },
      required: ['task_id', 'completed'],
      additionalProperties: false,
    },
  },
  {
    name: 'create_project',
    description: 'Create an empty project. To create a project with planned tasks, use plan_project instead.',
    input_schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        category_id: { type: 'string', description: 'Category id, or ""' },
        description: { type: 'string', description: 'One or two sentences, or ""' },
        start_date: { type: 'string', description: DATE_OR_EMPTY },
        end_date: { type: 'string', description: DATE_OR_EMPTY },
      },
      required: ['name', 'category_id', 'description', 'start_date', 'end_date'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_project',
    description: 'Change a project\'s name, description, owner or dates. Only include the fields to change.',
    input_schema: {
      type: 'object',
      properties: {
        project_id: { type: 'string' },
        name: { type: 'string' },
        description: { type: 'string' },
        owner: { type: 'string' },
        start_date: { type: 'string', description: DATE_OR_EMPTY },
        end_date: { type: 'string', description: DATE_OR_EMPTY },
      },
      required: ['project_id'],
      additionalProperties: false,
    },
  },
  {
    name: 'plan_project',
    description: 'Have the planning specialist create a project (or fill an existing one) with a set of dated tasks.',
    input_schema: {
      type: 'object',
      properties: {
        request: {
          type: 'string',
          description: 'What the user wants planned, in their words plus anything relevant from the conversation: goal, timeframe, constraints.',
        },
        existing_project_id: { type: 'string', description: 'Id of an existing project to add the tasks to, or "" for a new project' },
        category_id: { type: 'string', description: 'Category id for a new project, or ""' },
      },
      required: ['request', 'existing_project_id', 'category_id'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_tasks',
    description: 'Find tasks by words in their title, notes or project name, including ones not listed in the context.',
    input_schema: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query'],
      additionalProperties: false,
    },
  },
]

// ---------------------------------------------------------------------------
// The planner (Opus)

const PLAN_SYSTEM = `You plan projects for Listen to Signal, a planner app. Given what the user asked for and a snapshot of their calendar, produce a concrete, realistic plan as JSON.

- 6 to 15 tasks. Each is one specific action someone can finish in one sitting (30 minutes to 3 hours), titled as an action ("Draft launch email", not "Email").
- Put them in a sensible order and spread them across the timeframe the user gave, or about 4 weeks if they gave none. Start no earlier than tomorrow unless they ask for today. Weekdays between 09:00 and 17:00 unless the request says otherwise. Avoid times that clash with tasks already on their calendar.
- start_time is "HH:MM" (24-hour, :00 or :30); duration_minutes is a multiple of 30.
- notes: one sentence on what "done" looks like.
- Project name: short. Description: one or two sentences. start_date and end_date cover the tasks.
- When the tasks go into an existing project, keep its name.`

const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    description: { type: 'string' },
    start_date: { type: 'string' },
    end_date: { type: 'string' },
    tasks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          date: { type: 'string' },
          start_time: { type: 'string' },
          duration_minutes: { type: 'integer' },
          notes: { type: 'string' },
        },
        required: ['title', 'date', 'start_time', 'duration_minutes', 'notes'],
        additionalProperties: false,
      },
    },
  },
  required: ['name', 'description', 'start_date', 'end_date', 'tasks'],
  additionalProperties: false,
}

interface PlanTask { title: string; date: string; start_time: string; duration_minutes: number; notes: string }
interface Plan { name: string; description: string; start_date: string; end_date: string; tasks: PlanTask[] }

const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = new RegExp(TIME_RE)

function cleanPlan(raw: unknown): Plan | null {
  const p = raw as Plan
  if (!p || typeof p.name !== 'string' || !Array.isArray(p.tasks)) return null
  const tasks = p.tasks
    .filter((t) => t && typeof t.title === 'string' && t.title.trim() && DATE.test(t.date))
    .slice(0, 30)
    .map((t) => ({
      title: t.title.trim().slice(0, 200),
      date: t.date,
      start_time: TIME.test(t.start_time) ? t.start_time : '09:00',
      duration_minutes: Math.min(Math.max(Math.round((t.duration_minutes || 30) / 30) * 30, 30), 480),
      notes: typeof t.notes === 'string' ? t.notes.slice(0, 1000) : '',
    }))
  if (tasks.length === 0) return null
  return {
    name: p.name.trim().slice(0, 120) || 'New project',
    description: typeof p.description === 'string' ? p.description.slice(0, 1000) : '',
    start_date: DATE.test(p.start_date) ? p.start_date : tasks[0].date,
    end_date: DATE.test(p.end_date) ? p.end_date : tasks[tasks.length - 1].date,
    tasks,
  }
}

async function writePlan(input: Record<string, unknown>, context: string): Promise<{ plan: Plan | null; cost: number; error?: string }> {
  const request = String(input.request ?? '').slice(0, 4000)
  const existing = String(input.existing_project_id ?? '')
  const stream = anthropic.beta.messages.stream({
    model: PLAN_MODEL,
    max_tokens: 32000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: PLAN_SYSTEM,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: PLAN_SCHEMA } },
    messages: [{
      role: 'user',
      content:
        `${context}\n\n---\nPlan this: ${request}` +
        (existing ? `\nThe tasks go into the existing project [${existing}].` : '\nThis is a new project.'),
    }],
  })
  const message = await stream.finalMessage()
  const cost = costMicros(PLAN_MODEL, message.usage)
  if (message.stop_reason === 'refusal') return { plan: null, cost, error: 'The planner declined this request.' }
  if (message.stop_reason === 'max_tokens') return { plan: null, cost, error: 'The plan was too long. Try a smaller request.' }
  const text = message.content.map((b) => (b.type === 'text' ? b.text : '')).join('')
  try {
    const plan = cleanPlan(JSON.parse(text))
    return plan ? { plan, cost } : { plan: null, cost, error: 'The planner did not produce any tasks.' }
  } catch {
    return { plan: null, cost, error: 'The planner returned something unreadable.' }
  }
}

// ---------------------------------------------------------------------------

function validMessages(value: unknown): value is Anthropic.MessageParam[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_MESSAGES) return false
  return value.every((m) => m && (m.role === 'user' || m.role === 'assistant') && (typeof m.content === 'string' || Array.isArray(m.content)))
}

// A message the person typed counts against the allowance; sending back tool
// results so Claude can continue (after a search) does not.
function isNewRequest(messages: Anthropic.MessageParam[]) {
  const last = messages[messages.length - 1]
  if (last.role !== 'user') return false
  if (typeof last.content === 'string') return true
  return last.content.some((b) => b.type === 'text')
}

export async function GET(request: Request) {
  const userId = await getUserId(request)
  if (!userId) return json({ error: 'Not signed in' }, 401)
  const { used } = await getUsage(userId)
  return json({ usage: usageView(used) })
}

export async function POST(request: Request) {
  const userId = await getUserId(request)
  if (!userId) return json({ error: 'Not signed in' }, 401)
  if (!process.env.ANTHROPIC_API_KEY) return json({ error: 'The assistant is not set up yet.' }, 503)

  const raw = await request.text()
  if (raw.length > MAX_BODY) return json({ error: 'This conversation is too long. Start a new chat.' }, 413)
  let body: { messages?: unknown; context?: unknown }
  try {
    body = JSON.parse(raw)
  } catch {
    return json({ error: 'Bad request' }, 400)
  }
  if (!validMessages(body.messages)) return json({ error: 'Bad request' }, 400)
  const messages = body.messages
  const context = typeof body.context === 'string' ? body.context.slice(0, MAX_CONTEXT) : ''

  if (!(await isPro(userId))) return json({ error: 'The assistant is a Pro feature.', code: 'pro_required' }, 402)

  const counts = isNewRequest(messages)
  const { used, costMicros: spent } = await getUsage(userId)
  if ((counts && used >= MONTHLY_REQUESTS) || spent >= MONTHLY_COST_CAP_MICROS) {
    return json({
      error: `You've used all ${MONTHLY_REQUESTS} assistant requests for this month. They reset on the 1st.`,
      code: 'limit',
      usage: usageView(used),
    }, 429)
  }

  try {
    const response = await anthropic.messages.create({
      model: CHAT_MODEL,
      max_tokens: 8000,
      system: [{ type: 'text', text: SYSTEM }],
      tools: TOOLS,
      cache_control: { type: 'ephemeral' },
      output_config: { effort: 'low' },
      // Today's snapshot rides along as a system message at the end, so the
      // instructions, tools and earlier conversation stay cached.
      messages: [...messages, { role: 'system', content: context || 'No data available.' }],
    })
    let cost = costMicros(CHAT_MODEL, response.usage)

    const plans: Record<string, Plan | { error: string }> = {}
    for (const block of response.content) {
      if (block.type === 'tool_use' && block.name === 'plan_project') {
        try {
          const result = await writePlan(block.input as Record<string, unknown>, context)
          cost += result.cost
          plans[block.id] = result.plan ?? { error: result.error ?? 'Planning failed.' }
        } catch (err) {
          console.error('Planner failed', err)
          plans[block.id] = { error: 'Planning failed. Please try again.' }
        }
      }
    }

    await recordUsage(userId, counts ? 1 : 0, cost)
    return json({
      content: response.content,
      stopReason: response.stop_reason,
      plans,
      usage: usageView(used + (counts ? 1 : 0)),
    })
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return json({ error: 'The assistant is busy. Try again in a moment.' }, 503)
    if (err instanceof Anthropic.BadRequestError) {
      console.error('Assistant bad request', err.message)
      return json({ error: 'Something about this conversation confused the assistant. Start a new chat.', code: 'bad_conversation' }, 400)
    }
    if (err instanceof Anthropic.APIError) {
      console.error('Assistant API error', err.status, err.message)
      return json({ error: 'The assistant is unavailable right now. Try again shortly.' }, 502)
    }
    console.error('Assistant failed', err)
    return json({ error: 'Something went wrong. Please try again.' }, 500)
  }
}
