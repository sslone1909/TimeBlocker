import { create } from 'zustand';
import type { Category, Goal, Task, Habit } from '../types';
import { useSharedStore, sharedProjectIds, memberProjectIds } from '../sharing/sharedStore';

// The saved part of the store. It's kept in each person's account (see
// src/sync/useCloudSync.ts and api/data.ts), not in the browser.
export interface UserData {
  categories: Category[];
  goals: Goal[];
  tasks: Task[];
  habits: Habit[];
  // Ids of shared-project tasks this person marked as Signal (the mark is personal)
  sharedSignals?: string[];
}

interface StoreState {
  categories: Category[];
  goals: Goal[];
  tasks: Task[];
  habits: Habit[];
  sharedSignals: string[];
  addTask: (task: Task) => void;
  updateTask: (task: Task) => void;
  deleteTask: (id: string) => void;
  toggleTask: (id: string) => void;
  addCategory: (cat: Category) => void;
  updateCategory: (cat: Category) => void;
  addGoal: (goal: Goal) => void;
  updateGoal: (goal: Goal) => void;
  reorderGoals: (orderedIds: string[]) => void;
  deleteCategory: (id: string) => void;
  deleteGoal: (id: string) => void;
  toggleSignal: (id: string) => void;
  rolloverTasks: (today: string) => void;
  addHabit: (habit: Habit) => void;
  updateHabit: (habit: Habit) => void;
  deleteHabit: (id: string) => void;
  toggleHabitDate: (id: string, date: string) => void;
}

const defaultCategories: Category[] = [
  { id: 'cat-1', name: 'Family', color: 'bg-pink-500' },
  { id: 'cat-2', name: 'Business', color: 'bg-blue-500' },
  { id: 'cat-3', name: 'Health', color: 'bg-green-500' },
  { id: 'cat-4', name: 'Finance', color: 'bg-yellow-500' },
];

const defaultGoals: Goal[] = [
  { id: 'goal-1', name: 'Project A', color: 'bg-purple-500' },
  { id: 'goal-2', name: 'Project B', color: 'bg-indigo-500' },
];

export const emptyUserData = (): UserData & { sharedSignals: string[] } => ({
  categories: defaultCategories,
  goals: defaultGoals,
  tasks: [],
  habits: [],
  sharedSignals: [],
});

// The person's private data. Shared projects' tasks (and projects shared with them)
// are stored in the shared tables instead, so they're left out here.
export const pickUserData = (s: UserData): UserData => {
  const shared = sharedProjectIds();
  const memberOf = memberProjectIds();
  return {
    categories: s.categories,
    goals: s.goals.filter((g) => !memberOf.has(g.id)),
    tasks: s.tasks.filter((t) => !shared.has(t.goalId)),
    habits: s.habits,
    sharedSignals: useSharedStore.getState().loaded
      ? s.tasks.filter((t) => t.signal && shared.has(t.goalId)).map((t) => t.id)
      : s.sharedSignals ?? [],
  };
};

// Told about every task deleted by the person (used to delete shared tasks for everyone)
let taskDeleteListener: ((task: Task) => void) | null = null;
export const setTaskDeleteListener = (fn: ((task: Task) => void) | null) => { taskDeleteListener = fn; };

export const useStore = create<StoreState>()(
    (set) => ({
      ...emptyUserData(),

      addTask: (task) =>
        set((state) => ({ tasks: [...state.tasks, task] })),

      updateTask: (task) =>
        set((state) => ({
          tasks: state.tasks.map((t) => (t.id === task.id ? task : t)),
        })),

      deleteTask: (id) =>
        set((state) => {
          const task = state.tasks.find((t) => t.id === id);
          if (task) taskDeleteListener?.(task);
          return { tasks: state.tasks.filter((t) => t.id !== id) };
        }),

      toggleTask: (id) =>
        set((state) => ({
          tasks: state.tasks.map((t) =>
            t.id === id ? { ...t, completed: !t.completed } : t
          ),
        })),

      addCategory: (cat) =>
        set((state) => ({ categories: [...state.categories, cat] })),

      updateCategory: (cat) =>
        set((state) => ({
          categories: state.categories.map((c) => (c.id === cat.id ? cat : c)),
        })),

      addGoal: (goal) =>
        set((state) => ({ goals: [...state.goals, goal] })),

      updateGoal: (goal) =>
        set((state) => ({
          goals: state.goals.map((g) => (g.id === goal.id ? goal : g)),
        })),

      // Puts the given goals in this order, in the slots they already hold in the list
      reorderGoals: (orderedIds) =>
        set((state) => {
          const ids = new Set(orderedIds);
          const byId = new Map(state.goals.map((g) => [g.id, g]));
          let i = 0;
          return {
            goals: state.goals.map((g) => (ids.has(g.id) ? byId.get(orderedIds[i++]) ?? g : g)),
          };
        }),

      deleteCategory: (id) =>
        set((state) => ({
          categories: state.categories.filter((c) => c.id !== id),
          tasks: state.tasks.map((t) =>
            t.categoryId === id ? { ...t, categoryId: '' } : t
          ),
        })),

      deleteGoal: (id) =>
        set((state) => ({
          goals: state.goals.filter((g) => g.id !== id),
          tasks: state.tasks.map((t) =>
            t.goalId === id ? { ...t, goalId: '' } : t
          ),
        })),

      toggleSignal: (id) =>
        set((state) => {
          const task = state.tasks.find((t) => t.id === id);
          if (!task) return state;

          if (task.signal) {
            // Always allow turning off
            return { tasks: state.tasks.map((t) => t.id === id ? { ...t, signal: false } : t) };
          }

          // Turning on: completed tasks have no limit; incomplete tasks capped at 3
          if (!task.completed) {
            const activeSignalCount = state.tasks.filter((t) => t.signal && !t.completed).length;
            if (activeSignalCount >= 3) return state; // block — at limit
          }

          return { tasks: state.tasks.map((t) => t.id === id ? { ...t, signal: true } : t) };
        }),

      rolloverTasks: (today) =>
        set((state) => ({
          tasks: state.tasks.map((t) =>
            !t.completed && !t.recurring && t.date !== '' && t.date < today
              ? { ...t, date: today }
              : t
          ),
        })),

      addHabit: (habit) =>
        set((state) => ({ habits: [...state.habits, habit] })),

      updateHabit: (habit) =>
        set((state) => ({
          habits: state.habits.map((h) => (h.id === habit.id ? habit : h)),
        })),

      deleteHabit: (id) =>
        set((state) => ({ habits: state.habits.filter((h) => h.id !== id) })),

      toggleHabitDate: (id, date) =>
        set((state) => ({
          habits: state.habits.map((h) => {
            if (h.id !== id) return h;
            const already = h.completedDates.includes(date);
            return {
              ...h,
              completedDates: already
                ? h.completedDates.filter((d) => d !== date)
                : [...h.completedDates, date],
            };
          }),
        })),
    })
);
