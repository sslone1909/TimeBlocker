import { useState, useMemo } from 'react';
import { format, parseISO } from 'date-fns';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { useStore } from '../store/useStore';
import { TaskModal } from './TaskModal';
import { GanttChart } from './GanttChart';
import { checkCanAddProject } from '../billing/plan';
import { ShareDialog } from '../sharing/ShareDialog';
import { useSharedStore } from '../sharing/sharedStore';
import { deleteSharedProject } from '../sharing/sharingApi';
import { ProjectDetailsFields } from './ProjectDetailsFields';
import { emptyProjectDetails, detailsError, type ProjectDetails } from './projectDetails';
import type { Goal, Task } from '../types';

const TAILWIND_TO_HEX: Record<string, string> = {
  'bg-purple-500': '#a855f7', 'bg-blue-500': '#3b82f6', 'bg-green-500': '#22c55e',
  'bg-yellow-500': '#eab308', 'bg-red-500': '#ef4444', 'bg-pink-500': '#ec4899',
  'bg-indigo-500': '#6366f1', 'bg-orange-500': '#f97316',
};

function toHex(color: string) { return TAILWIND_TO_HEX[color] ?? '#a855f7'; }

// Trim the form's text and drop empty fields so they aren't saved as ''
function cleanDetails(d: ProjectDetails) {
  return {
    description: d.description.trim() || undefined,
    owner: d.owner.trim() || undefined,
    startDate: d.startDate || undefined,
    endDate: d.endDate || undefined,
  };
}

function formatRange(start?: string, end?: string): string | null {
  if (start && end) return `${format(parseISO(start), 'MMM d')} – ${format(parseISO(end), 'MMM d, yyyy')}`;
  if (start) return `Starts ${format(parseISO(start), 'MMM d, yyyy')}`;
  if (end) return `Due ${format(parseISO(end), 'MMM d, yyyy')}`;
  return null;
}

interface CategoryPageProps {
  categoryId: string;
}

