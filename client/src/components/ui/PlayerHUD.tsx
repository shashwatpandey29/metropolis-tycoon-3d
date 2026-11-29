'use client';

import {
  ArrowLeftRight,
  Camera,
  Dices,
  Gavel,
  Home,
  KeyRound,
  LogOut,
  MessageSquare,
  RotateCcw,
  ShieldAlert,
  Smile,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import {
  COLOR_GROUP_HEX,
  COLOR_GROUP_TILES,
  getTile,
  TOKEN_META,
  type CameraMode,
  type ColorGroup,
} from '../../network/types';
import { useGameStore } from '../../network/useGameStore';
import { CopyButton } from './CopyButton';

const EMOTES = ['🎩', '💰', '🔥', '😅', '👏', '😱', '🎲', '👑'];
const BUILDABLE_GROUPS: ColorGroup[] = [
  'brown',
  'light_blue',
  'pink',
  'orange',
  'red',
  'yellow',
  'green',
  'dark_blue',
];

function CountdownRing({ progress, seconds }: { progress: number; seconds: number }) {
  const radius = 17;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.max(0, Math.min(1, progress)));
  const urgent = seconds <= 10;

  return (
    <div className="relative flex h-10 w-10 shrink-0 items-center justify-center">
      <svg className="-rotate-90 h-10 w-10" viewBox="0 0 40 40" aria-hidden="true">
        <circle
          cx="20"
          cy="20"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth="3"
        />
        <circle
          cx="20"
          cy="20"
          r={radius}
          fill="none"
          stroke={urgent ? '#f43f5e' : '#eab308'}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <span
        className={`absolute font-mono text-[10px] font-bold tabular-nums ${
          urgent ? 'text-rose-300' : 'text-amber-200'
        }`}
      >
        {seconds}s
      </span>
    </div>
  );
}

