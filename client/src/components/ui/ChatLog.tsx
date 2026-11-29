'use client';

import { MessageSquare, Send, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { LogEntryType } from '../../network/types';
import { useGameStore } from '../../network/useGameStore';

const LOG_STYLE: Record<LogEntryType, { badge: string; label: string }> = {
  roll: { badge: 'bg-sky-500/20 text-sky-300', label: 'ROLL' },
  purchase: { badge: 'bg-emerald-500/20 text-emerald-300', label: 'DEED' },
  rent: { badge: 'bg-amber-500/20 text-amber-300', label: 'RENT' },
  build: { badge: 'bg-teal-500/20 text-teal-300', label: 'BUILD' },
  auction: { badge: 'bg-purple-500/20 text-purple-300', label: 'BID' },
  trade: { badge: 'bg-indigo-500/20 text-indigo-300', label: 'TRADE' },
  card: { badge: 'bg-yellow-500/20 text-yellow-200', label: 'CARD' },
  jail: { badge: 'bg-orange-500/20 text-orange-300', label: 'JAIL' },
  tax: { badge: 'bg-rose-500/20 text-rose-300', label: 'TAX' },
  bankruptcy: { badge: 'bg-red-600/30 text-red-200', label: 'BUST' },
  system: { badge: 'bg-white/10 text-white/70', label: 'SYS' },
  chat: { badge: 'bg-amber-400/25 text-amber-200', label: 'CHAT' },
};

export function ChatLog() {
  const chatOpen = useGameStore((s) => s.chatOpen);
  const setChatOpen = useGameStore((s) => s.setChatOpen);
  const logs = useGameStore((s) => s.gameState?.logs ?? []);
  const sendChat = useGameStore((s) => s.sendChat);

  const [filter, setFilter] = useState<'all' | 'chat' | 'events'>('all');
  const [draft, setDraft] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  const filtered = logs.filter((entry) => {
    if (filter === 'chat') return entry.type === 'chat';
    if (filter === 'events') return entry.type !== 'chat';
    return true;
  });

  useEffect(() => {
    if (chatOpen) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [filtered.length, chatOpen]);

  return (
    <aside
      aria-label="Live Room Chat and Transaction Feed"
      className={`pointer-events-auto fixed inset-x-2.5 top-14 bottom-20 z-20 flex flex-col overflow-hidden rounded-2xl border border-amber-400/30 bg-[#0c1613]/96 text-amber-50 shadow-2xl backdrop-blur-lg transition-transform duration-200 sm:inset-x-auto sm:top-16 sm:right-3 sm:w-[340px] ${
        chatOpen ? 'translate-x-0' : 'pointer-events-none translate-x-[120%]'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-amber-400/20 px-4 py-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-amber-400" aria-hidden="true" />
          <h2 className="font-serif text-sm font-bold text-amber-100">Ledger &amp; Live Chat</h2>
        </div>
        <button
          type="button"
          onClick={() => setChatOpen(false)}
          aria-label="Close chat and transaction log"
          className="rounded-lg p-1 text-white/70 hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="grid grid-cols-3 gap-1 border-b border-white/10 bg-black/30 p-1.5 text-[11px] font-semibold">
        {(['all', 'events', 'chat'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`rounded-lg py-1 capitalize transition ${
              filter === tab
                ? 'bg-amber-500 text-stone-950'
                : 'text-white/65 hover:bg-white/10 hover:text-white'
            }`}
          >
            {tab === 'all' ? 'All Feed' : tab === 'events' ? 'Ledger' : 'Chat'}
          </button>
        ))}
      </div>

      {/* Scrollable Feed */}
      <div className="flex-1 space-y-2 overflow-y-auto p-3 text-xs">
        {filtered.length === 0 ? (
          <p className="py-8 text-center text-white/40">No entries yet.</p>
        ) : (
          filtered.map((entry) => {
            const st = LOG_STYLE[entry.type] ?? LOG_STYLE.system;
            return (
              <div
                key={entry.id}
                className={`rounded-xl border px-2.5 py-2 ${
                  entry.type === 'chat'
                    ? 'border-amber-400/25 bg-amber-500/10'
                    : 'border-white/8 bg-black/30'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`rounded px-1.5 py-0.2 font-mono text-[9px] font-bold ${st.badge}`}>
                    {st.label}
                  </span>
                  <span className="font-mono text-[10px] text-white/35">
                    {new Date(entry.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="mt-1 leading-relaxed text-amber-50/90">
                  {entry.type === 'chat' && entry.playerName ? (
                    <>
                      <strong style={{ color: entry.playerColor ?? '#fcd34d' }}>
                        {entry.playerName}:
                      </strong>{' '}
                      {entry.message}
                    </>
                  ) : (
                    entry.message
                  )}
                </p>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Chat Composer */}
      <form
        className="flex items-center gap-1.5 border-t border-amber-400/20 bg-black/35 p-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = draft.trim();
          if (!trimmed) return;
          void sendChat(trimmed);
          setDraft('');
        }}
      >
        <input
          type="text"
          maxLength={220}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Message the table..."
          aria-label="Chat message"
          className="flex-1 rounded-xl border border-white/15 bg-[#091210] px-3 py-2 text-base text-white placeholder-white/40 focus:border-amber-400 focus:outline-none sm:text-xs"
        />
        <button
          type="submit"
          aria-label="Send chat message"
          className="rounded-xl bg-amber-500 p-2 text-stone-950 transition hover:bg-amber-400"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </aside>
  );
}
