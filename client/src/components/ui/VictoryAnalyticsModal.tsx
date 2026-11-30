'use client';

import { Award, BarChart3, Trophy, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef } from 'react';
import { getClientTheme } from '../../network/mapThemes';
import { useGameStore } from '../../network/useGameStore';
import { TokenIcon } from './TokenIcon';

interface SuperlativeAward {
  emoji: string;
  title: string;
  playerName: string;
  playerColor: string;
  metric: string;
}

export function VictoryAnalyticsModal() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const gameState = useGameStore((s) => s.gameState);
  const analyticsModalOpen = useGameStore((s) => s.analyticsModalOpen);
  const setAnalyticsModalOpen = useGameStore((s) => s.setAnalyticsModalOpen);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (analyticsModalOpen && !dialog.open) {
      dialog.showModal();
    } else if (!analyticsModalOpen && dialog.open) {
      dialog.close();
    }
  }, [analyticsModalOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onClose = () => {
      dialog.returnValue = '';
      setAnalyticsModalOpen(false);
    };
    dialog.addEventListener('close', onClose);
    return () => dialog.removeEventListener('close', onClose);
  }, [setAnalyticsModalOpen]);

  const cur = getClientTheme(gameState?.settings.mapThemeId).currencySymbol;
  const players = gameState?.players ?? [];
  const history = gameState?.turnHistory ?? [];
  const statsMap = gameState?.matchStats ?? {};

  const chartGeometry = useMemo(() => {
    const W = 560;
    const H = 210;
    const padL = 52;
    const padR = 18;
    const padT = 16;
    const padB = 28;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;

    const points =
      history.length > 0
        ? history
        : [
            {
              turn: gameState?.turnNumber ?? 1,
              netWorths: Object.fromEntries(players.map((p) => [p.id, p.netWorth])),
            },
          ];

    let maxVal = 2000;
    for (const pt of points) {
      for (const v of Object.values(pt.netWorths)) {
        if (v > maxVal) maxVal = v;
      }
    }
    maxVal = Math.ceil(maxVal / 500) * 500;

    const xForIndex = (idx: number) =>
      points.length <= 1 ? padL + innerW / 2 : padL + (idx / (points.length - 1)) * innerW;
    const yForVal = (val: number) => padT + innerH - (Math.max(0, val) / maxVal) * innerH;

    const series = players.map((p) => {
      const coords = points.map((pt, i) => ({
        x: xForIndex(i),
        y: yForVal(pt.netWorths[p.id] ?? 0),
        val: pt.netWorths[p.id] ?? 0,
      }));
      const pathD = coords
        .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
        .join(' ');
      return { player: p, coords, pathD };
    });

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((frac) => ({
      val: Math.round(maxVal * frac),
      y: yForVal(maxVal * frac),
    }));

    return { W, H, padL, padR, padT, padB, series, yTicks, points };
  }, [history, players, gameState?.turnNumber]);

  const awards = useMemo<SuperlativeAward[]>(() => {
    const list: SuperlativeAward[] = [];
    const pickBest = (
      selector: (id: string) => number,
      emoji: string,
      title: string,
      fmt: (v: number) => string
    ) => {
      let bestP: (typeof players)[number] | null = null;
      let bestVal = 0;
      for (const p of players) {
        const v = selector(p.id);
        if (v > bestVal) {
          bestVal = v;
          bestP = p;
        }
      }
      if (bestP && bestVal > 0) {
        list.push({
          emoji,
          title,
          playerName: bestP.name,
          playerColor: bestP.color,
          metric: fmt(bestVal),
        });
      }
    };

    pickBest(
      (id) => statsMap[id]?.rentCollected ?? 0,
      '💰',
      'Ruthless Landlord',
      (v) => `${cur}${v.toLocaleString()} collected`
    );
    pickBest(
      (id) => statsMap[id]?.biggestSingleRent ?? 0,
      '💥',
      'Biggest Rent Hit',
      (v) => `${cur}${v.toLocaleString()} in 1 turn`
    );
    pickBest(
      (id) => statsMap[id]?.structuresBuilt ?? 0,
      '🏗️',
      'Master Architect',
      (v) => `${v} built`
    );
    pickBest(
      (id) => statsMap[id]?.tradesCompleted ?? 0,
      '🤝',
      'Deal Shark',
      (v) => `${v} trade${v === 1 ? '' : 's'}`
    );
    pickBest(
      (id) => statsMap[id]?.auctionsWon ?? 0,
      '🔨',
      'Auction Hammer',
      (v) => `${v} won`
    );
    pickBest(
      (id) => statsMap[id]?.jailVisits ?? 0,
      '🚔',
      'Prison Regular',
      (v) => `${v} arrest${v === 1 ? '' : 's'}`
    );

    return list;
  }, [players, statsMap, cur]);

  if (!gameState) return null;

  const ranked = [...players].sort((a, b) => {
    if (a.isBankrupt !== b.isBankrupt) return a.isBankrupt ? 1 : -1;
    return b.netWorth - a.netWorth;
  });

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby={titleId}
      className="mt-dialog m-auto max-h-[90dvh] w-[min(95vw,740px)] overflow-y-auto overscroll-contain rounded-2xl border border-amber-400/40 bg-gradient-to-b from-[#13211d] to-[#0a1210] p-0 text-amber-50 shadow-2xl"
    >
      <div className="p-4 sm:p-6">
        <div className="flex items-center justify-between border-b border-amber-400/20 pb-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-emerald-400" aria-hidden="true" />
            <h1 id={titleId} className="font-serif text-lg font-bold text-amber-100 sm:text-xl">
              Match Economy &amp; Net Worth Timeline
            </h1>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close analytics"
            className="mt-micro rounded-lg p-1.5 text-white/65 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Interactive Zero-Dependency SVG Net Worth Graph */}
        <div className="mt-4 rounded-xl border border-white/10 bg-black/35 p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold tracking-wider text-amber-300 uppercase">
              Net Worth Trajectory (Turns 1–{gameState.turnNumber})
            </span>
            <div className="flex flex-wrap gap-2">
              {players.map((p) => (
                <span key={p.id} className="inline-flex items-center gap-1 text-[11px] font-semibold">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: p.color }}
                  />
                  <span style={{ color: p.color }}>{p.name}</span>
                </span>
              ))}
            </div>
          </div>

          <svg
            viewBox={`0 0 ${chartGeometry.W} ${chartGeometry.H}`}
            className="h-48 w-full overflow-visible sm:h-56"
            role="img"
            aria-label="Net worth timeline chart"
          >
            {chartGeometry.yTicks.map((tk, i) => (
              <g key={i}>
                <line
                  x1={chartGeometry.padL}
                  x2={chartGeometry.W - chartGeometry.padR}
                  y1={tk.y}
                  y2={tk.y}
                  stroke="rgba(255,255,255,0.09)"
                  strokeDasharray="3 3"
                />
                <text
                  x={chartGeometry.padL - 8}
                  y={tk.y + 3}
                  textAnchor="end"
                  fill="rgba(255,243,199,0.55)"
                  fontSize="10"
                  fontFamily="monospace"
                >
                  {cur}
                  {tk.val}
                </text>
              </g>
            ))}

            {chartGeometry.series.map(({ player, coords, pathD }) => (
              <g key={player.id}>
                <path
                  d={pathD}
                  fill="none"
                  stroke={player.color}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {coords.length > 0 && (
                  <circle
                    cx={coords[coords.length - 1].x}
                    cy={coords[coords.length - 1].y}
                    r="4"
                    fill={player.color}
                    stroke="#0a1210"
                    strokeWidth="1.5"
                  />
                )}
              </g>
            ))}
          </svg>
        </div>

        {/* Superlative Awards */}
        {awards.length > 0 && (
          <div className="mt-4">
            <h2 className="mb-2 flex items-center gap-1.5 text-xs font-bold tracking-wider text-amber-300 uppercase">
              <Award className="h-4 w-4" aria-hidden="true" />
              Table Superlatives
            </h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {awards.map((a, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-amber-400/20 bg-black/30 p-2.5"
                >
                  <div className="text-base">{a.emoji}</div>
                  <p className="text-[11px] font-bold text-amber-100">{a.title}</p>
                  <p className="truncate text-xs font-extrabold" style={{ color: a.playerColor }}>
                    {a.playerName}
                  </p>
                  <p className="font-mono text-[10px] text-white/60">{a.metric}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Standings Breakdown Table */}
        <div className="mt-4 overflow-x-auto rounded-xl border border-white/10 bg-black/30">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/10 bg-black/30 text-[10px] tracking-wider text-amber-200/70 uppercase">
              <tr>
                <th className="px-3 py-2">Player</th>
                <th className="px-2 py-2 text-right">Cash</th>
                <th className="px-2 py-2 text-right">Net Worth</th>
                <th className="px-2 py-2 text-right">Rent +</th>
                <th className="px-2 py-2 text-right">Builds</th>
                <th className="px-2 py-2 text-right">Trades</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {ranked.map((p, idx) => {
                const st = statsMap[p.id];
                return (
                  <tr key={p.id} className={p.isBankrupt ? 'opacity-50' : ''}>
                    <td className="px-3 py-2 font-semibold">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="text-white/45">#{idx + 1}</span>
                        <TokenIcon token={p.token} size={20} />
                        <span style={{ color: p.color }}>{p.name}</span>
                      </span>
                      {gameState.winnerId === p.id && (
                        <Trophy
                          className="ml-1 inline h-3.5 w-3.5 text-amber-400"
                          aria-label="Winner"
                        />
                      )}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-emerald-300">
                      {cur}
                      {p.cash.toLocaleString()}
                    </td>
                    <td className="px-2 py-2 text-right font-mono font-bold text-amber-200">
                      {cur}
                      {p.netWorth.toLocaleString()}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-white/80">
                      {cur}
                      {(st?.rentCollected ?? 0).toLocaleString()}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-white/80">
                      {st?.structuresBuilt ?? 0}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-white/80">
                      {st?.tradesCompleted ?? 0}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </dialog>
  );
}
