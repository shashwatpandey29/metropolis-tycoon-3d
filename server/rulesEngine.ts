import { randomBytes, randomInt } from 'node:crypto';
import {
  BOARD_TILES,
  CHANCE_CARDS,
  COLOR_GROUP_TILES,
  COMMUNITY_CHEST_CARDS,
  getTile,
  isPurchasableTile,
} from './boardData.js';
import type {
  ColorGroup,
  GameState,
  PlayerState,
  PropertyState,
  SpeedDieFace,
  TradeOffer,
} from './types.js';

export const GO_SALARY = 200;
export const JAIL_TILE = 10;
export const JAIL_BAIL = 50;
export const TOTAL_HOUSES_BANK = 32;
export const TOTAL_HOTELS_BANK = 12;
export const TOTAL_SKYSCRAPERS_BANK = 4;

const SPEED_DIE_FACES: readonly SpeedDieFace[] = [1, 2, 3, 'MR_MONOPOLY', 'MR_MONOPOLY', 'BUS'];

export function rollServerDice(speedDieEnabled = false): {
  d1: number;
  d2: number;
  speedDie?: SpeedDieFace;
  total: number;
  isDoubles: boolean;
  isTriples: boolean;
} {
  const d1 = randomInt(1, 7);
  const d2 = randomInt(1, 7);
  const isDoubles = d1 === d2;
  if (!speedDieEnabled) {
    return { d1, d2, total: d1 + d2, isDoubles, isTriples: false };
  }
  const speedDie = SPEED_DIE_FACES[randomInt(0, SPEED_DIE_FACES.length)];
  const bonus = typeof speedDie === 'number' ? speedDie : 0;
  const isTriples = typeof speedDie === 'number' && d1 === d2 && d1 === speedDie;
  return {
    d1,
    d2,
    speedDie,
    total: d1 + d2 + bonus,
    isDoubles,
    isTriples,
  };
}

/**
 * Official Speed Die Mr. Monopoly jump target:
 * 1) Next unowned purchasable tile ahead of `fromPos`
 * 2) If all purchasable tiles are owned, next opponent-owned unmortgaged tile ahead of `fromPos`
 */
export function findNextMrMonopolyTarget(
  state: GameState,
  playerId: string,
  fromPos: number
): { tileId: number; passedGo: boolean } | null {
  for (let step = 1; step <= 40; step++) {
    const id = (fromPos + step) % 40;
    const prop = state.properties[id];
    if (prop && prop.ownerId === null) {
      return { tileId: id, passedGo: fromPos + step >= 40 };
    }
  }
  for (let step = 1; step <= 40; step++) {
    const id = (fromPos + step) % 40;
    const prop = state.properties[id];
    if (prop && prop.ownerId && prop.ownerId !== playerId && !prop.mortgaged) {
      return { tileId: id, passedGo: fromPos + step >= 40 };
    }
  }
  return null;
}

export function shuffleDeck<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += alphabet[randomInt(0, alphabet.length)];
  }
  return code;
}

export function generateToken(bytes = 20): string {
  return randomBytes(bytes).toString('hex');
}

export function createInitialProperties(): Record<number, PropertyState> {
  const properties: Record<number, PropertyState> = {};
  for (const tile of BOARD_TILES) {
    if (isPurchasableTile(tile)) {
      properties[tile.id] = {
        tileId: tile.id,
        ownerId: null,
        houses: 0,
        mortgaged: false,
      };
    }
  }
  return properties;
}

export function createShuffledDecks(): { chanceDeck: string[]; communityDeck: string[] } {
  return {
    chanceDeck: shuffleDeck(CHANCE_CARDS.map((c) => c.id)),
    communityDeck: shuffleDeck(COMMUNITY_CHEST_CARDS.map((c) => c.id)),
  };
}

export function getPlayer(state: GameState, playerId: string): PlayerState | undefined {
  return state.players.find((p) => p.id === playerId);
}

export function getOwnedTiles(state: GameState, playerId: string): PropertyState[] {
  return Object.values(state.properties).filter((p) => p.ownerId === playerId);
}

export function countOwnedInGroup(
  state: GameState,
  playerId: string,
  group: ColorGroup
): number {
  const ids = COLOR_GROUP_TILES[group];
  let count = 0;
  for (const id of ids) {
    if (state.properties[id]?.ownerId === playerId) count++;
  }
  return count;
}

