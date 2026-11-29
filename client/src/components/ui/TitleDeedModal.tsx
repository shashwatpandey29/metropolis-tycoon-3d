'use client';

import { Building2, ChevronLeft, ChevronRight, Hammer, Landmark, X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { getThemedTile } from '../../network/mapThemes';
import {
  COLOR_GROUP_HEX,
  COLOR_GROUP_TILES,
} from '../../network/types';
import { useGameStore } from '../../network/useGameStore';

export function TitleDeedModal() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const selectedTileId = useGameStore((s) => s.selectedTileId);
  const setSelectedTileId = useGameStore((s) => s.setSelectedTileId);
  const gameState = useGameStore((s) => s.gameState);
  const playerId = useGameStore((s) => s.playerId);

  const buildStructure = useGameStore((s) => s.buildStructure);
  const sellStructure = useGameStore((s) => s.sellStructure);
  const mortgageProperty = useGameStore((s) => s.mortgageProperty);
  const unmortgageProperty = useGameStore((s) => s.unmortgageProperty);

  const isOpen = selectedTileId !== null && Boolean(gameState);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Native close listener + fallback for browsers lacking <dialog closedby="any">
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const onClose = () => {
      dialog.returnValue = '';
      setSelectedTileId(null);
    };
    dialog.addEventListener('close', onClose);

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
      pressedOutside = false;
    };

    const needsFallback =
      typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype);
    if (needsFallback) {
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
    }

    return () => {
      dialog.removeEventListener('close', onClose);
      if (needsFallback) {
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      }
    };
  }, [setSelectedTileId]);

  const tile =
    selectedTileId !== null
      ? getThemedTile(selectedTileId, gameState?.settings.mapThemeId)
      : null;
  const prop = selectedTileId !== null ? gameState?.properties[selectedTileId] : undefined;
  const owner = prop?.ownerId
    ? gameState?.players.find((p) => p.id === prop.ownerId)
    : undefined;
  const me = gameState?.players.find((p) => p.id === playerId);
  const isOwner = Boolean(owner && me && owner.id === me.id);

  // Client-side eligibility helpers (server remains final authority)
  const groupIds = tile?.colorGroup ? COLOR_GROUP_TILES[tile.colorGroup] : [];
  const ownsFullMonopoly =
    Boolean(isOwner && tile?.type === 'property' && tile.colorGroup) &&
    groupIds.every((id) => gameState?.properties[id]?.ownerId === playerId);
  const groupAnyMortgaged = groupIds.some((id) => gameState?.properties[id]?.mortgaged);
  const groupAnyBuildings = groupIds.some((id) => (gameState?.properties[id]?.houses ?? 0) > 0);
  const minHouses = groupIds.length
    ? Math.min(...groupIds.map((id) => gameState?.properties[id]?.houses ?? 0))
    : 0;
  const maxHouses = groupIds.length
    ? Math.max(...groupIds.map((id) => gameState?.properties[id]?.houses ?? 0))
    : 0;

  const evenBuild = gameState?.settings.evenBuild ?? true;
  const allowMortgage = gameState?.settings.allowMortgage ?? true;
  const skyscrapersEnabled = gameState?.settings.skyscrapersEnabled ?? false;
  const maxBuildLevel = skyscrapersEnabled ? 6 : 5;
  const isNextSkyscraper = prop?.houses === 5 && skyscrapersEnabled;
  const buildCostMult = gameState?.activeMarketEvent?.buildCostMultiplier ?? 1;
  const nextBuildCost = tile?.houseCost
    ? Math.max(10, Math.round((isNextSkyscraper ? tile.houseCost * 2 : tile.houseCost) * buildCostMult))
    : 0;
  const allHotelsInGroup =
    groupIds.length > 0 && groupIds.every((id) => (gameState?.properties[id]?.houses ?? 0) >= 5);

  const canBuild =
    Boolean(
      isOwner &&
        prop &&
        tile?.houseCost &&
        ownsFullMonopoly &&
        !groupAnyMortgaged &&
        prop.houses < maxBuildLevel &&
        (isNextSkyscraper
          ? allHotelsInGroup && (gameState?.skyscrapersRemaining ?? 0) > 0
          : !evenBuild || prop.houses === minHouses) &&
        me &&
        me.cash >= nextBuildCost &&
        gameState?.phase !== 'AUCTION'
    );
  const canSell = Boolean(
    isOwner &&
      prop &&
      prop.houses > 0 &&
      (!evenBuild || prop.houses === maxHouses) &&
      gameState?.phase !== 'AUCTION'
  );
  const canMortgage = Boolean(
    allowMortgage &&
      isOwner &&
      prop &&
      !prop.mortgaged &&
      !groupAnyBuildings &&
      gameState?.phase !== 'AUCTION'
  );
  const unmortgageCost = tile?.mortgageValue
    ? tile.mortgageValue + Math.ceil(tile.mortgageValue / 10)
    : 0;
  const canUnmortgage = Boolean(
    isOwner && prop?.mortgaged && me && me.cash >= unmortgageCost && gameState?.phase !== 'AUCTION'
  );

  const myOwnedTileIds = gameState && playerId
    ? Object.values(gameState.properties)
        .filter((p) => p.ownerId === playerId)
        .map((p) => p.tileId)
        .sort((a, b) => a - b)
    : [];

  const cycleOwned = (dir: -1 | 1) => {
    if (myOwnedTileIds.length === 0 || selectedTileId === null) return;
    const idx = myOwnedTileIds.indexOf(selectedTileId);
    const nextIdx =
      idx === -1 ? 0 : (idx + dir + myOwnedTileIds.length) % myOwnedTileIds.length;
    setSelectedTileId(myOwnedTileIds[nextIdx]);
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby={titleId}
      className="mt-dialog m-auto max-h-[88dvh] w-[min(94vw,400px)] overflow-y-auto overscroll-contain rounded-2xl border border-amber-400/40 bg-[#101916] p-0 text-amber-50 shadow-2xl"
    >
      {tile && (
        <div className="flex flex-col overflow-hidden rounded-2xl">
          {/* Colored Deed Header */}
          <div
            className="relative px-5 py-4 text-center"
            style={{
              backgroundColor: tile.colorGroup ? COLOR_GROUP_HEX[tile.colorGroup] : '#1c2b26',
            }}
          >
            <p className="text-[10px] font-bold tracking-[0.26em] text-white/85 uppercase">
              {tile.type === 'property'
                ? 'Title Deed'
                : tile.type === 'railroad'
                  ? 'Metropolis Rail Charter'
                  : tile.type === 'utility'
                    ? 'Municipal Utility'
                    : 'Board Landmark'}
            </p>
            <h1 id={titleId} className="mt-0.5 font-serif text-xl font-bold text-white drop-shadow">
              {tile.name}
            </h1>

            <button
              type="button"
              autoFocus
              onClick={() => dialogRef.current?.close()}
              aria-label="Close title deed inspector"
              className="absolute top-3 right-3 rounded-lg bg-black/35 p-1.5 text-white/90 transition hover:bg-black/60"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Deed Body */}
          <div className="space-y-4 p-5">
            {/* Ownership & Status Strip */}
            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-black/35 px-3.5 py-2 text-xs">
              <span className="text-white/60">Owner</span>
              {owner ? (
                <span className="flex items-center gap-1.5 font-bold" style={{ color: owner.color }}>
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: owner.color }}
                  />
                  {owner.name}
                  {prop?.mortgaged ? (
                    <span className="rounded bg-rose-500/25 px-1.5 py-0.5 text-[10px] text-rose-200">
                      MORTGAGED
                    </span>
                  ) : null}
                </span>
              ) : (
                <span className="font-semibold text-amber-200">
                  {tile.price ? `Bank ($${tile.price})` : 'Public Space'}
                </span>
              )}
            </div>

            {/* Rent Breakdown Table */}
            {tile.type === 'property' && tile.rent && (
              <div className="rounded-xl border border-amber-400/20 bg-black/25 p-3.5 text-xs">
                <div className="mb-2 flex items-center justify-between border-b border-white/10 pb-1.5 font-semibold text-amber-200">
                  <span>Rent Schedule</span>
                  <span className="font-mono">
                    {prop && prop.houses > 0
                      ? prop.houses === 5
                        ? '🏨 Hotel'
                        : `🏠 ×${prop.houses}`
                      : 'Unimproved'}
                  </span>
                </div>
                <dl className="space-y-1 font-mono tabular-nums">
                  <div className="flex justify-between text-white/80">
                    <dt>Base Rent</dt>
                    <dd>${tile.rent[0]}</dd>
                  </div>
                  <div className="flex justify-between text-amber-200/90">
                    <dt>Full Color Set (2×)</dt>
                    <dd>${tile.rent[0] * 2}</dd>
                  </div>
                  {[1, 2, 3, 4].map((h) => (
                    <div
                      key={h}
                      className={`flex justify-between ${
                        prop?.houses === h ? 'font-bold text-emerald-300' : 'text-white/75'
                      }`}
                    >
                      <dt>With {h} House{h > 1 ? 's' : ''}</dt>
                      <dd>${tile.rent![h]}</dd>
                    </div>
                  ))}
                  <div
                    className={`flex justify-between border-t border-white/10 pt-1 ${
                      prop?.houses === 5 ? 'font-bold text-rose-300' : 'text-amber-200'
                    }`}
                  >
                    <dt>With HOTEL</dt>
                    <dd>${tile.rent[5]}</dd>
                  </div>
                </dl>
                <div className="mt-3 flex justify-between border-t border-white/10 pt-2 text-[11px] text-white/65">
                  <span>House / Hotel Cost: ${tile.houseCost}</span>
                  <span>Mortgage: ${tile.mortgageValue}</span>
                </div>
              </div>
            )}

            {tile.type === 'railroad' && (
              <div className="rounded-xl border border-amber-400/20 bg-black/25 p-3.5 font-mono text-xs space-y-1.5">
                <div className="flex justify-between"><span>1 Railroad Owned</span><span>$25</span></div>
                <div className="flex justify-between"><span>2 Railroads Owned</span><span>$50</span></div>
                <div className="flex justify-between"><span>3 Railroads Owned</span><span>$100</span></div>
                <div className="flex justify-between text-amber-300 font-bold"><span>4 Railroads Owned</span><span>$200</span></div>
                <div className="border-t border-white/10 pt-1.5 text-[11px] text-white/60">
                  Mortgage Value: ${tile.mortgageValue}
                </div>
              </div>
            )}

            {tile.type === 'utility' && (
              <div className="rounded-xl border border-amber-400/20 bg-black/25 p-3.5 text-xs space-y-1.5 text-white/85">
                <p>• If 1 Utility is owned: rent is <strong className="text-amber-300">4×</strong> dice roll.</p>
                <p>• If both Utilities are owned: rent is <strong className="text-amber-300">10×</strong> dice roll.</p>
                <p className="border-t border-white/10 pt-1.5 font-mono text-[11px] text-white/60">
                  Mortgage Value: ${tile.mortgageValue}
                </p>
              </div>
            )}

            {!tile.price && (
              <p className="rounded-xl border border-white/10 bg-black/25 p-3.5 text-xs text-amber-100/80">
                {tile.type === 'go' && 'Collect $200 salary every time you pass or land on GO.'}
                {tile.type === 'jail' &&
                  'Visitors pass freely. Inmates escape by rolling doubles, paying $50 bail, or presenting a Pardon card.'}
                {tile.type === 'free_parking' &&
                  (gameState?.settings.freeParkingJackpot
                    ? `Grand Pavilion Jackpot is enabled — land here to claim $${gameState.freeParkingPot}!`
                    : 'A peaceful sanctuary in the heart of Metropolis. No fees or penalties.')}
                {tile.type === 'go_to_jail' &&
                  'Proceed directly to Ironworks Jail without passing GO or collecting $200.'}
                {tile.type === 'tax' && `Pay $${tile.taxAmount} assessment directly to the City Treasury.`}
                {tile.type === 'chance' && 'Draw the top Chance card and resolve its executive directive.'}
                {tile.type === 'community_chest' &&
                  'Draw the top Community Chest card for civic grants, refunds, or assessments.'}
              </p>
            )}

            {/* Owner Management Controls */}
            {isOwner && prop && (
              <div className="space-y-2 border-t border-white/10 pt-3">
                {tile.type === 'property' && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={!canBuild}
                      onClick={() => void buildStructure(tile.id)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-bold text-stone-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {prop.houses >= 5
                        ? `Skyscraper (${nextBuildCost})`
                        : prop.houses === 4
                          ? `Build Hotel (${nextBuildCost})`
                          : `Build House (${nextBuildCost})`}
                    </button>
                    <button
                      type="button"
                      disabled={!canSell}
                      onClick={() => void sellStructure(tile.id)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-100 transition hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <Hammer className="h-3.5 w-3.5" aria-hidden="true" />
                      Sell (+{prop.houses >= 6 ? tile.houseCost : Math.floor((tile.houseCost ?? 0) / 2)})
                    </button>
                  </div>
                )}

                {!prop.mortgaged ? (
                  <button
                    type="button"
                    disabled={!canMortgage}
                    onClick={() => void mortgageProperty(tile.id)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-200 transition hover:bg-rose-500/25 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <Landmark className="h-3.5 w-3.5" aria-hidden="true" />
                    Mortgage Property (+${tile.mortgageValue})
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!canUnmortgage}
                    onClick={() => void unmortgageProperty(tile.id)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-stone-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <Landmark className="h-3.5 w-3.5" aria-hidden="true" />
                    Unmortgage (-${unmortgageCost} incl. 10%)
                  </button>
                )}

                {tile.type === 'property' && !ownsFullMonopoly && (
                  <p className="text-center text-[11px] text-white/50">
                    Own all properties in this color group to unlock Houses &amp; Hotels.
                  </p>
                )}
              </div>
            )}

            {/* Quick Navigation Through Local Player's Portfolio */}
            {myOwnedTileIds.length > 1 && (
              <div className="flex items-center justify-between border-t border-white/10 pt-2 text-xs text-amber-200/80">
                <button
                  type="button"
                  onClick={() => cycleOwned(-1)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-white/10"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  Prev Deed
                </button>
                <span className="text-[11px] text-white/45">
                  Your Portfolio ({myOwnedTileIds.length})
                </span>
                <button
                  type="button"
                  onClick={() => cycleOwned(1)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-white/10"
                >
                  Next Deed
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
