// Carries out the assistant's tool calls on the person's data, in the browser, so the
// changes show up at once and sync the usual way. Every change can be undone.
import { format, isToday, isTomorrow, parseISO } from 'date-fns';
import { useStore } from '../store/useStore';
import { useSharedStore } from '../sharing/sharedStore';
import { searchTasks } from './context';
import type { Goal, Task } from '../types';

export interface PlanTask { title: string; date: string; start_time: string; duration_minutes: number; notes: string }
export interface Plan { name: string; description: string; start_date: string; end_date: string; tasks: PlanTask[] }
export type PlanResult = Plan | { error: string };

interface Applied {
  summary: string;
  details?: string[];
  resultText: string; // what Claude is told happened
  undo?: () => void;
}

export type ToolOutcome =
  | { kind: 'done'; applied: Applied }
  | { kind: 'confirm'; summary: string; details?: string[]; apply: () => Applied }
  | { kind: 'error'; message: string }
  | { kind: 'info'; resultText: string }; // nothing changed (a search)

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const has = (input: Record<string, unknown>, key: string) => Object.prototype.hasOwnProperty.call(input, key);

function timeToSlot(time: string): number | null {
  const m = TIME_RE.exec(time);
  if (!m) return null;
  return Number(m[1]) * 2 + (Number(m[2]) >= 30 ? 1 : 0);
}
const minutesToSlots = (minutes: unknown) =>
  Math.min(Math.max(Math.round((Number(minutes) || 30) / 30), 1), 48);

function validDate(value: string): boolean {
  return value === '' || (DATE_RE.test(value) && !Number.isNaN(parseISO(value).getTime()));
}

export function whenLabel(date: string, startSlot: number, durationSlots: number) {
  if (!date) return 'No date';
  const d = parseISO(date);
  const day = isToday(d) ? 'Today' : isTomorrow(d) ? 'Tomorrow' : format(d, 'EEE, MMM d');
  const time = (slot: number) => {
    const h = Math.floor(slot / 2) % 24;
    const m = slot % 2 ? '30' : '00';
    return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
  };
  return `${day} · ${time(startSlot)}–${time(startSlot + durationSlots)}`;
}

const dayLabel = (date: string) => (date ? format(parseISO(date), 'MMM d') : '');

const isShared = (goalId?: string) => !!goalId && !!useSharedStore.getState().projects[goalId];
const role = (goalId?: string) => (goalId ? useSharedStore.getState().projects[goalId]?.role : undefined);

const store = () => useStore.getState();
const findGoal = (id: string) => store().goals.find((g) => g.id === id);
const findTask = (id: string) => store().tasks.find((t) => t.id === id);

// Changes to a shared project reach other people, so they wait for a yes.
function maybeConfirm(shared: boolean, summary: string, details: string[] | undefined, apply: () => Applied): ToolOutcome {
  return shared
    ? { kind: 'confirm', summary: `${summary} (shared project)`, details, apply }
    : { kind: 'done', applied: apply() };
}

function addTask(input: Record<string, unknown>): ToolOutcome {
  const title = str(input.title).slice(0, 200);
  if (!title) return { kind: 'error', message: 'A task needs a title.' };
  const date = str(input.date);
  if (!validDate(date)) return { kind: 'error', message: `"${date}" is not a valid date (use YYYY-MM-DD or "").` };
  const startSlot = timeToSlot(str(input.start_time) || '09:00');
  if (startSlot === null) return { kind: 'error', message: 'start_time must be "HH:MM".' };
  const durationSlots = Math.min(minutesToSlots(input.duration_minutes), 48 - startSlot);

  const projectId = str(input.project_id);
  const goal = projectId ? findGoal(projectId) : undefined;
  if (projectId && !goal) return { kind: 'error', message: `No project has the id ${projectId}.` };
  const categoryId = goal
    ? goal.categoryId ?? ''
    : store().categories.some((c) => c.id === str(input.category_id)) ? str(input.category_id) : '';

  const task: Task = {
    id: crypto.randomUUID(),
    title,
    date,
    startSlot,
    durationSlots,
    categoryId,
    goalId: goal?.id ?? '',
    cost: null,
    completed: false,
    customFields: [],
    notes: str(input.notes).slice(0, 2000),
  };
  const when = whenLabel(date, startSlot, durationSlots);
  const summary = `Added “${title}”`;
  const details = [when + (goal ? ` · ${goal.name}` : '')];
  return maybeConfirm(isShared(goal?.id), summary, details, () => {
    store().addTask(task);
    return {
      summary,
      details,
      resultText: `Added task [${task.id}] "${title}" (${date || 'no date'}${date ? ` ${input.start_time || '09:00'}` : ''}).`,
      undo: () => store().deleteTask(task.id),
    };
  });
}