export function hasColorMonopoly(
  state: GameState,
  playerId: string,
  group: ColorGroup
): boolean {
  if (group === 'railroad' || group === 'utility') return false;
  const ids = COLOR_GROUP_TILES[group];
  return ids.every((id) => state.properties[id]?.ownerId === playerId);
}

export function groupHasAnyBuildings(state: GameState, group: ColorGroup): boolean {
  if (group === 'railroad' || group === 'utility') return false;
  return COLOR_GROUP_TILES[group].some((id) => (state.properties[id]?.houses ?? 0) > 0);
}

export function groupHasAnyMortgaged(state: GameState, group: ColorGroup): boolean {
  return COLOR_GROUP_TILES[group].some((id) => state.properties[id]?.mortgaged === true);
}

export interface ValidationResult {
  valid: boolean;
  reason?: string;
}

export function getEffectiveBuildCost(state: GameState, baseCost: number, isSkyscraper: boolean): number {
  const raw = isSkyscraper ? baseCost * 2 : baseCost;
  const mult = state.activeMarketEvent?.buildCostMultiplier ?? 1;
  return Math.max(10, Math.round(raw * mult));
}

export function canBuildStructure(
  state: GameState,
  playerId: string,
  tileId: number
): ValidationResult {
  const player = getPlayer(state, playerId);
  if (!player || player.isBankrupt) return { valid: false, reason: 'Player is not active.' };

  const tile = getTile(tileId);
  const prop = state.properties[tileId];
  if (!prop || tile.type !== 'property' || !tile.colorGroup || !tile.houseCost) {
    return { valid: false, reason: 'Structures can only be built on color street properties.' };
  }
  if (prop.ownerId !== playerId) {
    return { valid: false, reason: 'You do not own this property.' };
  }
  if (prop.mortgaged) {
    return { valid: false, reason: 'Cannot build on a mortgaged property.' };
  }
  if (!hasColorMonopoly(state, playerId, tile.colorGroup)) {
    return { valid: false, reason: 'You must own the complete color set to build.' };
  }
  if (groupHasAnyMortgaged(state, tile.colorGroup)) {
    return { valid: false, reason: 'Unmortgage all properties in this color group before building.' };
  }
  const maxLevel = state.settings.skyscrapersEnabled ? 6 : 5;
  if (prop.houses >= maxLevel) {
    return {
      valid: false,
      reason:
        maxLevel === 6
          ? 'This property already has a Landmark Skyscraper.'
          : 'This property already has a Hotel.',
    };
  }

  const groupIds = COLOR_GROUP_TILES[tile.colorGroup];
  if (prop.houses === 5) {
    const allHotels = groupIds.every((id) => (state.properties[id]?.houses ?? 0) >= 5);
    if (!allHotels) {
      return {
        valid: false,
        reason: 'Every property in this color set needs a Hotel before building a Skyscraper.',
      };
    }
    if ((state.skyscrapersRemaining ?? 0) <= 0) {
      return { valid: false, reason: 'No Skyscrapers remaining in the Bank supply.' };
    }
  } else if (state.settings.evenBuild) {
    const minHouses = Math.min(...groupIds.map((id) => state.properties[id]?.houses ?? 0));
    if (prop.houses > minHouses) {
      return {
        valid: false,
        reason: 'Even-building rule: build on other properties in this color set first.',
      };
    }
  }

  if (prop.houses < 4 && state.housesRemaining <= 0) {
    return { valid: false, reason: 'No Houses remaining in the Bank supply.' };
  }
  if (prop.houses === 4 && state.hotelsRemaining <= 0) {
    return { valid: false, reason: 'No Hotels remaining in the Bank supply.' };
  }

  const isSkyscraper = prop.houses === 5;
  const cost = getEffectiveBuildCost(state, tile.houseCost, isSkyscraper);
  if (player.cash < cost) {
    return { valid: false, reason: `Insufficient funds (need ${cost}).` };
  }

  return { valid: true };
}

