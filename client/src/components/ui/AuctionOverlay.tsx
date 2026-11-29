'use client';

import { Flame, Gavel, Hand } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { getThemedTile } from '../../network/mapThemes';
import { COLOR_GROUP_HEX } from '../../network/types';
import { useGameStore } from '../../network/useGameStore';

export function AuctionOverlay() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const gameState = useGameStore((s) => s.gameState);
  const playerId = useGameStore((s) => s.playerId);
  const serverClockOffsetMs = useGameStore((s) => s.serverClockOffsetMs);
  const placeBid = useGameStore((s) => s.placeBid);
  const passAuction = useGameStore((s) => s.passAuction);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [customBid, setCustomBid] = useState('');

  const auction = gameState?.phase === 'AUCTION' ? gameState.auction : null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (auction && !dialog.open) {
      dialog.showModal();
    } else if (!auction && dialog.open) {
      dialog.close();
    }
  }, [auction]);

  // Prevent accidental Esc dismissal while live auction is running
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onCancel = (e: Event) => {
      if (e.cancelable) e.preventDefault();
    };
    dialog.addEventListener('cancel', onCancel);
    return () => dialog.removeEventListener('cancel', onCancel);
  }, []);

  useEffect(() => {
    if (!auction) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 80);
    return () => window.clearInterval(id);
  }, [auction]);

  const tile = auction
    ? getThemedTile(auction.tileId, gameState?.settings.mapThemeId)
    : null;
  const me = gameState?.players.find((p) => p.id === playerId);
  const highestBidder = auction?.highestBidderId
    ? gameState?.players.find((p) => p.id === auction.highestBidderId)
    : null;

  const serverNow = nowMs + serverClockOffsetMs;
  const remainingMs = auction ? Math.max(0, auction.endsAt - serverNow) : 0;
  const remainingSec = (remainingMs / 1000).toFixed(1);
  const progressPct = Math.min(100, (remainingMs / 15000) * 100);
  const antiSnipeHot = remainingMs <= 3000;

  const hasPassed = Boolean(auction && playerId && auction.passedPlayerIds.includes(playerId));
  const isHighestBidder = Boolean(auction && playerId && auction.highestBidderId === playerId);
  const canBid = Boolean(auction && me && !me.isBankrupt && !hasPassed && !isHighestBidder);
  const baseBid = auction?.highestBidderId ? auction.highestBid : 0;

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'none' } as Record<string, string>)}
      aria-labelledby={titleId}
      className="mt-dialog m-auto max-h-[90dvh] w-[min(94vw,490px)] overflow-y-auto overscroll-contain rounded-2xl border-2 border-amber-400/55 bg-gradient-to-b from-[#17241f] to-[#0b1310] p-0 text-amber-50 shadow-2xl"
    >
      {auction && tile && (
        <div className="flex flex-col overflow-hidden rounded-2xl">
          {/* Header Banner */}
          <div
            className="px-5 py-4"
            style={{
              backgroundColor: tile.colorGroup ? COLOR_GROUP_HEX[tile.colorGroup] : '#293732',
            }}
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-black/40 px-2.5 py-0.5 text-[10px] font-bold tracking-[0.2em] text-amber-200 uppercase">
                <Gavel className="h-3 w-3" aria-hidden="true" />
                Live Synchronized Auction
              </span>
              {auction.extensionCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold text-stone-950">
                  <Flame className="h-3 w-3" aria-hidden="true" />
                  +3s Anti-Snipe ×{auction.extensionCount}
                </span>
              )}
            </div>
            <h1 id={titleId} className="mt-1.5 font-serif text-2xl font-bold text-white drop-shadow">
              {tile.name}
            </h1>
            <p className="text-xs font-medium text-white/85">
              List Value: <span className="font-mono font-bold">${tile.price}</span> · Mortgage:{' '}
              <span className="font-mono">${tile.mortgageValue}</span>
            </p>
          </div>

          <div className="space-y-4 p-5">
            {/* Synchronized Countdown Progress Bar */}
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="text-amber-200/75">
                  {antiSnipeHot ? 'Going once, going twice...' : 'Time Remaining'}
                </span>
                <span
                  className={`font-mono text-base font-extrabold tabular-nums ${
                    antiSnipeHot ? 'text-rose-400' : 'text-amber-300'
                  }`}
                >
                  {remainingSec}s
                </span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-black/50">
                <div
                  className={`h-full transition-all duration-75 ${
                    antiSnipeHot
                      ? 'bg-gradient-to-r from-rose-500 to-amber-400'
                      : 'bg-gradient-to-r from-amber-500 to-emerald-400'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <p className="mt-1 text-[10px] text-white/45">
                Bids placed in the final 3 seconds extend the clock by +3s.
              </p>
            </div>

            {/* Highest Bid Box */}
            <div className="flex items-center justify-between rounded-xl border border-amber-400/30 bg-black/40 p-4">
              <div>
                <p className="text-[10px] font-bold tracking-widest text-amber-300/75 uppercase">
                  Current Highest Bid
                </p>
                <p className="mt-0.5 font-mono text-3xl font-extrabold text-emerald-300 tabular-nums">
                  ${auction.highestBid}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[10px] text-white/50 uppercase">Leading Bidder</p>
                {highestBidder ? (
                  <p className="mt-0.5 text-sm font-bold" style={{ color: highestBidder.color }}>
                    {highestBidder.name}
                    {highestBidder.id === playerId ? ' (You)' : ''}
                  </p>
                ) : (
                  <p className="mt-0.5 text-sm font-medium text-white/45">No bids yet</p>
                )}
              </div>
            </div>

            {/* Quick-Bid +10 / +50 / +100 Controls */}
            {me && !me.isBankrupt && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs text-white/65">
                  <span>Your Cash: <strong className="font-mono text-emerald-300">${me.cash}</strong></span>
                  {isHighestBidder && (
                    <span className="font-semibold text-emerald-300">You hold the lead!</span>
                  )}
                  {hasPassed && <span className="font-semibold text-rose-300">You folded.</span>}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {[10, 50, 100].map((inc) => {
                    const target = baseBid + inc;
                    const disabled = !canBid || target > me.cash;
                    return (
                      <button
                        key={inc}
                        type="button"
                        autoFocus={inc === 10}
                        disabled={disabled}
                        onClick={() => void placeBid(target)}
                        className="rounded-xl bg-gradient-to-b from-amber-400 to-amber-600 py-2.5 font-mono text-sm font-extrabold text-stone-950 shadow transition hover:brightness-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        +${inc}
                        <span className="block text-[10px] font-bold opacity-80">${target}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex gap-2">
                  <form
                    className="flex flex-1 gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const val = Number(customBid);
                      if (Number.isFinite(val) && val > 0) {
                        void placeBid(val);
                        setCustomBid('');
                      }
                    }}
                  >
                    <input
                      type="number"
                      min={baseBid + 10}
                      max={me.cash}
                      step={10}
                      disabled={!canBid}
                      value={customBid}
                      onChange={(e) => setCustomBid(e.target.value)}
                      placeholder={`Custom ($${baseBid + 10}+)`}
                      className="w-full rounded-xl border border-white/15 bg-black/45 px-3 py-2 font-mono text-base text-white placeholder-white/35 focus:border-amber-400 focus:outline-none disabled:opacity-40 sm:text-xs"
                    />
                    <button
                      type="submit"
                      disabled={!canBid || !customBid}
                      className="rounded-xl border border-amber-400/40 bg-amber-500/20 px-3.5 py-2 text-xs font-bold text-amber-100 hover:bg-amber-500/35 disabled:opacity-35"
                    >
                      Bid
                    </button>
                  </form>

                  <button
                    type="button"
                    disabled={!canBid}
                    onClick={() => void passAuction()}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-400/40 bg-rose-950/60 px-3.5 py-2 text-xs font-bold text-rose-200 transition hover:bg-rose-900/70 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <Hand className="h-3.5 w-3.5" aria-hidden="true" />
                    Fold
                  </button>
                </div>
              </div>
            )}

            {/* Live Bid Feed */}
            {auction.bidHistory.length > 0 && (
              <div className="max-h-28 space-y-1 overflow-y-auto rounded-xl border border-white/10 bg-black/30 p-2.5 text-xs">
                {[...auction.bidHistory].reverse().map((b, i) => (
                  <div key={`${b.timestamp}_${i}`} className="flex items-center justify-between">
                    <span className="text-amber-100/85">{b.playerName}</span>
                    <span className="font-mono font-bold text-emerald-300">${b.amount}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