export function PlayerHUD() {
  const gameState = useGameStore((s) => s.gameState);
  const playerId = useGameStore((s) => s.playerId);
  const serverClockOffsetMs = useGameStore((s) => s.serverClockOffsetMs);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const setCameraMode = useGameStore((s) => s.setCameraMode);
  const soundMuted = useGameStore((s) => s.soundMuted);
  const toggleSoundMuted = useGameStore((s) => s.toggleSoundMuted);
  const chatOpen = useGameStore((s) => s.chatOpen);
  const setChatOpen = useGameStore((s) => s.setChatOpen);
  const unreadChatCount = useGameStore((s) => s.unreadChatCount);
  const setTradeModalOpen = useGameStore((s) => s.setTradeModalOpen);
  const setSelectedTileId = useGameStore((s) => s.setSelectedTileId);
  const setHoveredPlayerId = useGameStore((s) => s.setHoveredPlayerId);
  const activeEmotes = useGameStore((s) => s.activeEmotes);
  const toasts = useGameStore((s) => s.toasts);
  const dismissToast = useGameStore((s) => s.dismissToast);
  const selectedTileId = useGameStore((s) => s.selectedTileId);
  const tradeModalOpen = useGameStore((s) => s.tradeModalOpen);

  const rollDice = useGameStore((s) => s.rollDice);
  const buyProperty = useGameStore((s) => s.buyProperty);
  const declineProperty = useGameStore((s) => s.declineProperty);
  const payBail = useGameStore((s) => s.payBail);
  const useJailCard = useGameStore((s) => s.useJailCard);
  const payDebt = useGameStore((s) => s.payDebt);
  const declareBankruptcy = useGameStore((s) => s.declareBankruptcy);
  const endTurn = useGameStore((s) => s.endTurn);
  const sendEmote = useGameStore((s) => s.sendEmote);
  const rematch = useGameStore((s) => s.rematch);
  const leaveRoom = useGameStore((s) => s.leaveRoom);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [emoteOpen, setEmoteOpen] = useState(false);
  const [dismissedCardId, setDismissedCardId] = useState('');
  const hudInviteId = useId();

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 200);
    return () => window.clearInterval(id);
  }, []);

  if (!gameState || gameState.phase === 'LOBBY') return null;

  const serverNow = nowMs + serverClockOffsetMs;
  const me = gameState.players.find((p) => p.id === playerId);
  const activePlayer = gameState.players.find((p) => p.id === gameState.activePlayerId);
  const isMyTurn = Boolean(me && gameState.activePlayerId === me.id && !me.isBankrupt);

  const turnRemainingMs = gameState.turnEndsAt ? Math.max(0, gameState.turnEndsAt - serverNow) : 0;
  const turnTotalMs = Math.max(1000, gameState.settings.turnTimerSeconds * 1000);
  const turnSeconds = Math.ceil(turnRemainingMs / 1000);
  const turnProgress = turnRemainingMs / turnTotalMs;

  const buyRemainingMs = gameState.buyDecisionEndsAt
    ? Math.max(0, gameState.buyDecisionEndsAt - serverNow)
    : 0;
  const buyTile =
    gameState.pendingBuyTileId !== null ? getTile(gameState.pendingBuyTileId) : null;

  const incomingTradesCount = gameState.pendingTrades.filter(
    (t) => t.status === 'PENDING' && t.toPlayerId === playerId
  ).length;

  const modalOpen =
    selectedTileId !== null || tradeModalOpen || gameState.phase === 'AUCTION';

  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?room=${gameState.roomCode}`
      : gameState.roomCode;

  const showCardBanner =
    gameState.lastCard &&
    gameState.lastCard.eventId !== dismissedCardId &&
    serverNow - gameState.lastCard.timestamp < 8500;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-4">
      {/* TOP BAR */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-xl border border-amber-400/25 bg-[#0c1613]/88 px-3 py-2 text-xs text-amber-50 shadow-xl backdrop-blur-md">
          <span className="font-serif text-sm font-bold tracking-wider text-amber-300">
            METROPOLIS
          </span>
          <span className="h-3.5 w-px bg-white/15" />
          <span className="font-mono text-amber-200/90">#{gameState.roomCode}</span>
          <span id={hudInviteId} className="sr-only">
            {inviteUrl}
          </span>
          <CopyButton targetId={hudInviteId} label="Copy invite URL" />
          <span className="hidden h-3.5 w-px bg-white/15 sm:inline-block" />
          <span className="hidden font-mono text-[11px] text-emerald-300/90 sm:inline">
            Turn {gameState.turnNumber} · 🏠 {gameState.housesRemaining} · 🏨 {gameState.hotelsRemaining}
            {gameState.settings.freeParkingJackpot ? ` · 💎 $${gameState.freeParkingPot}` : ''}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-amber-400/25 bg-[#0c1613]/88 p-1.5 shadow-xl backdrop-blur-md">
          <div className="flex items-center rounded-lg bg-black/40 p-0.5" role="group" aria-label="Camera Mode">
            {(['overview', 'follow', 'free'] as CameraMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setCameraMode(mode)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold capitalize transition ${
                  cameraMode === mode
                    ? 'bg-amber-500 text-stone-950'
                    : 'text-amber-100/75 hover:text-white'
                }`}
              >
                <Camera className="h-3 w-3" aria-hidden="true" />
                <span className="hidden md:inline">{mode}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={toggleSoundMuted}
            aria-label={soundMuted ? 'Unmute tabletop audio' : 'Mute tabletop audio'}
            className="rounded-lg border border-white/10 p-1.5 text-amber-200 transition hover:bg-white/10"
          >
            {soundMuted ? <VolumeX className="h-4 w-4 text-rose-300" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => setChatOpen(!chatOpen)}
            aria-label="Toggle live chat and transaction log"
            aria-expanded={chatOpen}
            className="relative inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs font-semibold text-amber-100 transition hover:bg-white/10"
          >
            <MessageSquare className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <span className="hidden sm:inline">Log</span>
            {unreadChatCount > 0 && (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[10px] font-bold text-white">
                {unreadChatCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => void leaveRoom()}
            aria-label="Leave table"
            className="rounded-lg border border-rose-400/20 p-1.5 text-rose-300 transition hover:bg-rose-500/20"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* LEFT PLAYER CARDS COLUMN (Hover highlights owned properties on 3D board!) */}
      <div className="pointer-events-none my-auto flex flex-col gap-2 py-2 sm:max-w-[265px]">
        {gameState.players.map((p) => {
          const isActive = p.id === gameState.activePlayerId;
          const isMe = p.id === playerId;
          const meta = TOKEN_META[p.token];
          const emote = activeEmotes[p.id];
          const ownedProps = Object.values(gameState.properties).filter((pr) => pr.ownerId === p.id);

          return (
            <div
              key={p.id}
              onMouseEnter={() => setHoveredPlayerId(p.id)}
              onMouseLeave={() => setHoveredPlayerId(null)}
              className={`pointer-events-auto relative rounded-xl border p-2.5 backdrop-blur-md transition ${
                p.isBankrupt
                  ? 'border-white/5 bg-black/45 opacity-45 grayscale'
                  : isActive
                    ? 'border-amber-400/75 bg-[#13221d]/92 shadow-lg shadow-amber-500/15'
                    : 'border-white/10 bg-[#0b1512]/82 hover:border-amber-400/40'
              }`}
            >
              {emote && (
                <div className="pointer-events-none absolute -top-5 right-3 animate-bounce rounded-full border border-amber-400/40 bg-[#14231e] px-2.5 py-0.5 text-xl shadow-lg">
                  {emote.emote}
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <div
                    className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 bg-black/50 text-base"
                    style={{ borderColor: p.color }}
                  >
                    {meta.glyph}
                    <span
                      title={p.connected ? 'Connected' : 'Reconnecting...'}
                      className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border border-black ${
                        p.connected ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                      }`}
                    />
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="truncate text-xs font-bold text-white">{p.name}</span>
                      {isMe && (
                        <span className="rounded bg-amber-500/25 px-1 py-0.2 text-[9px] font-bold text-amber-300">
                          YOU
                        </span>
                      )}
                      {!p.connected && !p.isBankrupt && (
                        <span className="rounded bg-amber-500/20 px-1 text-[9px] font-bold text-amber-300">
                          OFFLINE
                        </span>
                      )}
                      {p.inJail && (
                        <span className="rounded bg-rose-500/25 px-1 text-[9px] font-bold text-rose-300">
                          JAIL
                        </span>
                      )}
                    </div>

                    <div className="mt-0.5 flex items-baseline gap-2 font-mono tabular-nums">
                      <span className="text-sm font-bold text-emerald-300">
                        ${p.cash.toLocaleString()}
                      </span>
                      <span className="text-[10px] text-white/50">
                        NW ${p.netWorth.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>

                {isActive && gameState.turnEndsAt && !p.isBankrupt && (
                  <CountdownRing progress={turnProgress} seconds={turnSeconds} />
                )}
              </div>

              {ownedProps.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {BUILDABLE_GROUPS.map((grp) => {
                    const grpTiles = COLOR_GROUP_TILES[grp];
                    const mineInGrp = ownedProps.filter(
                      (pr) => getTile(pr.tileId).colorGroup === grp
                    );
                    if (mineInGrp.length === 0) return null;
                    const monopoly = mineInGrp.length === grpTiles.length;
                    return (
                      <div
                        key={grp}
                        className={`flex items-center gap-0.5 rounded px-1 py-0.5 ${
                          monopoly ? 'bg-amber-400/20 ring-1 ring-amber-400/60' : 'bg-black/30'
                        }`}
                      >
                        {mineInGrp.map((pr) => (
                          <button
                            key={pr.tileId}
                            type="button"
                            onClick={() => setSelectedTileId(pr.tileId)}
                            title={`${getTile(pr.tileId).name}${pr.mortgaged ? ' (Mortgaged)' : ''}`}
                            className={`h-2.5 w-2 rounded-[2px] border border-black/40 transition hover:scale-125 ${
                              pr.mortgaged ? 'opacity-35' : ''
                            }`}
                            style={{ backgroundColor: COLOR_GROUP_HEX[grp] }}
                          />
                        ))}
                      </div>
                    );
                  })}

                  {ownedProps
                    .filter((pr) => {
                      const t = getTile(pr.tileId);
                      return t.type === 'railroad' || t.type === 'utility';
                    })
                    .map((pr) => {
                      const t = getTile(pr.tileId);
                      return (
                        <button
                          key={pr.tileId}
                          type="button"
                          onClick={() => setSelectedTileId(pr.tileId)}
                          title={t.name}
                          className={`rounded border border-white/20 px-1 text-[9px] font-bold text-white/85 ${
                            pr.mortgaged ? 'opacity-35' : 'bg-slate-700/80'
                          }`}
                        >
                          {t.type === 'railroad' ? '🚂' : t.id === 12 ? '⚡' : '💧'}
                        </button>
                      );
                    })}

                  {p.getOutOfJailCards > 0 && (
                    <span
                      title="Get Out of Jail Free Card"
                      className="rounded bg-amber-500/25 px-1 text-[9px] font-bold text-amber-200"
                    >
                      🗝️×{p.getOutOfJailCards}
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* CARD REVEAL BANNER */}
      {showCardBanner && gameState.lastCard && (
        <div className="pointer-events-auto fixed top-20 left-1/2 z-20 w-[min(92vw,380px)] -translate-x-1/2 rounded-2xl border-2 border-amber-400/60 bg-gradient-to-b from-[#1a2b24]/95 to-[#0d1714]/98 p-4 text-center shadow-2xl">
          <p className="text-[10px] font-bold tracking-[0.25em] text-amber-400 uppercase">
            {gameState.lastCard.deck === 'chance' ? 'Chance Card' : 'Community Chest'}
          </p>
          <h2 className="mt-1 font-serif text-lg font-bold text-amber-100">
            {gameState.lastCard.title}
          </h2>
          <p className="mt-1 text-xs text-amber-50/85">{gameState.lastCard.description}</p>
          <button
            type="button"
            onClick={() => setDismissedCardId(gameState.lastCard!.eventId)}
            className="mt-2.5 rounded-lg border border-amber-400/30 px-3 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/15"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* ACCESSIBLE TOAST REGION */}
      {!modalOpen && toasts.length > 0 && (
        <div
          role="region"
          aria-label="Game notifications"
          aria-live="polite"
          className="pointer-events-auto fixed top-18 right-4 z-20 flex w-72 flex-col gap-2"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`flex items-start justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs shadow-xl backdrop-blur-md ${
                toast.tone === 'error'
                  ? 'border-rose-400/45 bg-rose-950/92 text-rose-100'
                  : toast.tone === 'success'
                    ? 'border-emerald-400/45 bg-emerald-950/92 text-emerald-100'
                    : 'border-amber-400/35 bg-[#101c18]/92 text-amber-100'
              }`}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="shrink-0 text-white/60 hover:text-white"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {/* BOTTOM ACTION DOCK */}
      <div className="flex flex-col items-center gap-2">
        {isMyTurn && gameState.phase === 'AWAITING_BUY_DECISION' && buyTile && me && (
          <div className="pointer-events-auto w-full max-w-lg rounded-2xl border border-amber-400/50 bg-[#0f1c18]/95 p-3.5 text-amber-50 shadow-2xl backdrop-blur-md">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {buyTile.colorGroup && (
                  <span
                    className="h-9 w-2.5 rounded-full"
                    style={{ backgroundColor: COLOR_GROUP_HEX[buyTile.colorGroup] }}
                  />
                )}
                <div>
                  <p className="text-[10px] font-bold tracking-widest text-amber-400 uppercase">
                    Unowned Property Available
                  </p>
                  <p className="font-serif text-base font-bold text-white">
                    {buyTile.name}{' '}
                    <span className="font-mono text-emerald-300">${buyTile.price}</span>
                  </p>
                </div>
              </div>
              {gameState.buyDecisionEndsAt && (
                <span className="font-mono text-xs font-bold text-amber-300 tabular-nums">
                  {Math.ceil(buyRemainingMs / 1000)}s
                </span>
              )}
            </div>

            {gameState.buyDecisionEndsAt && (
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full bg-amber-400 transition-all duration-200"
                  style={{ width: `${Math.min(100, (buyRemainingMs / 25000) * 100)}%` }}
                />
              </div>
            )}

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={me.cash < (buyTile.price ?? 0)}
                onClick={() => void buyProperty()}
                className="flex-1 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-2.5 text-xs font-bold text-stone-950 shadow transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Buy for ${buyTile.price}
              </button>
              <button
                type="button"
                onClick={() => void declineProperty()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/20 px-4 py-2.5 text-xs font-bold text-amber-100 transition hover:bg-amber-500/30"
              >
                <Gavel className="h-4 w-4" aria-hidden="true" />
                {gameState.settings.auctionsEnabled ? 'Send to Live Auction' : 'Pass Property'}
              </button>
              <button
                type="button"
                onClick={() => setSelectedTileId(buyTile.id)}
                className="rounded-xl border border-white/15 px-3 py-2 text-xs font-semibold text-white/80 hover:bg-white/10"
              >
                Inspect
              </button>
            </div>
          </div>
        )}

        {gameState.phase === 'AWAITING_DEBT_RESOLUTION' &&
          gameState.pendingDebt?.playerId === playerId &&
          me && (
            <div className="pointer-events-auto w-full max-w-xl rounded-2xl border border-rose-400/60 bg-rose-950/92 p-3.5 text-rose-50 shadow-2xl backdrop-blur-md">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-5 w-5 text-rose-300" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-rose-200">
                      Debt Resolution Required — ${gameState.pendingDebt.amount}
                    </p>
                    <p className="text-[11px] text-rose-100/80">
                      {gameState.pendingDebt.reason}. Click any owned tile on the board to sell
                      houses/mortgage, or propose a trade.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={me.cash < gameState.pendingDebt.amount}
                    onClick={() => void payDebt()}
                    className="rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-bold text-stone-950 disabled:opacity-40"
                  >
                    Pay ${gameState.pendingDebt.amount}
                  </button>
                  <button
                    type="button"
                    onClick={() => void declareBankruptcy()}
                    className="rounded-lg border border-rose-300/40 bg-rose-900/70 px-3 py-2 text-xs font-bold text-rose-100 hover:bg-rose-800"
                  >
                    Declare Bankruptcy
                  </button>
                </div>
              </div>
            </div>
          )}

        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-amber-400/30 bg-[#0c1613]/92 px-3.5 py-2.5 shadow-2xl backdrop-blur-md">
          {gameState.lastRoll && (
            <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/40 px-3 py-1.5 font-mono text-xs text-amber-200">
              <Dices className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span className="font-bold">
                {gameState.lastRoll.d1} + {gameState.lastRoll.d2} = {gameState.lastRoll.total}
              </span>
              {gameState.lastRoll.isDoubles && (
                <span className="rounded bg-amber-400/25 px-1 text-[10px] font-bold text-amber-300">
                  2×
                </span>
              )}
            </div>
          )}

          {isMyTurn && gameState.phase === 'AWAITING_ROLL' && me && (
            <>
              {me.inJail && (
                <>
                  <button
                    type="button"
                    disabled={me.cash < 50}
                    onClick={() => void payBail()}
                    className="rounded-xl border border-amber-400/40 bg-amber-500/20 px-3.5 py-2 text-xs font-bold text-amber-100 transition hover:bg-amber-500/30 disabled:opacity-40"
                  >
                    Pay $50 Bail
                  </button>
                  {me.getOutOfJailCards > 0 && (
                    <button
                      type="button"
                      onClick={() => void useJailCard()}
                      className="inline-flex items-center gap-1 rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-3.5 py-2 text-xs font-bold text-emerald-100 hover:bg-emerald-500/30"
                    >
                      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                      Use Pardon Card
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={() => void rollDice()}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-500 to-amber-500 px-5 py-2.5 text-sm font-extrabold text-stone-950 shadow-lg shadow-amber-500/25 transition hover:brightness-110 active:scale-95"
              >
                <Dices className="h-4 w-4" aria-hidden="true" />
                {me.inJail
                  ? 'Roll for Doubles'
                  : gameState.canRollAgain
                    ? 'Roll Again (Doubles!)'
                    : 'Roll Dice'}
              </button>
            </>
          )}

          {isMyTurn && gameState.phase === 'AWAITING_END_TURN' && (
            <button
              type="button"
              onClick={() => void endTurn()}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-500 px-5 py-2.5 text-sm font-extrabold text-stone-950 shadow-lg transition hover:brightness-110 active:scale-95"
            >
              End Turn
            </button>
          )}

          {!isMyTurn && activePlayer && gameState.phase !== 'GAME_OVER' && (
            <div className="px-3 py-1.5 text-xs font-medium text-amber-100/85">
              <span className="font-bold" style={{ color: activePlayer.color }}>
                {activePlayer.name}
              </span>
              &apos;s turn ·{' '}
              <span className="text-white/60">
                {gameState.phase === 'AUCTION'
                  ? 'Live Auction in progress'
                  : gameState.phase === 'AWAITING_BUY_DECISION'
                    ? 'Considering property purchase'
                    : gameState.phase === 'AWAITING_ROLL'
                      ? 'Preparing to roll'
                      : 'Managing portfolio'}
              </span>
            </div>
          )}

          <span className="hidden h-5 w-px bg-white/15 sm:inline-block" />

          <button
            type="button"
            disabled={!me || me.isBankrupt || gameState.phase === 'AUCTION'}
            onClick={() => setTradeModalOpen(true)}
            className="relative inline-flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-500/12 px-3.5 py-2 text-xs font-semibold text-amber-100 transition hover:bg-amber-500/25 disabled:opacity-40"
          >
            <ArrowLeftRight className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            Trade
            {incomingTradesCount > 0 && (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-400 px-1 font-mono text-[10px] font-bold text-stone-950">
                {incomingTradesCount}
              </span>
            )}
          </button>

          {me && !me.isBankrupt && (
            <button
              type="button"
              onClick={() => {
                const firstOwned = Object.values(gameState.properties).find(
                  (pr) => pr.ownerId === me.id
                );
                setSelectedTileId(firstOwned ? firstOwned.tileId : me.position);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-amber-100/90 transition hover:bg-white/12"
            >
              <Home className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              Deeds
            </button>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={() => setEmoteOpen((v) => !v)}
              aria-label="Send reaction emote"
              aria-expanded={emoteOpen}
              className="rounded-xl border border-white/15 bg-white/5 p-2 text-amber-200 transition hover:bg-white/12"
            >
              <Smile className="h-4 w-4" aria-hidden="true" />
            </button>
            {emoteOpen && (
              <div className="absolute right-0 bottom-12 flex items-center gap-1 rounded-xl border border-amber-400/35 bg-[#101c18]/98 p-1.5 shadow-2xl">
                {EMOTES.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      void sendEmote(em);
                      setEmoteOpen(false);
                    }}
                    className="rounded-lg p-1.5 text-lg transition hover:scale-125 hover:bg-white/10"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* GAME OVER VICTORY OVERLAY WITH REMATCH */}
      {gameState.phase === 'GAME_OVER' && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
          <div className="w-full max-w-md rounded-2xl border-2 border-amber-400/60 bg-gradient-to-b from-[#172821] to-[#0a1210] p-6 text-center text-amber-50 shadow-2xl">
            <Trophy className="mx-auto h-12 w-12 text-amber-400" aria-hidden="true" />
            <p className="mt-2 text-xs font-bold tracking-[0.28em] text-amber-400 uppercase">
              Metropolis Dominated
            </p>
            <h2 className="mt-1 font-serif text-3xl font-bold text-white">
              {gameState.players.find((p) => p.id === gameState.winnerId)?.name ?? 'Winner'} Wins!
            </h2>

            <div className="mt-5 space-y-2 text-left">
              {[...gameState.players]
                .sort((a, b) => b.netWorth - a.netWorth)
                .map((p, idx) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-black/35 px-3.5 py-2 text-xs"
                  >
                    <span className="font-semibold">
                      #{idx + 1} {TOKEN_META[p.token].glyph} {p.name}
                    </span>
                    <span className="font-mono font-bold text-amber-300">
                      {p.isBankrupt ? 'BANKRUPT' : `$${p.netWorth.toLocaleString()}`}
                    </span>
                  </div>
                ))}
            </div>

            <div className="mt-6 flex gap-2">
              {me?.isHost && (
                <button
                  type="button"
                  onClick={() => void rematch()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 py-3 text-sm font-bold text-stone-950 hover:brightness-110"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Play Again
                </button>
              )}
              <button
                type="button"
                onClick={() => void leaveRoom()}
                className="flex-1 rounded-xl border border-white/20 bg-white/10 py-3 text-sm font-bold text-white hover:bg-white/15"
              >
                Leave Room
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