export function applyBuildStructure(
  state: GameState,
  playerId: string,
  tileId: number
): { ok: boolean; error?: string; isHotel?: boolean; isSkyscraper?: boolean; cost?: number } {
  const check = canBuildStructure(state, playerId, tileId);
  if (!check.valid) return { ok: false, error: check.reason };

  const player = getPlayer(state, playerId)!;
  const tile = getTile(tileId);
  const prop = state.properties[tileId];
  const isSkyscraper = prop.houses === 5;
  const isHotel = prop.houses === 4;
  const cost = getEffectiveBuildCost(state, tile.houseCost!, isSkyscraper);

  player.cash -= cost;
  if (isSkyscraper) {
    prop.houses = 6;
    state.skyscrapersRemaining = Math.max(0, (state.skyscrapersRemaining ?? TOTAL_SKYSCRAPERS_BANK) - 1);
  } else if (isHotel) {
    prop.houses = 5;
    state.hotelsRemaining -= 1;
    state.housesRemaining = Math.min(TOTAL_HOUSES_BANK, state.housesRemaining + 4);
  } else {
    prop.houses += 1;
    state.housesRemaining -= 1;
  }

  recomputeAllNetWorths(state);
  return { ok: true, isHotel, isSkyscraper, cost };
}

export function canSellStructure(
  state: GameState,
  playerId: string,
  tileId: number
): ValidationResult {
  const player = getPlayer(state, playerId);
  if (!player || player.isBankrupt) return { valid: false, reason: 'Player is not active.' };

  const tile = getTile(tileId);
  const prop = state.properties[tileId];
  if (!prop || tile.type !== 'property' || !tile.colorGroup || !tile.houseCost) {
    return { valid: false, reason: 'This property cannot have structures.' };
  }
  if (prop.ownerId !== playerId) {
    return { valid: false, reason: 'You do not own this property.' };
  }
  if (prop.houses <= 0) {
    return { valid: false, reason: 'No structures to sell on this property.' };
  }

  if (state.settings.evenBuild) {
    const groupIds = COLOR_GROUP_TILES[tile.colorGroup];
    const maxHouses = Math.max(...groupIds.map((id) => state.properties[id]?.houses ?? 0));
    if (prop.houses < maxHouses) {
      return {
        valid: false,
        reason: 'Even-selling rule: sell from properties with more structures in this set first.',
      };
    }
  }

  return { valid: true };
}

export function applySellStructure(
  state: GameState,
  playerId: string,
  tileId: number
): { ok: boolean; error?: string; refund?: number; wasHotel?: boolean; wasSkyscraper?: boolean } {
  const check = canSellStructure(state, playerId, tileId);
  if (!check.valid) return { ok: false, error: check.reason };

  const player = getPlayer(state, playerId)!;
  const tile = getTile(tileId);
  const prop = state.properties[tileId];
  const halfCost = Math.floor(tile.houseCost! / 2);
  const wasSkyscraper = prop.houses >= 6;
  const wasHotel = prop.houses === 5;

  let refund = halfCost;
  if (wasSkyscraper) {
    prop.houses = 5;
    state.skyscrapersRemaining = Math.min(
      TOTAL_SKYSCRAPERS_BANK,
      (state.skyscrapersRemaining ?? 0) + 1
    );
    refund = tile.houseCost!; // 50% of 2x build cost
  } else if (wasHotel) {
    state.hotelsRemaining = Math.min(TOTAL_HOTELS_BANK, state.hotelsRemaining + 1);
    const availableHouses = Math.min(4, state.housesRemaining);
    state.housesRemaining -= availableHouses;
    const levelsSold = 5 - availableHouses;
    refund = levelsSold * halfCost;
    prop.houses = availableHouses;
  } else {
    prop.houses -= 1;
    state.housesRemaining = Math.min(TOTAL_HOUSES_BANK, state.housesRemaining + 1);
  }

  player.cash += refund;
  recomputeAllNetWorths(state);
  return { ok: true, refund, wasHotel, wasSkyscraper };
}

export function canMortgageProperty(
  state: GameState,
  playerId: string,
  tileId: number
): ValidationResult {
  if (!state.settings.allowMortgage) {
    return { valid: false, reason: 'Mortgaging is disabled by room rules.' };
  }
  const player = getPlayer(state, playerId);
  if (!player || player.isBankrupt) return { valid: false, reason: 'Player is not active.' };

  const tile = getTile(tileId);
  const prop = state.properties[tileId];
  if (!prop || !tile.mortgageValue) {
    return { valid: false, reason: 'This tile cannot be mortgaged.' };
  }
  if (prop.ownerId !== playerId) {
    return { valid: false, reason: 'You do not own this property.' };
  }
  if (prop.mortgaged) {
    return { valid: false, reason: 'Property is already mortgaged.' };
  }
  if (tile.colorGroup && groupHasAnyBuildings(state, tile.colorGroup)) {
    return {
      valid: false,
      reason: 'Sell all Houses/Hotels in this color group before mortgaging.',
    };
  }
  return { valid: true };
}

