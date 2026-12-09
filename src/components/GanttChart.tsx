import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import type { Goal, Task } from '../types';

export interface GanttRow {
  goal: Goal;
  tasks: Task[];
  // The project this one waits for, if any
  dependsOn: Goal | null;
}

interface GanttChartProps {
  rows: GanttRow[];
  toHex: (color: string) => string;
}

const DAY_W = 28;
const ROW_H = 44;
const LABEL_W = 180;
const HEADER_H = 40;
const BAR_H = 18;

interface Span {
  start: Date;
  end: Date;
  pct: number;
}

// A project's bar runs from its own start date to its end date; the share done comes from its tasks
function projectSpan(goal: Goal, tasks: Task[]): Span | null {
  if (!goal.startDate || !goal.endDate || goal.endDate < goal.startDate) return null;
  const done = tasks.filter((t) => t.completed).length;
  return {
    start: parseISO(goal.startDate),
    end: parseISO(goal.endDate),
    pct: tasks.length ? Math.round((done / tasks.length) * 100) : 0,
  };
}

export function GanttChart({ rows, toHex }: GanttChartProps) {
  const spans = rows.map((r) => projectSpan(r.goal, r.tasks));
  const known = spans.filter((s): s is Span => s !== null);

  if (rows.length === 0) {
    return (
      <div className="text-center py-12 text-slate-400">
        <div className="text-3xl mb-2">🗂</div>
        <div className="text-sm">No projects yet.</div>
      </div>
    );
  }

  if (known.length === 0) {
    return (
      <div className="text-center py-12 text-slate-400">
        <div className="text-3xl mb-2">📅</div>
        <div className="text-sm">No project dates to plot yet.</div>
        <div className="text-xs mt-1">Set a start and end date on your projects (✎ on the Projects tab) to see them here.</div>
      </div>
    );
  }

  const today = parseISO(format(new Date(), 'yyyy-MM-dd'));
  const minStart = known.reduce((m, s) => (s.start < m ? s.start : m), known[0].start);
  const maxEnd = known.reduce((m, s) => (s.end > m ? s.end : m), known[0].end);
  // One day of padding either side
  const rangeStart = addDays(minStart, -1);
  const rangeEnd = addDays(maxEnd, 1);
  const dayCount = differenceInCalendarDays(rangeEnd, rangeStart) + 1;
  const days = Array.from({ length: dayCount }, (_, i) => addDays(rangeStart, i));
  const chartW = dayCount * DAY_W;
  const chartH = rows.length * ROW_H;

  const xOf = (d: Date) => differenceInCalendarDays(d, rangeStart) * DAY_W;
  const todayX = today >= rangeStart && today <= rangeEnd ? xOf(today) + DAY_W / 2 : null;

  const indexById = new Map(rows.map((r, i) => [r.goal.id, i]));

  // Arrows from the end of a dependency's bar to the start of the dependent's bar
  const arrows = rows.flatMap((r, i) => {
    if (!r.dependsOn) return [];
    const j = indexById.get(r.dependsOn.id);
    if (j === undefined) return [];
    const from = spans[j];
    const to = spans[i];
    if (!from || !to) return [];
    const x1 = xOf(from.end) + DAY_W;
    const y1 = j * ROW_H + ROW_H / 2;
    const x2 = xOf(to.start);
    const y2 = i * ROW_H + ROW_H / 2;
    const conflict = to.start <= from.end;
    return [{ key: r.goal.id, x1, y1, x2, y2, conflict }];
  });

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="flex">
        {/* Project names */}
        <div className="flex-shrink-0 border-r border-slate-200" style={{ width: LABEL_W }}>
          <div className="border-b border-slate-200 px-3 flex items-end pb-1.5 text-xs font-semibold text-slate-500" style={{ height: HEADER_H }}>
            Project
          </div>
          {rows.map((r, i) => {
            const span = spans[i];
            const conflict = arrows.find((a) => a.key === r.goal.id)?.conflict;
            return (
              <div key={r.goal.id} className="px-3 flex flex-col justify-center border-b border-slate-50" style={{ height: ROW_H }}>
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[10px] text-slate-400 w-3 flex-shrink-0">{i + 1}</span>
                  <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: toHex(r.goal.color) }} />
                  <span className="text-xs font-medium text-slate-700 truncate">{r.goal.name}</span>
                </div>
                <div className={`text-[10px] pl-[18px] truncate ${conflict ? 'text-red-500' : 'text-slate-400'}`}>
                  {!span
                    ? 'No dates set'
                    : conflict
                    ? `Starts before ${r.dependsOn?.name} ends`
                    : `${format(span.start, 'MMM d')} – ${format(span.end, 'MMM d')} · ${span.pct}%`}
                </div>
              </div>
            );
          })}
        </div>

        {/* Timeline */}
        <div className="flex-1 overflow-x-auto">
          <div className="relative" style={{ width: chartW }}>
            {/* Day header */}
            <div className="flex border-b border-slate-200" style={{ height: HEADER_H }}>
              {days.map((d, i) => {
                const showMonth = i === 0 || d.getDate() === 1;
                const weekend = d.getDay() === 0 || d.getDay() === 6;
                return (
                  <div
                    key={i}
                    className={`flex-shrink-0 flex flex-col items-center justify-end pb-1 text-[10px] ${weekend ? 'text-slate-300' : 'text-slate-500'}`}
                    style={{ width: DAY_W }}
                  >
                    <span className="h-3 font-semibold text-slate-600 whitespace-nowrap">{showMonth ? format(d, 'MMM') : ''}</span>
                    <span>{d.getDate()}</span>
                  </div>
                );
              })}
            </div>

            {/* Rows */}
            <div className="relative" style={{ height: chartH }}>
              {/* Weekend shading */}
              {days.map((d, i) =>
                d.getDay() === 0 || d.getDay() === 6 ? (
                  <div key={i} className="absolute top-0 bottom-0 bg-slate-50" style={{ left: i * DAY_W, width: DAY_W }} />
                ) : null
              )}
              {rows.map((r, i) => (
                <div key={r.goal.id} className="absolute left-0 right-0 border-b border-slate-50" style={{ top: i * ROW_H, height: ROW_H }} />
              ))}

              {/* Today */}
              {todayX !== null && (
                <div className="absolute top-0 bottom-0 w-px bg-purple-400" style={{ left: todayX }} title="Today" />
              )}

              {/* Bars */}
              {rows.map((r, i) => {
                const span = spans[i];
                if (!span) return null;
                const left = xOf(span.start);
                const width = (differenceInCalendarDays(span.end, span.start) + 1) * DAY_W;
                const color = toHex(r.goal.color);
                return (
                  <div
                    key={r.goal.id}
                    className="absolute rounded-md overflow-hidden"
                    style={{ left: left + 2, width: width - 4, top: i * ROW_H + (ROW_H - BAR_H) / 2, height: BAR_H, backgroundColor: color + '40' }}
                    title={`${r.goal.name}: ${format(span.start, 'MMM d')} – ${format(span.end, 'MMM d')}, ${span.pct}% done`}
                  >
                    <div className="h-full" style={{ width: `${span.pct}%`, backgroundColor: color }} />
                  </div>
                );
              })}

              {/* Dependency arrows */}
              <svg className="absolute inset-0 pointer-events-none" width={chartW} height={chartH} aria-hidden="true">
                <defs>
                  <marker id="gantt-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
                    <path d="M0 0 L8 4 L0 8 z" fill="#94a3b8" />
                  </marker>
                  <marker id="gantt-arrow-red" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
                    <path d="M0 0 L8 4 L0 8 z" fill="#ef4444" />
                  </marker>
                </defs>
                {arrows.map((a) => {
                  const d = `M ${a.x1} ${a.y1} H ${a.x1 + 6} V ${a.y2} H ${a.x2}`;
                  return (
                    <path
                      key={a.key}
                      d={d}
                      fill="none"
                      stroke={a.conflict ? '#ef4444' : '#94a3b8'}
                      strokeWidth="1.5"
                      strokeDasharray={a.conflict ? '4 3' : undefined}
                      markerEnd={`url(#${a.conflict ? 'gantt-arrow-red' : 'gantt-arrow'})`}
                    />
                  );
                })}
              </svg>
            </div>
          </div>
        </div>
      </div>
      <div className="px-4 py-2 border-t border-slate-100 text-[11px] text-slate-400 flex flex-wrap gap-x-4 gap-y-1">
        <span>Bars run from each project's start date to its end date; the solid part is the share of its tasks done.</span>
        <span className="text-red-400">Red arrow: starts before the project it waits on has finished.</span>
      </div>
    </div>
  );
}