function updateTask(input: Record<string, unknown>): ToolOutcome {
  const task = findTask(str(input.task_id));
  if (!task) return { kind: 'error', message: `No task has the id ${str(input.task_id)}.` };
  const next: Task = { ...task };
  if (has(input, 'title') && str(input.title)) next.title = str(input.title).slice(0, 200);
  if (has(input, 'date')) {
    const date = str(input.date);
    if (!validDate(date)) return { kind: 'error', message: `"${date}" is not a valid date.` };
    next.date = date;
  }
  if (has(input, 'start_time')) {
    const slot = timeToSlot(str(input.start_time));
    if (slot === null) return { kind: 'error', message: 'start_time must be "HH:MM".' };
    next.startSlot = slot;
  }
  if (has(input, 'duration_minutes')) next.durationSlots = minutesToSlots(input.duration_minutes);
  next.durationSlots = Math.min(next.durationSlots, 48 - next.startSlot);
  if (has(input, 'notes')) next.notes = str(input.notes).slice(0, 2000);
  if (has(input, 'project_id')) {
    const projectId = str(input.project_id);
    const goal = projectId ? findGoal(projectId) : undefined;
    if (projectId && !goal) return { kind: 'error', message: `No project has the id ${projectId}.` };
    next.goalId = goal?.id ?? '';
    if (goal) next.categoryId = goal.categoryId ?? '';
  }
  const prev = { ...task };
  const summary = `Updated “${next.title}”`;
  const details = [whenLabel(next.date, next.startSlot, next.durationSlots)];
  return maybeConfirm(isShared(task.goalId) || isShared(next.goalId), summary, details, () => {
    store().updateTask(next);
    return {
      summary,
      details,
      resultText: `Updated task [${task.id}].`,
      undo: () => {
        // Restore it as it was, unless it has since been deleted
        if (findTask(prev.id)) store().updateTask(prev);
      },
    };
  });
}

function completeTask(input: Record<string, unknown>): ToolOutcome {
  const task = findTask(str(input.task_id));
  if (!task) return { kind: 'error', message: `No task has the id ${str(input.task_id)}.` };
  const completed = input.completed !== false;
  const summary = completed ? `Marked “${task.title}” done` : `Marked “${task.title}” not done`;
  return maybeConfirm(isShared(task.goalId), summary, undefined, () => {
    const current = findTask(task.id) ?? task;
    const was = current.completed;
    store().updateTask({ ...current, completed });
    return {
      summary,
      resultText: `Task [${task.id}] is now ${completed ? 'done' : 'not done'}.`,
      undo: () => {
        const t = findTask(task.id);
        if (t) store().updateTask({ ...t, completed: was });
      },
    };
  });
}

function validCategory(id: string) {
  return store().categories.some((c) => c.id === id) ? id : undefined;
}

function createProject(input: Record<string, unknown>): ToolOutcome {
  const name = str(input.name).slice(0, 120);
  if (!name) return { kind: 'error', message: 'A project needs a name.' };
  const startDate = str(input.start_date);
  const endDate = str(input.end_date);
  if (!validDate(startDate) || !validDate(endDate)) return { kind: 'error', message: 'Dates must be YYYY-MM-DD or "".' };
  const goal: Goal = {
    id: crypto.randomUUID(),
    name,
    color: 'bg-purple-500',
    categoryId: validCategory(str(input.category_id)),
    description: str(input.description).slice(0, 1000) || undefined,
    startDate: startDate || undefined,
    endDate: endDate || undefined,
  };
  store().addGoal(goal);
  const dates = startDate || endDate ? [`${dayLabel(startDate) || '?'} – ${dayLabel(endDate) || '?'}`] : undefined;
  return {
    kind: 'done',
    applied: {
      summary: `Created project “${name}”`,
      details: dates,
      resultText: `Created project [${goal.id}] "${name}".`,
      undo: () => store().deleteGoal(goal.id),
    },
  };
}

