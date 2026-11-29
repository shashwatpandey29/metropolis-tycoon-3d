import { randomInt } from 'node:crypto';
import type { ActiveMarketEvent } from './types.js';

type MarketEventTemplate = Omit<ActiveMarketEvent, 'id' | 'turnsRemaining'>;

export const MARKET_EVENT_DECK: readonly MarketEventTemplate[] = [
  {
    title: 'Real Estate Boom',
    description: 'Citywide property rents surge +25%!',
    emoji: '📈',
    rentMultiplier: 1.25,
  },
  {
    title: 'Construction Tax Holiday',
    description: 'Houses, Hotels & Skyscrapers cost 30% less to build!',
    emoji: '🏗️',
    buildCostMultiplier: 0.7,
  },
  {
    title: 'Metro Transit Strike',
    description: 'Railroads & transit hubs collect 0 rent during the strike.',
    emoji: '🚇',
    railroadRentMultiplier: 0,
  },
  {
    title: 'Civic Tax Relief',
    description: 'All city Income & Luxury Tax tiles are waived (0 tax)!',
    emoji: '🏛️',
    taxMultiplier: 0,
  },
  {
    title: 'Festival Tourism Surge',
    description: 'Passing GO pays an extra +100 bonus dividend!',
    emoji: '🎉',
    goSalaryBonus: 100,
  },
  {
    title: 'High-Roller Rent Wave',
    description: 'All property rents increase +20% for 3 rounds!',
    emoji: '💎',
    rentMultiplier: 1.2,
  },
];

export function rollNextMarketEvent(
  previousTitle?: string,
  durationTurns = 6
): ActiveMarketEvent {
  const candidates = MARKET_EVENT_DECK.filter((e) => e.title !== previousTitle);
  const chosen = candidates[randomInt(0, candidates.length)] ?? MARKET_EVENT_DECK[0];
  return {
    ...chosen,
    id: `mkt_${Date.now()}_${randomInt(1000, 9999)}`,
    turnsRemaining: durationTurns,
  };
}
