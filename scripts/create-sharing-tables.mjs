// One-time setup: node --env-file=.env.local scripts/create-sharing-tables.mjs
// Shared projects live outside each person's private data so everyone on the project
// can read and write them. Each task is its own row, so two people editing different
// tasks at once don't overwrite each other.
import { neon } from '@neondatabase/serverless'

const sql = neon(process.env.DATABASE_URL)

await sql`CREATE TABLE IF NOT EXISTS shared_projects (
  id          text PRIMARY KEY,          -- the project's (goal's) id
  owner_id    text NOT NULL,             -- Clerk user id
  owner_name  text NOT NULL DEFAULT '',
  goal        jsonb NOT NULL,            -- name, color, description, dates, owner's categoryId
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
)`
await sql`CREATE INDEX IF NOT EXISTS shared_projects_owner ON shared_projects (owner_id)`

await sql`CREATE TABLE IF NOT EXISTS shared_tasks (
  id          text PRIMARY KEY,          -- the task's id
  project_id  text NOT NULL REFERENCES shared_projects (id) ON DELETE CASCADE,
  task        jsonb NOT NULL,
  updated_by  text NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
)`
await sql`CREATE INDEX IF NOT EXISTS shared_tasks_project ON shared_tasks (project_id)`

await sql`CREATE TABLE IF NOT EXISTS project_members (
  project_id  text NOT NULL REFERENCES shared_projects (id) ON DELETE CASCADE,
  email       text NOT NULL,             -- lower-cased address it was shared with
  user_id     text,                      -- set once that person has an account
  invited_by  text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, email)
)`
await sql`CREATE INDEX IF NOT EXISTS project_members_user ON project_members (user_id)`
await sql`CREATE INDEX IF NOT EXISTS project_members_email ON project_members (email) WHERE user_id IS NULL`

console.log('shared_projects, shared_tasks and project_members tables ready')
