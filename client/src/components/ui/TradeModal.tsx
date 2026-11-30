'use client';

import { ArrowLeftRight, Check, Repeat2, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { getThemedTile } from '../../network/mapThemes';
import {
  COLOR_GROUP_HEX,
  COLOR_GROUP_TILES,
  type TradeOffer,
} from '../../network/types';
import { useGameStore } from '../../network/useGameStore';
import { TokenIcon } from './TokenIcon';

export function TradeModal() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const tradeModalOpen = useGameStore((s) => s.tradeModalOpen);
  const setTradeModalOpen = useGameStore((s) => s.setTradeModalOpen);
  const setTradePreviewTiles = useGameStore((s) => s.setTradePreviewTiles);
  const gameState = useGameStore((s) => s.gameState);
  const playerId = useGameStore((s) => s.playerId);

  const proposeTrade = useGameStore((s) => s.proposeTrade);
  const counterTrade = useGameStore((s) => s.counterTrade);
  const acceptTrade = useGameStore((s) => s.acceptTrade);
  const declineTrade = useGameStore((s) => s.declineTrade);
  const cancelTrade = useGameStore((s) => s.cancelTrade);

  const [tab, setTab] = useState<'propose' | 'pending'>('propose');
  const [targetPlayerId, setTargetPlayerId] = useState('');
  const [counterOfId, setCounterOfId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [offerCash, setOfferCash] = useState(0);
  const [requestCash, setRequestCash] = useState(0);
  const [offerTileIds, setOfferTileIds] = useState<number[]>([]);
  const [requestTileIds, setRequestTileIds] = useState<number[]>([]);
  const [offerJailCards, setOfferJailCards] = useState(0);
  const [requestJailCards, setRequestJailCards] = useState(0);

  const getTile = (id: number) => getThemedTile(id, gameState?.settings.mapThemeId);

  // Sync live 3D board highlight preview whenever editing a trade
  useEffect(() => {
    if (tradeModalOpen && tab === 'propose') {
      setTradePreviewTiles(offerTileIds, requestTileIds);
    } else {
      setTradePreviewTiles([], []);
    }
    return () => setTradePreviewTiles([], []);
  }, [tradeModalOpen, tab, offerTileIds, requestTileIds, setTradePreviewTiles]);

  const opponents = useMemo(
    () =>
      (gameState?.players ?? []).filter((p) => p.id !== playerId && !p.isBankrupt),
    [gameState?.players, playerId]
  );

  const me = gameState?.players.find((p) => p.id === playerId);
  const activeTargetId = opponents.some((o) => o.id === targetPlayerId)
    ? targetPlayerId
    : (opponents[0]?.id ?? '');
  const target = opponents.find((o) => o.id === activeTargetId);

  const pendingTrades = useMemo(
    () => (gameState?.pendingTrades ?? []).filter((t) => t.status === 'PENDING'),
    [gameState?.pendingTrades]
  );
  const incomingCount = pendingTrades.filter((t) => t.toPlayerId === playerId).length;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (tradeModalOpen && !dialog.open) {
      if (incomingCount > 0) setTab('pending');
      dialog.showModal();
    } else if (!tradeModalOpen && dialog.open) {
      dialog.close();
    }
  }, [tradeModalOpen, incomingCount]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const onClose = () => {
      dialog.returnValue = '';
      setTradeModalOpen(false);
    };
    dialog.addEventListener('close', onClose);

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
      pressedOutside = false;
    };

    const needsFallback =
      typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype);
    if (needsFallback) {
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
    }

    return () => {
      dialog.removeEventListener('close', onClose);
      if (needsFallback) {
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      }
    };
  }, [setTradeModalOpen]);

  const groupHasBuildings = (tileId: number): boolean => {
    const tile = getTile(tileId);
    if (!tile.colorGroup || tile.type !== 'property' || !gameState) return false;
    return COLOR_GROUP_TILES[tile.colorGroup].some(
      (id) => (gameState.properties[id]?.houses ?? 0) > 0
    );
  };

  const myProps = gameState && me
    ? Object.values(gameState.properties).filter((p) => p.ownerId === me.id)
    : [];
  const targetProps = gameState && target
    ? Object.values(gameState.properties).filter((p) => p.ownerId === target.id)
    : [];

  const toggleId = (list: number[], setter: (v: number[]) => void, id: number) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const startCounterOffer = (tr: TradeOffer) => {
    setCounterOfId(tr.id);
    setTargetPlayerId(tr.fromPlayerId);
    // Flip original offer so recipient edits what they give vs want back
    setOfferCash(tr.requestCash);
    setRequestCash(tr.offerCash);
    setOfferTileIds([...tr.requestTileIds]);
    setRequestTileIds([...tr.offerTileIds]);
    setOfferJailCards(tr.requestJailCards);
    setRequestJailCards(tr.offerJailCards);
    setNote('');
    setTab('propose');
  };

  const handleSubmit = async () => {
    if (!target) return;
    const res = counterOfId
      ? await counterTrade({
          originalTradeId: counterOfId,
          offerCash,
          requestCash,
          offerTileIds,
          requestTileIds,
          offerJailCards,
          requestJailCards,
          note: note.trim() || undefined,
        })
      : await proposeTrade({
          toPlayerId: target.id,
          offerCash,
          requestCash,
          offerTileIds,
          requestTileIds,
          offerJailCards,
          requestJailCards,
          note: note.trim() || undefined,
        });
    if (res.ok) {
      setCounterOfId(null);
      setNote('');
      setOfferCash(0);
      setRequestCash(0);
      setOfferTileIds([]);
      setRequestTileIds([]);
      setOfferJailCards(0);
      setRequestJailCards(0);
      setTab('pending');
    }
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby={titleId}
      className="mt-dialog m-auto max-h-[90dvh] w-[min(95vw,760px)] overflow-y-auto overscroll-contain rounded-2xl border border-amber-400/40 bg-gradient-to-b from-[#13211d] to-[#0a1210] p-0 text-amber-50 shadow-2xl"
    >
      <div className="flex flex-col overflow-hidden rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-amber-400/20 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <ArrowLeftRight className="h-5 w-5 text-amber-400" aria-hidden="true" />
            <h1 id={titleId} className="font-serif text-xl font-bold text-amber-100">
              Peer-to-Peer Trade Desk
            </h1>
          </div>
          <button
            type="button"
            autoFocus
            onClick={() => dialogRef.current?.close()}
            aria-label="Close trade desk"
            className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 border-b border-white/10 bg-black/25 px-5 py-2.5">
          <button
            type="button"
            onClick={() => setTab('propose')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
              tab === 'propose'
                ? 'bg-amber-500 text-stone-950'
                : 'text-amber-100/75 hover:bg-white/10'
            }`}
          >
            Draft New Proposal
          </button>
          <button
            type="button"
            onClick={() => setTab('pending')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
              tab === 'pending'
                ? 'bg-amber-500 text-stone-950'
                : 'text-amber-100/75 hover:bg-white/10'
            }`}
          >
            Pending Deals
            {pendingTrades.length > 0 && (
              <span className="rounded-full bg-black/30 px-1.5 py-0.2 font-mono text-[10px]">
                {pendingTrades.length}
              </span>
            )}
          </button>
        </div>

        {/* Body */}
        <div className="max-h-[72vh] overflow-y-auto p-5">
          {tab === 'propose' ? (
            opponents.length === 0 || !me || !target ? (
              <p className="py-10 text-center text-xs text-white/55">
                No active opponents available for trading.
              </p>
            ) : (
              <div className="space-y-4">
                {/* Partner Selector */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-amber-200/80">Trade Partner:</span>
                  {opponents.map((opp) => (
                    <button
                      key={opp.id}
                      type="button"
                      onClick={() => {
                        setTargetPlayerId(opp.id);
                        setRequestTileIds([]);
                        setRequestCash(0);
                        setRequestJailCards(0);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        opp.id === target.id
                          ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                          : 'border-white/10 bg-black/30 text-white/70 hover:border-white/25'
                      }`}
                    >
                      <TokenIcon token={opp.token} size={20} />
                      <span>{opp.name}</span>
                      <span className="font-mono text-[11px] text-emerald-300">${opp.cash}</span>
                    </button>
                  ))}
                </div>

                {/* Two-Column Exchange Ledger */}
                <div className="grid gap-4 md:grid-cols-2">
                  {/* Left: You Offer */}
                  <div className="rounded-xl border border-emerald-400/25 bg-black/30 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-xs font-bold tracking-wider text-emerald-300 uppercase">
                        You Offer ({me.name})
                      </h2>
                      <span className="font-mono text-xs text-white/60">Cash: ${me.cash}</span>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] text-white/65">Offer Cash ($)</label>
                      <input
                        type="number"
                        min={0}
                        max={me.cash}
                        step={10}
                        value={offerCash}
                        onChange={(e) =>
                          setOfferCash(Math.max(0, Math.min(me.cash, Number(e.target.value) || 0)))
                        }
                        className="w-full rounded-lg border border-white/15 bg-[#091210] px-3 py-1.5 font-mono text-base text-white sm:text-sm"
                      />
                    </div>

                    {me.getOutOfJailCards > 0 && (
                      <div className="flex items-center justify-between text-xs">
                        <span>Jail Pardon Cards (own {me.getOutOfJailCards})</span>
                        <input
                          type="number"
                          min={0}
                          max={me.getOutOfJailCards}
                          value={offerJailCards}
                          onChange={(e) =>
                            setOfferJailCards(
                              Math.max(0, Math.min(me.getOutOfJailCards, Number(e.target.value) || 0))
                            )
                          }
                          className="w-16 rounded border border-white/15 bg-[#091210] px-2 py-1 text-center font-mono"
                        />
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <p className="text-[11px] text-white/65">Your Properties</p>
                      <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
                        {myProps.length === 0 ? (
                          <p className="text-[11px] italic text-white/35">No owned properties</p>
                        ) : (
                          myProps.map((pr) => {
                            const tile = getTile(pr.tileId);
                            const locked = groupHasBuildings(pr.tileId);
                            const checked = offerTileIds.includes(pr.tileId);
                            return (
                              <button
                                key={pr.tileId}
                                type="button"
                                disabled={locked}
                                onClick={() => toggleId(offerTileIds, setOfferTileIds, pr.tileId)}
                                className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                                  checked
                                    ? 'border-emerald-400 bg-emerald-500/20 text-white'
                                    : 'border-white/10 bg-black/25 text-white/75 hover:border-white/25'
                                } disabled:cursor-not-allowed disabled:opacity-35`}
                              >
                                <span className="flex items-center gap-2 truncate">
                                  <span
                                    className="h-3 w-3 shrink-0 rounded-sm"
                                    style={{
                                      backgroundColor: tile.colorGroup
                                        ? COLOR_GROUP_HEX[tile.colorGroup]
                                        : '#64748b',
                                    }}
                                  />
                                  <span className="truncate">{tile.name}</span>
                                </span>
                                <span className="text-[10px] text-white/50">
                                  {locked ? 'Has Houses' : pr.mortgaged ? 'Mortg.' : `$${tile.price}`}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: You Request */}
                  <div className="rounded-xl border border-amber-400/25 bg-black/30 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-xs font-bold tracking-wider text-amber-300 uppercase">
                        You Request ({target.name})
                      </h2>
                      <span className="font-mono text-xs text-white/60">Cash: ${target.cash}</span>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] text-white/65">Request Cash ($)</label>
                      <input
                        type="number"
                        min={0}
                        max={target.cash}
                        step={10}
                        value={requestCash}
                        onChange={(e) =>
                          setRequestCash(
                            Math.max(0, Math.min(target.cash, Number(e.target.value) || 0))
                          )
                        }
                        className="w-full rounded-lg border border-white/15 bg-[#091210] px-3 py-1.5 font-mono text-base text-white sm:text-sm"
                      />
                    </div>

                    {target.getOutOfJailCards > 0 && (
                      <div className="flex items-center justify-between text-xs">
                        <span>Jail Pardon Cards (owns {target.getOutOfJailCards})</span>
                        <input
                          type="number"
                          min={0}
                          max={target.getOutOfJailCards}
                          value={requestJailCards}
                          onChange={(e) =>
                            setRequestJailCards(
                              Math.max(
                                0,
                                Math.min(target.getOutOfJailCards, Number(e.target.value) || 0)
                              )
                            )
                          }
                          className="w-16 rounded border border-white/15 bg-[#091210] px-2 py-1 text-center font-mono"
                        />
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <p className="text-[11px] text-white/65">{target.name}&apos;s Properties</p>
                      <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
                        {targetProps.length === 0 ? (
                          <p className="text-[11px] italic text-white/35">No owned properties</p>
                        ) : (
                          targetProps.map((pr) => {
                            const tile = getTile(pr.tileId);
                            const locked = groupHasBuildings(pr.tileId);
                            const checked = requestTileIds.includes(pr.tileId);
                            return (
                              <button
                                key={pr.tileId}
                                type="button"
                                disabled={locked}
                                onClick={() => toggleId(requestTileIds, setRequestTileIds, pr.tileId)}
                                className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                                  checked
                                    ? 'border-amber-400 bg-amber-500/20 text-white'
                                    : 'border-white/10 bg-black/25 text-white/75 hover:border-white/25'
                                } disabled:cursor-not-allowed disabled:opacity-35`}
                              >
                                <span className="flex items-center gap-2 truncate">
                                  <span
                                    className="h-3 w-3 shrink-0 rounded-sm"
                                    style={{
                                      backgroundColor: tile.colorGroup
                                        ? COLOR_GROUP_HEX[tile.colorGroup]
                                        : '#64748b',
                                    }}
                                  />
                                  <span className="truncate">{tile.name}</span>
                                </span>
                                <span className="text-[10px] text-white/50">
                                  {locked ? 'Has Houses' : pr.mortgaged ? 'Mortg.' : `$${tile.price}`}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <input
                    type="text"
                    maxLength={100}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Optional negotiation note (e.g. Throw in 100?)"
                    className="min-w-0 flex-1 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-base text-white placeholder:text-white/35 focus:border-amber-400 focus:outline-none sm:text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (counterOfId) {
                        setCounterOfId(null);
                      } else {
                        dialogRef.current?.close();
                      }
                    }}
                    className="rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold text-white/75 hover:bg-white/10"
                  >
                    {counterOfId ? 'Cancel Counter' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSubmit()}
                    className="rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 px-5 py-2 text-xs font-bold text-stone-950 shadow hover:brightness-110"
                  >
                    {counterOfId ? 'Send Counter-Offer' : 'Send Trade Proposal'}
                  </button>
                </div>
              </div>
            )
          ) : (
            <div className="space-y-3">
              {pendingTrades.length === 0 ? (
                <p className="py-10 text-center text-xs text-white/50">
                  No pending trade proposals right now.
                </p>
              ) : (
                pendingTrades.map((tr) => {
                  const from = gameState?.players.find((p) => p.id === tr.fromPlayerId);
                  const to = gameState?.players.find((p) => p.id === tr.toPlayerId);
                  const isRecipient = tr.toPlayerId === playerId;
                  const isProposer = tr.fromPlayerId === playerId;

                  return (
                    <div
                      key={tr.id}
                      className="rounded-xl border border-amber-400/30 bg-black/35 p-4 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
                        <span>
                          <strong style={{ color: from?.color }}>{from?.name}</strong> ⇄{' '}
                          <strong style={{ color: to?.color }}>{to?.name}</strong>
                        </span>
                        <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                          {tr.revision && tr.revision > 1 ? `COUNTER v${tr.revision}` : 'PENDING'}
                        </span>
                      </div>

                      {tr.note && (
                        <p className="mt-2 rounded-lg border border-amber-400/20 bg-amber-500/10 px-2.5 py-1.5 text-[11px] italic text-amber-100">
                          &ldquo;{tr.note}&rdquo;
                        </p>
                      )}

                      <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
                        <div>
                          <p className="text-[11px] font-semibold text-emerald-300">
                            {from?.name} gives:
                          </p>
                          <ul className="mt-1 space-y-0.5 text-white/80">
                            {tr.offerCash > 0 && <li>• ${tr.offerCash} cash</li>}
                            {tr.offerJailCards > 0 && (
                              <li>• {tr.offerJailCards} Jail Pardon card(s)</li>
                            )}
                            {tr.offerTileIds.map((id) => (
                              <li key={id}>• {getTile(id).name}</li>
                            ))}
                            {tr.offerCash === 0 &&
                              tr.offerJailCards === 0 &&
                              tr.offerTileIds.length === 0 && (
                                <li className="italic text-white/40">Nothing</li>
                              )}
                          </ul>
                        </div>
                        <div>
                          <p className="text-[11px] font-semibold text-amber-300">
                            {to?.name} gives:
                          </p>
                          <ul className="mt-1 space-y-0.5 text-white/80">
                            {tr.requestCash > 0 && <li>• ${tr.requestCash} cash</li>}
                            {tr.requestJailCards > 0 && (
                              <li>• {tr.requestJailCards} Jail Pardon card(s)</li>
                            )}
                            {tr.requestTileIds.map((id) => (
                              <li key={id}>• {getTile(id).name}</li>
                            ))}
                            {tr.requestCash === 0 &&
                              tr.requestJailCards === 0 &&
                              tr.requestTileIds.length === 0 && (
                                <li className="italic text-white/40">Nothing</li>
                              )}
                          </ul>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap justify-end gap-2">
                        {isRecipient && (
                          <>
                            <button
                              type="button"
                              onClick={() => void declineTrade(tr.id)}
                              className="rounded-lg border border-rose-400/40 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                            >
                              Decline
                            </button>
                            <button
                              type="button"
                              onClick={() => startCounterOffer(tr)}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/45 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
                            >
                              <Repeat2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Counter-Offer
                            </button>
                            <button
                              type="button"
                              onClick={() => void acceptTrade(tr.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-stone-950 hover:bg-emerald-400"
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              Accept Swap
                            </button>
                          </>
                        )}
                        {isProposer && (
                          <button
                            type="button"
                            onClick={() => void cancelTrade(tr.id)}
                            className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white/75 hover:bg-white/10"
                          >
                            Cancel Offer
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
