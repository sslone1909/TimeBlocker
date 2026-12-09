import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@clerk/react';
import {
  useAssistantStore, closeAssistant, newChat, sendMessage, loadUsage, undoCard, applyCard, skipCard,
  type Card,
} from './assistantStore';

const EXAMPLES = [
  'Add a phone call today at 6pm',
  'Build a marketing plan for Project A over the next 4 weeks',
  'What do I have tomorrow?',
];

function ActionCard({ card }: { card: Card }) {
  const [expanded, setExpanded] = useState(false);
  const details = card.details ?? [];
  const shown = expanded ? details : details.slice(0, 6);
  const faded = card.status === 'undone' || card.status === 'skipped';
  return (
    <div className={`rounded-xl border px-3 py-2.5 text-sm ${
      card.status === 'error' ? 'border-red-200 bg-red-50' : card.status === 'pending' ? 'border-amber-200 bg-amber-50' : 'border-purple-100 bg-purple-50/60'
    }`}>
      <div className="flex items-start justify-between gap-2">
        <p className={`font-medium ${card.status === 'error' ? 'text-red-800' : 'text-slate-800'} ${faded ? 'line-through text-slate-400' : ''}`}>
          {card.status === 'error' ? '⚠️ ' : card.status === 'pending' ? '' : '✓ '}{card.summary}
        </p>
        {card.status === 'done' && card.undo && (
          <button onClick={() => undoCard(card.id)} className="text-xs font-semibold text-purple-700 hover:text-purple-900 cursor-pointer flex-shrink-0">Undo</button>
        )}
        {card.status === 'undone' && <span className="text-xs text-slate-400 flex-shrink-0">Undone</span>}
        {card.status === 'skipped' && <span className="text-xs text-slate-400 flex-shrink-0">Skipped</span>}
      </div>
      {shown.length > 0 && (
        <ul className={`mt-1 space-y-0.5 text-xs ${faded ? 'text-slate-400' : 'text-slate-600'}`}>
          {shown.map((d, i) => <li key={i}>{d}</li>)}
        </ul>
      )}
      {details.length > 6 && (
        <button onClick={() => setExpanded(!expanded)} className="mt-1 text-xs text-purple-700 hover:text-purple-900 cursor-pointer">
          {expanded ? 'Show less' : `Show all ${details.length - 1} tasks`}
        </button>
      )}
      {card.status === 'pending' && (
        <div className="mt-2 flex items-center gap-2">
          <span className="text-xs text-amber-800 flex-1">Others can see this project. Make this change?</span>
          <button onClick={() => applyCard(card.id)} className="px-2.5 py-1 text-xs font-semibold text-white bg-purple-600 hover:bg-purple-700 rounded-lg cursor-pointer">Apply</button>
          <button onClick={() => skipCard(card.id)} className="px-2.5 py-1 text-xs text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer">Skip</button>
        </div>
      )}
    </div>
  );
}

export function AssistantPanel() {
  const { getToken } = useAuth();
  const { open, busy, items, cards, usage } = useAssistantStore();
  const [text, setText] = useState('');
  const [slow, setSlow] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open) {
      loadUsage(getToken);
      inputRef.current?.focus();
    }
  }, [open, getToken]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [items, busy, cards]);

  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setSlow(true), 6000);
    return () => { clearTimeout(timer); setSlow(false); };
  }, [busy]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeAssistant(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  const send = async (message: string) => {
    setText('');
    const sent = await sendMessage(message, getToken);
    if (!sent) setText(message);
    inputRef.current?.focus();
  };

  const atLimit = !!usage && usage.used >= usage.limit;

  return (
    <>
      <div className="fixed inset-0 z-40 bg-slate-900/20 md:bg-transparent" onClick={closeAssistant} aria-hidden="true" />
      <aside
        role="dialog"
        aria-label="Assistant"
        className="fixed z-50 inset-0 md:inset-auto md:top-0 md:right-0 md:bottom-0 md:w-[420px] bg-white md:border-l border-slate-200 shadow-2xl flex flex-col"
      >
        <header className="flex items-center gap-2 px-4 py-3 border-b border-slate-200">
          <span className="text-lg" aria-hidden="true">✨</span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-slate-900">Assistant</p>
            {usage && <p className="text-[11px] text-slate-400">{usage.used} of {usage.limit} requests used this month</p>}
          </div>
          {items.length > 0 && (
            <button onClick={newChat} disabled={busy} className="text-xs text-purple-700 hover:text-purple-900 disabled:opacity-40 cursor-pointer px-2 py-1">New chat</button>
          )}
          <button onClick={closeAssistant} className="text-slate-400 hover:text-slate-600 text-2xl leading-none cursor-pointer px-1" aria-label="Close assistant">×</button>
        </header>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
          {items.length === 0 && (
            <div className="text-sm text-slate-600 space-y-3">
              <p>Tell me what to add or plan, and I'll put it on your calendar. Every change has an Undo.</p>
              <div className="space-y-2">
                {EXAMPLES.map((ex) => (
                  <button
                    key={ex}
                    onClick={() => send(ex)}
                    disabled={busy || atLimit}
                    className="block w-full text-left px-3 py-2 rounded-xl border border-slate-200 hover:border-purple-300 hover:bg-purple-50 text-slate-700 cursor-pointer disabled:opacity-50"
                  >
                    {ex}
                  </button>
                ))}
              </div>
            </div>
          )}

          {items.map((item, i) => {
            if (item.kind === 'user') {
              return (
                <div key={i} className="flex justify-end">
                  <p className="max-w-[85%] bg-purple-600 text-white text-sm rounded-2xl rounded-br-md px-3 py-2 whitespace-pre-wrap break-words">{item.text}</p>
                </div>
              );
            }
            if (item.kind === 'assistant') {
              return <p key={i} className="max-w-[90%] text-sm text-slate-800 whitespace-pre-wrap break-words">{item.text}</p>;
            }
            if (item.kind === 'error') {
              return <p key={i} className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{item.text}</p>;
            }
            const card = cards[item.id];
            return card ? <ActionCard key={i} card={card} /> : null;
          })}

          {busy && (
            <p className="text-sm text-slate-400 animate-pulse">
              {slow ? 'Still working. Planning a project can take up to a minute…' : 'Working…'}
            </p>
          )}
          <div ref={bottomRef} />
        </div>

        <form
          className="border-t border-slate-200 p-3 flex items-end gap-2"
          onSubmit={(e) => { e.preventDefault(); send(text); }}
        >
          <textarea
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text); }
            }}
            rows={2}
            maxLength={2000}
            disabled={atLimit}
            placeholder={atLimit ? 'Monthly limit reached. It resets on the 1st.' : 'Ask me to add or plan something…'}
            aria-label="Message the assistant"
            className="flex-1 resize-none border border-slate-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500 disabled:bg-slate-50"
          />
          <button
            type="submit"
            disabled={busy || !text.trim() || atLimit}
            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl cursor-pointer"
          >
            Send
          </button>
        </form>
      </aside>
    </>
  );
}
