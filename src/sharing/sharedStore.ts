import { create } from 'zustand'

// Which projects are shared, and this person's role in each. The projects' goals and
// tasks themselves live in the main store (useStore) alongside personal ones.

export interface SharedMember {
  email: string
  pending: boolean // invited, no account yet
}

export interface SharedProjectMeta {
  id: string
  role: 'owner' | 'member'
  ownerName: string
  members: SharedMember[]
}

interface SharedState {
  loaded: boolean
  projects: Record<string, SharedProjectMeta>
}

export const useSharedStore = create<SharedState>()(() => ({ loaded: false, projects: {} }))

// Projects shared with this person sit under this pseudo-category, not one of their own
export const SHARED_CATEGORY = '__shared__'

export const sharedProjectIds = () => new Set(Object.keys(useSharedStore.getState().projects))

export const memberProjectIds = () =>
  new Set(Object.values(useSharedStore.getState().projects).filter((p) => p.role === 'member').map((p) => p.id))