export function applyMortgageProperty(
  state: GameState,
  playerId: string,
  tileId: number
): { ok: boolean; error?: string; payout?: number } {
  const check = canMortgageProperty(state, playerId, tileId);
  if (!check.valid) return { ok: false, error: check.reason };

  const player = getPlayer(state, playerId)!;
  const tile = getTile(tileId);
  const prop = state.properties[tileId];
  const payout = tile.mortgageValue!;

  prop.mortgaged = true;
  player.cash += payout;
  recomputeAllNetWorths(state);
  return { ok: true, payout };
}

export function getUnmortgageCost(tileId: number): number {
  const tile = getTile(tileId);
  return tile.mortgageValue ? tile.mortgageValue + Math.ceil(tile.mortgageValue / 10) : 0;
}

export function canUnmortgageProperty(
  state: GameState,
  playerId: string,
  tileId: number
): ValidationResult {
  const player = getPlayer(state, playerId);
  if (!player || player.isBankrupt) return { valid: false, reason: 'Player is not active.' };

  const prop = state.properties[tileId];
  if (!prop) return { valid: false, reason: 'Invalid property.' };
  if (prop.ownerId !== playerId) return { valid: false, reason: 'You do not own this property.' };
  if (!prop.mortgaged) return { valid: false, reason: 'Property is not mortgaged.' };

  const cost = getUnmortgageCost(tileId);
  if (player.cash < cost) {
    return { valid: false, reason: `Need $${cost} (10% interest) to unmortgage.` };
  }
  return { valid: true };
}

export function applyUnmortgageProperty(
  state: GameState,
  playerId: string,
  tileId: number
): { ok: boolean; error?: string; cost?: number } {
  const check = canUnmortgageProperty(state, playerId, tileId);
  if (!check.valid) return { ok: false, error: check.reason };

  const player = getPlayer(state, playerId)!;
  const prop = state.properties[tileId];
  const cost = getUnmortgageCost(tileId);

  prop.mortgaged = false;
  player.cash -= cost;
  recomputeAllNetWorths(state);
  return { ok: true, cost };
}

export function calculateRent(
  state: GameState,
  tileId: number,
  diceTotal: number,
  cardMultiplier?: number
): number {
  const tile = getTile(tileId);
  const prop = state.properties[tileId];
  if (!prop || !prop.ownerId || prop.mortgaged) return 0;

  // Richup.io rule: No Rent in Prison
  if (state.settings.noRentInJail) {
    const owner = getPlayer(state, prop.ownerId);
    if (owner?.inJail) return 0;
  }

  const mkt = state.activeMarketEvent;

  if (tile.type === 'property' && tile.rent && tile.colorGroup) {
    let baseRent: number;
    if (prop.houses >= 6) {
      baseRent = Math.round(tile.rent[5] * 1.5);
    } else if (prop.houses > 0) {
      baseRent = tile.rent[Math.min(5, prop.houses)];
    } else {
      const monopoly = hasColorMonopoly(state, prop.ownerId, tile.colorGroup);
      baseRent = monopoly && state.settings.doubleRentFullSet ? tile.rent[0] * 2 : tile.rent[0];
    }
    return Math.round(baseRent * (mkt?.rentMultiplier ?? 1));
  }

  if (tile.type === 'railroad') {
    if (mkt?.railroadRentMultiplier === 0) return 0;
    const ownedRailroads = countOwnedInGroup(state, prop.ownerId, 'railroad');
    const base = 25 * Math.pow(2, Math.max(0, ownedRailroads - 1));
    return Math.round(base * (cardMultiplier ?? 1) * (mkt?.railroadRentMultiplier ?? mkt?.rentMultiplier ?? 1));
  }

  if (tile.type === 'utility') {
    const ownedUtilities = countOwnedInGroup(state, prop.ownerId, 'utility');
    const mult = cardMultiplier ?? (ownedUtilities >= 2 ? 10 : 4);
    return Math.round(Math.max(2, diceTotal) * mult * (mkt?.rentMultiplier ?? 1));
  }

  return 0;
}

