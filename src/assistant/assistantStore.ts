import { create } from 'zustand';
import type Anthropic from '@anthropic-ai/sdk';
import { buildContext } from './context';
import { runTool, type PlanResult } from './actions';
import { openUpgrade } from '../billing/plan';

type GetToken = () => Promise<string | null>;

export type CardStatus = 'done' | 'pending' | 'skipped' | 'undone' | 'error';

export interface Card {
  id: string; // the tool call's id
  status: CardStatus;
  summary: string;
  details?: string[];
  resultText: string;
  undo?: () => void;
  apply?: () => { summary: string; details?: string[]; resultText: string; undo?: () => void };
}

export type Item =
  | { kind: 'user'; text: string }
  | { kind: 'assistant'; text: string }
  | { kind: 'card'; id: string }
  | { kind: 'error'; text: string };

export interface Usage { used: number; limit: number }

interface AssistantState {
  open: boolean;
  busy: boolean;
  items: Item[];
  cards: Record<string, Card>;
  history: Anthropic.MessageParam[];
  openToolUses: string[]; // tool calls whose results go with the next message
  usage: Usage | null;
}

// A conversation is kept whole (the API needs it unchanged), so long ones are
// ended and a new chat started instead of trimmed.
export const MAX_HISTORY = 60;

const initial = { busy: false, items: [] as Item[], cards: {}, history: [], openToolUses: [] };

export const useAssistantStore = create<AssistantState>()(() => ({ open: false, usage: null, ...initial }));

const set = useAssistantStore.setState;
const get = useAssistantStore.getState;

export const openAssistant = () => set({ open: true });
export const closeAssistant = () => set({ open: false });
export const newChat = () => {
  if (!get().busy) set({ ...initial });
};

const updateCard = (id: string, patch: Partial<Card>) =>
  set((s) => ({ cards: { ...s.cards, [id]: { ...s.cards[id], ...patch } } }));

export function undoCard(id: string) {
  const card = get().cards[id];
  if (!card || card.status !== 'done' || !card.undo) return;
  card.undo();
  updateCard(id, { status: 'undone' });
}

export function applyCard(id: string) {
  const card = get().cards[id];
  if (!card || card.status !== 'pending' || !card.apply) return;
  try {
    const applied = card.apply();
    updateCard(id, { ...applied, status: 'done', apply: undefined });
  } catch (err) {
    updateCard(id, { status: 'error', resultText: err instanceof Error ? err.message : 'That change failed.' });
  }
}

export function skipCard(id: string) {
  const card = get().cards[id];
  if (card?.status === 'pending') updateCard(id, { status: 'skipped' });
}

function toolResult(id: string): Anthropic.ToolResultBlockParam {
  const card = get().cards[id];
  const content = !card
    ? 'Done.'
    : card.status === 'done' ? card.resultText
    : card.status === 'undone' ? 'The user undid this change.'
    : card.status === 'skipped' || card.status === 'pending' ? 'The user chose not to make this change.'
    : card.resultText;
  return { type: 'tool_result', tool_use_id: id, content, ...(card?.status === 'error' ? { is_error: true } : {}) };
}

async function api(getToken: GetToken, init?: RequestInit) {
  const token = await getToken();
  const res = await fetch('/api/assistant', {
    ...init,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

export async function loadUsage(getToken: GetToken) {
  try {
    const { ok, data } = await api(getToken);
    if (ok && data.usage) set({ usage: data.usage });
  } catch {
    // The meter just stays hidden
  }
}

interface Reply {
  content: Anthropic.ContentBlock[];
  stopReason: Anthropic.StopReason | null;
  plans: Record<string, PlanResult>;
  usage: Usage;
}

// Handle one reply: show its text, carry out its tool calls. Returns true when
// Claude needs the results right away to continue (it searched).
function handleReply(reply: Reply): boolean {
  const items: Item[] = [];
  const cards: Record<string, Card> = {};
  const toolIds: string[] = [];
  let needsAnswer = false;

  for (const block of reply.content) {
    if (block.type === 'text' && block.text.trim()) {
      items.push({ kind: 'assistant', text: block.text.trim() });
    } else if (block.type === 'tool_use') {
      toolIds.push(block.id);
      const outcome = runTool(block.name, block.input, reply.plans?.[block.id]);
      if (outcome.kind === 'info') {
        cards[block.id] = { id: block.id, status: 'done', summary: '', resultText: outcome.resultText };
        needsAnswer = true;
        continue;
      }
      cards[block.id] =
        outcome.kind === 'done'
          ? { id: block.id, status: 'done', ...outcome.applied }
          : outcome.kind === 'confirm'
          ? { id: block.id, status: 'pending', summary: outcome.summary, details: outcome.details, resultText: '', apply: outcome.apply }
          : { id: block.id, status: 'error', summary: 'Couldn’t make that change', details: [outcome.message], resultText: outcome.message };
      items.push({ kind: 'card', id: block.id });
    }
  }
  if (reply.stopReason === 'refusal') items.push({ kind: 'error', text: 'The assistant can’t help with that request.' });

  set((s) => ({
    items: [...s.items, ...items],
    cards: { ...s.cards, ...cards },
    history: [...s.history, { role: 'assistant', content: reply.content }],
    openToolUses: toolIds,
    usage: reply.usage ?? s.usage,
  }));
  return needsAnswer && reply.stopReason === 'tool_use';
}

export async function sendMessage(text: string, getToken: GetToken): Promise<boolean> {
  const message = text.trim();
  if (!message || get().busy) return false;
  if (get().history.length >= MAX_HISTORY) {
    set((s) => ({ items: [...s.items, { kind: 'error', text: 'This chat is getting long. Start a new chat to keep going.' }] }));
    return false;
  }

  const before = get();
  const content: Anthropic.ContentBlockParam[] = [...before.openToolUses.map(toolResult), { type: 'text', text: message }];
  set((s) => ({
    busy: true,
    items: [...s.items, { kind: 'user', text: message }],
    history: [...s.history, { role: 'user', content }],
    openToolUses: [],
  }));

  try {
    for (let round = 0; round < 4; round++) {
      const { ok, data } = await api(getToken, {
        method: 'POST',
        body: JSON.stringify({ messages: get().history, context: buildContext() }),
      });
      if (!ok) {
        if (data.code === 'pro_required') {
          closeAssistant();
          openUpgrade('The assistant is a Pro feature.');
        }
        if (data.usage) set({ usage: data.usage });
        if (round === 0) {
          // Nothing happened: take the message back so it can be sent again
          set({ history: before.history, openToolUses: before.openToolUses, items: [...before.items, { kind: 'error', text: data.error || 'Something went wrong. Please try again.' }] });
          return false;
        }
        set((s) => ({ items: [...s.items, { kind: 'error', text: data.error || 'Something went wrong. Please try again.' }] }));
        return true;
      }
      if (!handleReply(data as Reply)) return true;
      // Send the search results back so Claude can finish
      const results = get().openToolUses.map(toolResult);
      set((s) => ({ history: [...s.history, { role: 'user', content: results }], openToolUses: [] }));
    }
    return true;
  } catch {
    set({ history: before.history, openToolUses: before.openToolUses, items: [...before.items, { kind: 'error', text: 'Couldn’t reach the assistant. Check your connection and try again.' }] });
    return false;
  } finally {
    set({ busy: false });
  }
}