export function CategoryPage({ categoryId }: CategoryPageProps) {
  const { categories, goals, tasks, toggleTask, toggleSignal, addGoal, updateGoal, deleteGoal, reorderGoals } = useStore();
  const category = categories.find((c) => c.id === categoryId);

  const [expandedGoals, setExpandedGoals] = useState<Record<string, boolean>>({});
  const [activeTab, setActiveTab] = useState<'projects' | 'analytics' | 'gantt'>('projects');
  const [dragGoalId, setDragGoalId] = useState<string | null>(null);
  const [dragOverGoalId, setDragOverGoalId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [newTaskDefaults, setNewTaskDefaults] = useState<{ categoryId?: string; goalId?: string } | null>(null);
  // Kept stable so the task form doesn't reset while it's open
  const newTaskSlot = useMemo(() => ({ date: format(new Date(), 'yyyy-MM-dd'), startSlot: 18 }), []);
  const [showAddProject, setShowAddProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectColor, setNewProjectColor] = useState('bg-purple-500');
  const [newProjectDetails, setNewProjectDetails] = useState<ProjectDetails>(emptyProjectDetails);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('bg-purple-500');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editDependsOnPrevious, setEditDependsOnPrevious] = useState(true);
  const [editDetails, setEditDetails] = useState<ProjectDetails>(emptyProjectDetails);
  const [sharingGoal, setSharingGoal] = useState<Goal | null>(null);
  const sharedProjects = useSharedStore((s) => s.projects);

  const isUnassigned = categoryId === '__unassigned__';
  const displayName = isUnassigned ? 'Unassigned Projects' : category?.name;
  const displayColor = isUnassigned ? '#94a3b8' : (category ? TAILWIND_TO_HEX[category.color] ?? '#a855f7' : '#a855f7');

  if (!isUnassigned && !category) return <div className="flex-1 flex items-center justify-center text-slate-400">Category not found.</div>;

  const catTasks = isUnassigned ? [] : tasks.filter((t) => t.categoryId === categoryId);
  const activeSignalCount = tasks.filter((t) => t.signal && !t.completed).length;

  // Unassigned tab shows all goals with no categoryId; normal tabs show goals tagged to this category
  const categoryGoals = isUnassigned
    ? goals.filter((g) => !g.categoryId || g.categoryId === '__unassigned__') // older projects were saved with this placeholder
    : goals.filter((g) => g.categoryId === categoryId);

  // A project is completed once it has tasks and all of them are done
  const isProjectDone = (ts: Task[]) => ts.length > 0 && ts.every((t) => t.completed);

  const goalGroups = categoryGoals.map((goal, i) => {
    const gt = catTasks.filter((t) => t.goalId === goal.id);
    const dependsOn = i > 0 && goal.dependsOnPrevious !== false ? categoryGoals[i - 1] : null;
    const dependsOnDone = dependsOn ? isProjectDone(catTasks.filter((t) => t.goalId === dependsOn.id)) : true;
    return { goal, tasks: gt, dependsOn, blocked: !dependsOnDone };
  });

  // Move a project to another project's place in the order
  const moveGoal = (goalId: string, toIndex: number) => {
    const ids = categoryGoals.map((g) => g.id);
    const from = ids.indexOf(goalId);
    if (from === -1 || toIndex < 0 || toIndex >= ids.length || from === toIndex) return;
    ids.splice(from, 1);
    ids.splice(toIndex, 0, goalId);
    reorderGoals(ids);
  };

  const unassignedTasks = catTasks.filter((t) => !t.goalId || !categoryGoals.find((g) => g.id === t.goalId));

  const openEdit = (goal: Goal) => {
    setEditingGoalId(goal.id);
    setEditName(goal.name);
    setEditColor(goal.color);
    setEditCategoryId(goal.categoryId && goal.categoryId !== '__unassigned__' ? goal.categoryId : (isUnassigned ? '' : categoryId));
    setEditDependsOnPrevious(goal.dependsOnPrevious !== false);
    setEditDetails({
      description: goal.description ?? '',
      owner: goal.owner ?? '',
      startDate: goal.startDate ?? '',
      endDate: goal.endDate ?? '',
    });
  };

  const handleSaveEdit = () => {
    if (!editingGoalId || !editName.trim() || detailsError(editDetails)) return;
    const existing = goals.find((g) => g.id === editingGoalId);
    // Moving a project to another category counts against that category's limit
    if ((existing?.categoryId || '') !== (editCategoryId || '') && !checkCanAddProject(goals, editCategoryId, editingGoalId)) return;
    updateGoal({
      ...existing,
      id: editingGoalId,
      name: editName.trim(),
      color: editColor,
      categoryId: editCategoryId || undefined,
      dependsOnPrevious: editDependsOnPrevious,
      ...cleanDetails(editDetails),
    });
    setEditingGoalId(null);
  };

  // A shared project is deleted for everyone; the owner keeps its tasks, unassigned
  const handleDeleteProject = async (goal: Goal) => {
    const shared = sharedProjects[goal.id];
    if (shared) {
      const who = shared.members.length === 1 ? '1 other person' : `${shared.members.length} other people`;
      if (!window.confirm(`"${goal.name}" is shared with ${who}. Deleting it removes it for everyone. Your copy of its tasks stays, without a project. Delete it?`)) return;
      try {
        await deleteSharedProject(goal.id);
      } catch (err) {
        window.alert(err instanceof Error ? err.message : 'Could not delete the shared project. Please try again.');
        return;
      }
    }
    deleteGoal(goal.id);
    setEditingGoalId(null);
  };

  const toggleGoal = (id: string) =>
    setExpandedGoals((prev) => ({ ...prev, [id]: !prev[id] }));

  // goalId: the project to add to; '' for no project. The category comes from the
  // project if it has one, otherwise from this page.
  const handleAddTask = (goalId: string = '') => {
    const goal = goals.find((g) => g.id === goalId);
    const pageCategory = isUnassigned ? undefined : categoryId;
    setEditingTask(null);
    setNewTaskDefaults({ categoryId: goal?.categoryId || pageCategory, goalId });
    setModalOpen(true);
  };

  const handleEditTask = (task: Task) => {
    setEditingTask(task);
    setModalOpen(true);
  };

  const handleAddProject = () => {
    if (!newProjectName.trim() || detailsError(newProjectDetails)) return;
    // Projects on the Unassigned page have no category
    const newCategoryId = isUnassigned ? undefined : categoryId;
    if (!checkCanAddProject(goals, newCategoryId)) return;
    addGoal({
      id: crypto.randomUUID(),
      name: newProjectName.trim(),
      color: newProjectColor,
      categoryId: newCategoryId,
      ...cleanDetails(newProjectDetails),
    });
    setNewProjectName('');
    setNewProjectColor('bg-purple-500');
    setNewProjectDetails(emptyProjectDetails);
    setShowAddProject(false);
  };

  const chartTaskData = [
    ...goalGroups.map(({ goal, tasks: gt }) => ({
      name: goal.name.length > 8 ? goal.name.slice(0, 8) + '…' : goal.name,
      count: gt.length,
      color: toHex(goal.color),
    })),
    ...(unassignedTasks.length > 0 ? [{ name: 'Unassigned', count: unassignedTasks.length, color: '#94a3b8' }] : []),
  ];

  const chartHoursData = [
    ...goalGroups.map(({ goal, tasks: gt }) => ({
      name: goal.name.length > 8 ? goal.name.slice(0, 8) + '…' : goal.name,
      hours: Math.round(gt.reduce((s, t) => s + t.durationSlots * 30, 0) / 60 * 10) / 10,
      color: toHex(goal.color),
    })),
    ...(unassignedTasks.length > 0 ? [{
      name: 'Unassigned',
      hours: Math.round(unassignedTasks.reduce((s, t) => s + t.durationSlots * 30, 0) / 60 * 10) / 10,
      color: '#94a3b8',
    }] : []),
  ];

  function TaskRow({ task }: { task: Task }) {
    const durationMins = task.durationSlots * 30;
    const durationLabel = durationMins >= 60 ? `${durationMins / 60}h` : `${durationMins}m`;
    const canSignal = task.completed || activeSignalCount < 3;

    return (
      <div className={`flex items-center gap-3 px-4 py-2.5 border-b border-slate-50 hover:bg-slate-50 group ${task.completed ? 'opacity-60' : ''}`}>
        <button
          onClick={() => toggleTask(task.id)}
          className={`w-4 h-4 rounded border flex-shrink-0 flex items-center justify-center transition-colors cursor-pointer ${
            task.completed ? 'bg-purple-600 border-purple-600 text-white' : 'border-slate-300 hover:border-purple-400'
          }`}
        >
          {task.completed && (
            <svg className="w-2.5 h-2.5" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
            </svg>
          )}
        </button>

        <div
          className={`flex-1 text-sm cursor-pointer ${task.completed ? 'line-through text-slate-400' : 'text-slate-700'}`}
          onClick={() => handleEditTask(task)}
        >
          {task.title}
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-400 flex-shrink-0">
          {task.date !== '' && <span>{durationLabel}</span>}
          {task.cost != null && <span className="text-green-600">${task.cost}</span>}
          <span>{task.date ? format(parseISO(task.date), 'MMM d') : 'No date'}</span>
        </div>

        <button
          onClick={() => canSignal && toggleSignal(task.id)}
          className={`flex-shrink-0 text-sm transition-colors cursor-pointer ${
            task.signal ? 'text-purple-500' : canSignal ? 'text-slate-200 hover:text-purple-400' : 'text-slate-100 cursor-not-allowed'
          }`}
          title={task.signal ? 'Remove from Signal' : canSignal ? 'Mark as Signal' : 'Signal limit reached'}
        >
          ⚡
        </button>
      </div>
    );
  }


  return (
    <div className="flex-1 overflow-y-auto bg-slate-50">
      <div className="max-w-4xl mx-auto px-6 py-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="w-4 h-4 rounded-full" style={{ backgroundColor: displayColor }} />
            <h1 className="text-2xl font-bold text-slate-800">{displayName}</h1>
            <span className="text-sm text-slate-400 bg-white border border-slate-200 px-2.5 py-1 rounded-full">
              {catTasks.length} tasks
            </span>
          </div>
          <button
            onClick={() => handleAddTask()}
            className="flex items-center gap-1 bg-purple-600 text-white text-sm font-medium px-3 py-1.5 rounded-md hover:bg-purple-700 transition-colors cursor-pointer"
          >
            + Add Task
          </button>
        </div>

        {/* Tabs: Projects | Analytics */}
        <div className="flex items-center justify-between mb-4 border-b border-slate-200">
          <div className="flex gap-1" role="tablist">
            {(['projects', 'analytics', 'gantt'] as const).map((tab) => (
              <button
                key={tab}
                role="tab"
                aria-selected={activeTab === tab}
                onClick={() => setActiveTab(tab)}
                className={`px-3 py-2 -mb-px text-sm font-semibold uppercase tracking-wide border-b-2 transition-colors cursor-pointer ${
                  activeTab === tab
                    ? 'text-purple-600 border-purple-600'
                    : 'text-slate-400 border-transparent hover:text-slate-600'
                }`}
              >
                {tab === 'projects' ? 'Projects' : tab === 'analytics' ? 'Analytics' : 'Gantt'}
              </button>
            ))}
          </div>
          {activeTab === 'projects' && (
            <button
              onClick={() => setShowAddProject(!showAddProject)}
              className="mb-1.5 flex items-center gap-1 text-sm font-medium text-purple-600 hover:text-purple-700 bg-purple-50 hover:bg-purple-100 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
            >
              + Add Project
            </button>
          )}
        </div>

        {/* Projects tab */}
        {activeTab === 'projects' && (
        <section className="mb-8">

          {/* Add project inline form */}
          {showAddProject && (
            <div className="bg-white border border-purple-200 rounded-xl p-4 mb-4 space-y-3">
              <p className="text-sm font-semibold text-slate-700">New Project</p>
              <input
                type="text"
                placeholder="Project name"
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddProject()}
                autoFocus
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
              />
              <div>
                <p className="text-xs text-slate-500 mb-2">Color</p>
                <div className="flex gap-2 flex-wrap">
                  {Object.entries(TAILWIND_TO_HEX).map(([cls, hex]) => (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => setNewProjectColor(cls)}
                      className="w-7 h-7 rounded-full cursor-pointer border-2 transition-all"
                      style={{ backgroundColor: hex, borderColor: newProjectColor === cls ? '#1e293b' : 'transparent' }}
                    />
                  ))}
                </div>
              </div>
              <ProjectDetailsFields value={newProjectDetails} onChange={setNewProjectDetails} />
              <div className="flex gap-2">
                <button onClick={handleAddProject} disabled={!newProjectName.trim() || !!detailsError(newProjectDetails)} className="flex-1 py-2 bg-purple-600 text-white text-sm font-medium rounded-lg hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer">Add Project</button>
                <button onClick={() => { setShowAddProject(false); setNewProjectDetails(emptyProjectDetails); }} className="flex-1 py-2 bg-slate-100 text-slate-600 text-sm rounded-lg hover:bg-slate-200 cursor-pointer">Cancel</button>
              </div>
            </div>
          )}

          {/* Responsive project card grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {goalGroups.map(({ goal, tasks: gt, dependsOn, blocked }, index) => {
              const completed = gt.filter((t) => t.completed).length;
              const pct = gt.length > 0 ? Math.round((completed / gt.length) * 100) : 0;
              const isOpen = expandedGoals[goal.id] !== false;
              const isEditing = editingGoalId === goal.id;
              return (
                <div
                  key={goal.id}
                  data-project-card
                  onDragOver={(e) => {
                    if (!dragGoalId) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverGoalId !== goal.id) setDragOverGoalId(goal.id);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragGoalId) moveGoal(dragGoalId, index);
                    setDragGoalId(null);
                    setDragOverGoalId(null);
                  }}
                  className={`bg-white border rounded-xl overflow-hidden flex flex-col transition-all ${
                    dragOverGoalId === goal.id && dragGoalId !== goal.id
                      ? 'border-purple-400 ring-2 ring-purple-200'
                      : 'border-slate-200'
                  } ${dragGoalId === goal.id ? 'opacity-50' : ''}`}
                >
                  {/* Inline edit form */}
                  {isEditing ? (
                    <div className="px-4 py-4 space-y-3 border-b border-slate-100">
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleSaveEdit()}
                        autoFocus
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
                      />
                      <div>
                        <p className="text-xs text-slate-500 mb-1.5">Color</p>
                        <div className="flex gap-1.5 flex-wrap">
                          {Object.entries(TAILWIND_TO_HEX).map(([cls, hex]) => (
                            <button key={cls} type="button" onClick={() => setEditColor(cls)}
                              className="w-6 h-6 rounded-full cursor-pointer border-2 transition-all"
                              style={{ backgroundColor: hex, borderColor: editColor === cls ? '#1e293b' : 'transparent' }}
                            />
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500 mb-1.5">Category</p>
                        <select
                          value={editCategoryId}
                          onChange={(e) => setEditCategoryId(e.target.value)}
                          className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
                        >
                          <option value="">No category</option>
                          {categories.map((c) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                      </div>
                      <ProjectDetailsFields value={editDetails} onChange={setEditDetails} compact />
                      {index > 0 && (
                        <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editDependsOnPrevious}
                            onChange={(e) => setEditDependsOnPrevious(e.target.checked)}
                            className="w-3.5 h-3.5 accent-purple-600"
                          />
                          Wait for "{categoryGoals[index - 1].name}" to be completed first
                        </label>
                      )}
                      <div className="flex gap-2">
                        <button onClick={handleSaveEdit} disabled={!editName.trim() || !!detailsError(editDetails)} className="flex-1 py-1.5 bg-purple-600 text-white text-xs font-medium rounded-lg hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer">Save</button>
                        <button onClick={() => setEditingGoalId(null)} className="flex-1 py-1.5 bg-slate-100 text-slate-600 text-xs rounded-lg hover:bg-slate-200 cursor-pointer">Cancel</button>
                        <button onClick={() => handleDeleteProject(goal)} className="py-1.5 px-3 bg-red-50 text-red-500 text-xs rounded-lg hover:bg-red-100 cursor-pointer">Delete</button>
                      </div>
                    </div>
                  ) : (
                  /* Card header */
                  <div className="px-4 pt-4 pb-3 border-b border-slate-100">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {categoryGoals.length > 1 && (
                          <button
                            draggable
                            onDragStart={(e) => {
                              setDragGoalId(goal.id);
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', goal.id);
                              const card = e.currentTarget.closest('[data-project-card]');
                              if (card) e.dataTransfer.setDragImage(card, 24, 24);
                            }}
                            onDragEnd={() => { setDragGoalId(null); setDragOverGoalId(null); }}
                            onKeyDown={(e) => {
                              if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); moveGoal(goal.id, index - 1); }
                              if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); moveGoal(goal.id, index + 1); }
                            }}
                            className="flex-shrink-0 -ml-1 px-0.5 text-slate-300 hover:text-slate-500 cursor-grab active:cursor-grabbing text-sm leading-none"
                            title="Drag to reorder (or focus and use arrow keys)"
                            aria-label={`Reorder ${goal.name}, position ${index + 1} of ${categoryGoals.length}`}
                          >
                            ⠿
                          </button>
                        )}
                        <span className="flex-shrink-0 text-[10px] font-semibold text-slate-500 bg-slate-100 rounded px-1.5 py-0.5">{index + 1}</span>
                        <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: toHex(goal.color) }} />
                        <span className="text-sm font-semibold text-slate-800 truncate">{goal.name}</span>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0 ml-2">
                        <span className="text-xs text-slate-400">{completed}/{gt.length}</span>
                        {sharedProjects[goal.id]?.members.length ? (
                          <span className="text-[10px] font-medium text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded" title={sharedProjects[goal.id].members.map((m) => m.email).join(', ')}>
                            👥 {sharedProjects[goal.id].members.length}
                          </span>
                        ) : null}
                        <button onClick={() => setSharingGoal(goal)} className="text-purple-400 hover:text-purple-600 cursor-pointer leading-none" title="Share project" aria-label={`Share ${goal.name}`}>
                          <svg viewBox="0 0 16 16" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <circle cx="6" cy="5" r="2.25" /><path d="M2 13c0-2.2 1.8-3.5 4-3.5s4 1.3 4 3.5" /><path d="M12.5 5.5v4M10.5 7.5h4" />
                          </svg>
                        </button>
                        <button onClick={() => openEdit(goal)} className="text-purple-400 hover:text-purple-600 cursor-pointer text-base leading-none" title="Edit project">✎</button>
                      </div>
                    </div>
                    {goal.description && (
                      <p className="text-xs text-slate-500 mb-2 line-clamp-2 whitespace-pre-line" title={goal.description}>{goal.description}</p>
                    )}
                    {(goal.owner || goal.startDate || goal.endDate) && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500 mb-2">
                        {formatRange(goal.startDate, goal.endDate) && (
                          <span title="Project dates">📅 {formatRange(goal.startDate, goal.endDate)}</span>
                        )}
                        {goal.owner && <span title="Owner">👤 {goal.owner}</span>}
                      </div>
                    )}
                    <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                      <div className="h-1.5 rounded-full bg-purple-500 transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <p className="text-xs text-slate-400 mt-1">{pct}% complete</p>
                    {dependsOn && (
                      <p
                        className={`text-xs mt-1.5 truncate ${blocked ? 'text-amber-600' : 'text-green-600'}`}
                        title={blocked ? `"${dependsOn.name}" should be completed before this project` : `"${dependsOn.name}" is completed`}
                      >
                        {blocked ? `⏳ Waiting on ${dependsOn.name}` : `✓ After ${dependsOn.name}`}
                      </p>
                    )}
                  </div>
                  )}

                  {/* Task list (collapsible) */}
                  {isOpen && !isEditing && (
                    <div className="flex-1">
                      {gt.length === 0 ? (
                        <p className="px-4 py-3 text-xs text-slate-400">No tasks yet.</p>
                      ) : (
                        gt.map((t) => <TaskRow key={t.id} task={t} />)
                      )}
                    </div>
                  )}

                  {/* Card footer */}
                  {!isEditing && <div className="flex items-center justify-between px-3 py-2 bg-slate-50 border-t border-slate-100">
                    <button
                      onClick={() => handleAddTask(goal.id)}
                      className="text-xs text-purple-600 hover:text-purple-800 font-medium cursor-pointer"
                    >
                      + Add Task
                    </button>
                    <button
                      onClick={() => toggleGoal(goal.id)}
                      className="text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {isOpen ? '− Hide' : '+ Show'} tasks
                    </button>
                  </div>}
                </div>
              );
            })}

            {/* Unassigned card */}
            {unassignedTasks.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                <div className="px-4 pt-4 pb-3 border-b border-slate-100">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full flex-shrink-0 bg-slate-300" />
                      <span className="text-sm font-semibold text-slate-800">Unassigned</span>
                    </div>
                    <span className="text-xs text-slate-400">{unassignedTasks.filter(t => t.completed).length}/{unassignedTasks.length}</span>
                  </div>
                </div>
                {expandedGoals['__unassigned__'] !== false && (
                  <div className="flex-1">
                    {unassignedTasks.map((t) => <TaskRow key={t.id} task={t} />)}
                  </div>
                )}
                <div className="flex items-center justify-between px-3 py-2 bg-slate-50 border-t border-slate-100">
                  <button onClick={() => handleAddTask()} className="text-xs text-purple-600 hover:text-purple-800 font-medium cursor-pointer">+ Add Task</button>
                  <button onClick={() => toggleGoal('__unassigned__')} className="text-xs text-slate-400 hover:text-slate-600 cursor-pointer">
                    {expandedGoals['__unassigned__'] !== false ? '− Hide' : '+ Show'} tasks
                  </button>
                </div>
              </div>
            )}

            {/* Empty state if no goals at all */}
            {goalGroups.length === 0 && unassignedTasks.length === 0 && (
              <div className="col-span-full text-center py-12 text-slate-400">
                <div className="text-3xl mb-2">📋</div>
                <div className="text-sm">No projects yet.</div>
                <div className="text-xs mt-1">Click "Add Project" to create your first one.</div>
              </div>
            )}
          </div>
        </section>
        )}

        {/* Gantt tab */}
        {activeTab === 'gantt' && (
          <GanttChart
            rows={goalGroups.map(({ goal, tasks: gt, dependsOn }) => ({ goal, tasks: gt, dependsOn }))}
            toHex={toHex}
          />
        )}

        {/* Analytics tab */}
        {activeTab === 'analytics' && catTasks.length === 0 && (
          <div className="text-center py-12 text-slate-400">
            <div className="text-3xl mb-2">📊</div>
            <div className="text-sm">No tasks to chart yet.</div>
            <div className="text-xs mt-1">Add tasks to this category's projects to see analytics.</div>
          </div>
        )}
        {activeTab === 'analytics' && catTasks.length > 0 && (
          <section>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <h3 className="text-xs font-semibold text-slate-600 mb-3">Tasks per Project</h3>
                <div style={{ height: 180 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartTaskData} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                      <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} allowDecimals={false} />
                      <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }} />
                      <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                        {chartTaskData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <h3 className="text-xs font-semibold text-slate-600 mb-3">Hours per Project</h3>
                <div style={{ height: 180 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartHoursData} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                      <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} unit="h" />
                      <Tooltip formatter={(v) => [`${v}h`, 'Hours']} contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }} />
                      <Bar dataKey="hours" radius={[4, 4, 0, 0]}>
                        {chartHoursData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>

      {sharingGoal && <ShareDialog goal={sharingGoal} onClose={() => setSharingGoal(null)} />}

      {/* Task modal */}
      <TaskModal
        open={modalOpen}
        task={editingTask}
        prefilledSlot={editingTask ? null : newTaskSlot}
        defaults={editingTask ? null : newTaskDefaults}
        onClose={() => { setModalOpen(false); setEditingTask(null); }}
      />
    </div>
  );
}