export function validateTradeOffer(
  state: GameState,
  offer: Omit<TradeOffer, 'id' | 'status' | 'createdAt'>
): ValidationResult {
  if (offer.fromPlayerId === offer.toPlayerId) {
    return { valid: false, reason: 'Cannot trade with yourself.' };
  }
  const from = getPlayer(state, offer.fromPlayerId);
  const to = getPlayer(state, offer.toPlayerId);
  if (!from || !to || from.isBankrupt || to.isBankrupt) {
    return { valid: false, reason: 'Both traders must be active players.' };
  }

  if (
    !Number.isInteger(offer.offerCash) ||
    !Number.isInteger(offer.requestCash) ||
    offer.offerCash < 0 ||
    offer.requestCash < 0
  ) {
    return { valid: false, reason: 'Cash amounts must be non-negative whole numbers.' };
  }
  if (offer.offerCash > from.cash) {
    return { valid: false, reason: `${from.name} does not have $${offer.offerCash}.` };
  }
  if (offer.requestCash > to.cash) {
    return { valid: false, reason: `${to.name} does not have $${offer.requestCash}.` };
  }

  if (
    offer.offerJailCards < 0 ||
    offer.requestJailCards < 0 ||
    offer.offerJailCards > from.getOutOfJailCards ||
    offer.requestJailCards > to.getOutOfJailCards
  ) {
    return { valid: false, reason: 'Invalid Get Out of Jail Free card count.' };
  }

  const offerSet = new Set(offer.offerTileIds);
  const requestSet = new Set(offer.requestTileIds);
  if (
    offerSet.size !== offer.offerTileIds.length ||
    requestSet.size !== offer.requestTileIds.length
  ) {
    return { valid: false, reason: 'Duplicate properties in trade offer.' };
  }

  const totalItems =
    offer.offerCash +
    offer.requestCash +
    offer.offerTileIds.length +
    offer.requestTileIds.length +
    offer.offerJailCards +
    offer.requestJailCards;
  if (totalItems === 0) {
    return { valid: false, reason: 'Trade must include at least one item.' };
  }

  for (const tileId of offer.offerTileIds) {
    const prop = state.properties[tileId];
    const tile = getTile(tileId);
    if (!prop || prop.ownerId !== from.id) {
      return { valid: false, reason: `${from.name} does not own ${tile.name}.` };
    }
    if (tile.colorGroup && groupHasAnyBuildings(state, tile.colorGroup)) {
      return {
        valid: false,
        reason: `Sell all buildings in ${tile.name}'s color set before trading it.`,
      };
    }
  }

  for (const tileId of offer.requestTileIds) {
    const prop = state.properties[tileId];
    const tile = getTile(tileId);
    if (!prop || prop.ownerId !== to.id) {
      return { valid: false, reason: `${to.name} does not own ${tile.name}.` };
    }
    if (tile.colorGroup && groupHasAnyBuildings(state, tile.colorGroup)) {
      return {
        valid: false,
        reason: `${to.name} must sell buildings in ${tile.name}'s color set before trading it.`,
      };
    }
  }

  return { valid: true };
}

export function executeTradeSwap(state: GameState, offer: TradeOffer): ValidationResult {
  const check = validateTradeOffer(state, offer);
  if (!check.valid) return check;

  const from = getPlayer(state, offer.fromPlayerId)!;
  const to = getPlayer(state, offer.toPlayerId)!;

  from.cash = from.cash - offer.offerCash + offer.requestCash;
  to.cash = to.cash - offer.requestCash + offer.offerCash;

  from.getOutOfJailCards = from.getOutOfJailCards - offer.offerJailCards + offer.requestJailCards;
  to.getOutOfJailCards = to.getOutOfJailCards - offer.requestJailCards + offer.offerJailCards;

  for (const tileId of offer.offerTileIds) {
    state.properties[tileId].ownerId = to.id;
  }
  for (const tileId of offer.requestTileIds) {
    state.properties[tileId].ownerId = from.id;
  }

  recomputeAllNetWorths(state);
  return { valid: true };
}

export function computeNetWorth(state: GameState, playerId: string): number {
  const player = getPlayer(state, playerId);
  if (!player || player.isBankrupt) return 0;

  let total = player.cash;
  for (const prop of Object.values(state.properties)) {
    if (prop.ownerId !== playerId) continue;
    const tile = getTile(prop.tileId);
    total += prop.mortgaged ? (tile.mortgageValue ?? 0) : (tile.price ?? 0);
    if (prop.houses > 0 && tile.houseCost) {
      total += prop.houses * tile.houseCost;
    }
  }
  return total;
}

export function recomputeAllNetWorths(state: GameState): void {
  for (const p of state.players) {
    p.netWorth = computeNetWorth(state, p.id);
  }
}

