import { addDays, format, subDays } from 'date-fns';
import { useStore } from '../store/useStore';
import { useSharedStore, SHARED_CATEGORY } from '../sharing/sharedStore';
import type { Task } from '../types';

const MAX_TASKS = 150;

export const slotToTime = (slot: number) =>
  `${String(Math.floor(slot / 2)).padStart(2, '0')}:${slot % 2 ? '30' : '00'}`;

function taskLine(t: Task, projectName: (id: string) => string) {
  const when = t.date
    ? `${t.date} ${slotToTime(t.startSlot)}-${slotToTime(t.startSlot + t.durationSlots)}`
    : 'no date';
  const project = t.goalId ? ` | project: ${projectName(t.goalId)}` : '';
  const done = t.completed ? ' | done' : '';
  return `- [${t.id}] ${t.title} | ${when}${project}${done}`;
}

function projectNamer() {
  const goals = useStore.getState().goals;
  return (id: string) => goals.find((g) => g.id === id)?.name ?? 'unknown';
}

// The snapshot of the person's data that goes with each assistant request.
export function buildContext(): string {
  const { categories, goals, tasks } = useStore.getState();
  const shared = useSharedStore.getState().projects;
  const now = new Date();
  const today = format(now, 'yyyy-MM-dd');
  const from = format(subDays(now, 7), 'yyyy-MM-dd');
  const to = format(addDays(now, 60), 'yyyy-MM-dd');
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const categoryName = (id?: string) =>
    id === SHARED_CATEGORY ? 'shared with you' : categories.find((c) => c.id === id)?.name ?? 'none';
  const projectName = projectNamer();

  const lines: string[] = [];
  lines.push(`Today is ${format(now, 'EEEE, yyyy-MM-dd')}. The time is ${format(now, 'HH:mm')} (${tz}).`);

  lines.push('', 'Categories:');
  for (const c of categories) lines.push(`- [${c.id}] ${c.name}`);
  if (categories.length === 0) lines.push('- (none)');

  lines.push('', 'Projects:');
  for (const g of goals) {
    const dates = g.startDate || g.endDate ? ` | ${g.startDate || '?'} to ${g.endDate || '?'}` : '';
    const s = shared[g.id];
    const sharing = s ? (s.role === 'owner' ? ' | shared with others' : ` | shared with you by ${s.ownerName}`) : '';
    lines.push(`- [${g.id}] ${g.name} | category: ${categoryName(g.categoryId)}${dates}${sharing}`);
  }
  if (goals.length === 0) lines.push('- (none)');

  const relevant = tasks
    .filter((t) => (t.date === '' ? !t.completed : t.date >= from && t.date <= to && (!t.completed || t.date >= today)))
    .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.startSlot - b.startSlot);
  lines.push('', `Tasks from ${from} to ${to}, plus open tasks with no date:`);
  for (const t of relevant.slice(0, MAX_TASKS)) lines.push(taskLine(t, projectName));
  if (relevant.length === 0) lines.push('- (none)');
  if (relevant.length > MAX_TASKS) lines.push(`(${relevant.length - MAX_TASKS} more not listed: use search_tasks)`);

  return lines.join('\n');
}

export function searchTasks(query: string): string {
  const q = query.trim().toLowerCase();
  if (!q) return 'Empty search.';
  const { tasks } = useStore.getState();
  const projectName = projectNamer();
  const hits = tasks.filter((t) =>
    [t.title, t.notes, t.goalId ? projectName(t.goalId) : ''].some((s) => s?.toLowerCase().includes(q)),
  );
  if (hits.length === 0) return `No tasks match "${query}".`;
  const shown = hits.slice(0, 25).map((t) => taskLine(t, projectName));
  return shown.join('\n') + (hits.length > 25 ? `\n(${hits.length - 25} more)` : '');
}