function updateProject(input: Record<string, unknown>): ToolOutcome {
  const goal = findGoal(str(input.project_id));
  if (!goal) return { kind: 'error', message: `No project has the id ${str(input.project_id)}.` };
  const next: Goal = { ...goal };
  if (has(input, 'name') && str(input.name) && str(input.name) !== goal.name) {
    if (role(goal.id) === 'member') return { kind: 'error', message: 'Only the owner of a shared project can rename it.' };
    next.name = str(input.name).slice(0, 120);
  }
  if (has(input, 'description')) next.description = str(input.description).slice(0, 1000) || undefined;
  if (has(input, 'owner')) next.owner = str(input.owner).slice(0, 120) || undefined;
  for (const [key, field] of [['start_date', 'startDate'], ['end_date', 'endDate']] as const) {
    if (has(input, key)) {
      const value = str(input[key]);
      if (!validDate(value)) return { kind: 'error', message: `"${value}" is not a valid date.` };
      next[field] = value || undefined;
    }
  }
  const prev = { ...goal };
  const summary = `Updated project “${next.name}”`;
  return maybeConfirm(isShared(goal.id), summary, undefined, () => {
    store().updateGoal(next);
    return {
      summary,
      resultText: `Updated project [${goal.id}].`,
      undo: () => {
        if (findGoal(prev.id)) store().updateGoal(prev);
      },
    };
  });
}

function planProject(input: Record<string, unknown>, plan: PlanResult | undefined): ToolOutcome {
  if (!plan) return { kind: 'error', message: 'No plan came back. Please try again.' };
  if ('error' in plan) return { kind: 'error', message: plan.error };

  const existingId = str(input.existing_project_id);
  const existing = existingId ? findGoal(existingId) : undefined;
  if (existingId && !existing) return { kind: 'error', message: `No project has the id ${existingId}.` };

  const goal: Goal = existing
    ? {
        ...existing,
        description: existing.description || plan.description || undefined,
        startDate: existing.startDate || plan.start_date || undefined,
        endDate: existing.endDate || plan.end_date || undefined,
      }
    : {
        id: crypto.randomUUID(),
        name: plan.name,
        color: 'bg-purple-500',
        categoryId: validCategory(str(input.category_id)),
        description: plan.description || undefined,
        startDate: plan.start_date || undefined,
        endDate: plan.end_date || undefined,
      };
  const tasks: Task[] = plan.tasks.map((t) => {
    const startSlot = timeToSlot(t.start_time) ?? 18;
    return {
      id: crypto.randomUUID(),
      title: t.title,
      date: t.date,
      startSlot,
      durationSlots: Math.min(minutesToSlots(t.duration_minutes), 48 - startSlot),
      categoryId: goal.categoryId ?? '',
      goalId: goal.id,
      cost: null,
      completed: false,
      customFields: [],
      notes: t.notes,
    };
  });

  const range = `${dayLabel(plan.start_date)} – ${dayLabel(plan.end_date)}`;
  const summary = existing
    ? `Added ${tasks.length} tasks to “${existing.name}”`
    : `Created project “${goal.name}” with ${tasks.length} tasks`;
  const details = [range, ...tasks.map((t) => `${whenLabel(t.date, t.startSlot, t.durationSlots)} — ${t.title}`)];

  return maybeConfirm(isShared(existing?.id), summary, details, () => {
    const prev = existing ? { ...existing } : null;
    if (existing) store().updateGoal(goal);
    else store().addGoal(goal);
    for (const t of tasks) store().addTask(t);
    return {
      summary,
      details,
      resultText:
        `${existing ? `Added to project [${goal.id}]` : `Created project [${goal.id}] "${goal.name}"`} ` +
        `with ${tasks.length} tasks from ${plan.start_date} to ${plan.end_date}: ` +
        tasks.map((t) => `"${t.title}" ${t.date}`).join('; '),
      undo: () => {
        for (const t of tasks) if (findTask(t.id)) store().deleteTask(t.id);
        if (prev) {
          if (findGoal(prev.id)) store().updateGoal(prev);
        } else {
          store().deleteGoal(goal.id);
        }
      },
    };
  });
}

export function runTool(name: string, rawInput: unknown, plan?: PlanResult): ToolOutcome {
  const input = (rawInput && typeof rawInput === 'object' ? rawInput : {}) as Record<string, unknown>;
  try {
    switch (name) {
      case 'add_task': return addTask(input);
      case 'update_task': return updateTask(input);
      case 'complete_task': return completeTask(input);
      case 'create_project': return createProject(input);
      case 'update_project': return updateProject(input);
      case 'plan_project': return planProject(input, plan);
      case 'search_tasks': return { kind: 'info', resultText: searchTasks(str(input.query)) };
      default: return { kind: 'error', message: `Unknown tool ${name}.` };
    }
  } catch (err) {
    return { kind: 'error', message: err instanceof Error ? err.message : 'That change failed.' };
  }
}