export function computeMaxLiquidationCash(state: GameState, playerId: string): number {
  const player = getPlayer(state, playerId);
  if (!player || player.isBankrupt) return 0;

  let possible = player.cash;
  for (const prop of Object.values(state.properties)) {
    if (prop.ownerId !== playerId) continue;
    const tile = getTile(prop.tileId);
    if (prop.houses > 0 && tile.houseCost) {
      possible += prop.houses * Math.floor(tile.houseCost / 2);
    }
    if (state.settings.allowMortgage && !prop.mortgaged && tile.mortgageValue) {
      possible += tile.mortgageValue;
    }
  }
  return possible;
}

export function computeRepairsCost(
  state: GameState,
  playerId: string,
  perHouse: number,
  perHotel: number
): { houses: number; hotels: number; total: number } {
  let houses = 0;
  let hotels = 0;
  for (const prop of Object.values(state.properties)) {
    if (prop.ownerId !== playerId) continue;
    if (prop.houses === 5) hotels += 1;
    else if (prop.houses > 0) houses += prop.houses;
  }
  return { houses, hotels, total: houses * perHouse + hotels * perHotel };
}

export function resolveBankruptcy(
  state: GameState,
  debtorId: string,
  creditorId: string | 'BANK'
): { winnerId: string | null } {
  const debtor = getPlayer(state, debtorId);
  if (!debtor || debtor.isBankrupt) {
    return { winnerId: state.winnerId };
  }

  let buildingLiquidation = 0;
  for (const prop of Object.values(state.properties)) {
    if (prop.ownerId !== debtorId) continue;
    const tile = getTile(prop.tileId);
    if (prop.houses > 0 && tile.houseCost) {
      const halfCost = Math.floor(tile.houseCost / 2);
      if (prop.houses === 5) {
        state.hotelsRemaining = Math.min(TOTAL_HOTELS_BANK, state.hotelsRemaining + 1);
      } else {
        state.housesRemaining = Math.min(TOTAL_HOUSES_BANK, state.housesRemaining + prop.houses);
      }
      buildingLiquidation += prop.houses * halfCost;
      prop.houses = 0;
    }
  }

  const remainingCash = Math.max(0, debtor.cash + buildingLiquidation);
  debtor.cash = 0;
  debtor.isBankrupt = true;
  debtor.inJail = false;

  if (creditorId !== 'BANK') {
    const creditor = getPlayer(state, creditorId);
    if (creditor && !creditor.isBankrupt) {
      creditor.cash += remainingCash;
      creditor.getOutOfJailCards += debtor.getOutOfJailCards;
      for (const prop of Object.values(state.properties)) {
        if (prop.ownerId === debtorId) {
          prop.ownerId = creditor.id;
        }
      }
    }
  } else {
    for (const prop of Object.values(state.properties)) {
      if (prop.ownerId === debtorId) {
        prop.ownerId = null;
        prop.mortgaged = false;
        prop.houses = 0;
      }
    }
  }

  debtor.getOutOfJailCards = 0;

  for (const trade of state.pendingTrades) {
    if (
      trade.status === 'PENDING' &&
      (trade.fromPlayerId === debtorId || trade.toPlayerId === debtorId)
    ) {
      trade.status = 'CANCELLED';
    }
  }

  if (state.pendingDebt?.playerId === debtorId) {
    state.pendingDebt = null;
  }

  recomputeAllNetWorths(state);

  const survivors = state.players.filter((p) => !p.isBankrupt);
  if (survivors.length === 1) {
    state.winnerId = survivors[0].id;
    state.phase = 'GAME_OVER';
    state.turnEndsAt = null;
    state.buyDecisionEndsAt = null;
    return { winnerId: survivors[0].id };
  }

  return { winnerId: null };
}

export function getNearestTileOfType(
  fromPos: number,
  targetType: 'railroad' | 'utility'
): { tileId: number; passedGo: boolean } {
  const candidates = targetType === 'railroad' ? [5, 15, 25, 35] : [12, 28];
  for (const id of candidates) {
    if (id > fromPos) {
      return { tileId: id, passedGo: false };
    }
  }
  return { tileId: candidates[0], passedGo: true };
}

export function buildStepPath(fromPos: number, toPos: number, backward = false): number[] {
  const path: number[] = [];
  if (fromPos === toPos) return [toPos];

  let curr = fromPos;
  const step = backward ? -1 : 1;
  let guard = 0;
  while (curr !== toPos && guard < 42) {
    curr = (curr + step + 40) % 40;
    path.push(curr);
    guard++;
  }
  return path;
}
