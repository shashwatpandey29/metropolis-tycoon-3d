export type MapThemeId = 'metropolis' | 'neon_tokyo' | 'royal_india' | 'monte_carlo';

export type SpeedDieFace = 1 | 2 | 3 | 'MR_MONOPOLY' | 'BUS';

export type TokenType =
  | 'spider_man'
  | 'iron_man'
  | 'batman'
  | 'captain_america'
  | 'thor'
  | 'hulk'
  | 'black_panther'
  | 'wonder_woman'
  | 'top_hat'
  | 'roadster'
  | 'battleship'
  | 'scottie_dog'
  | 'thimble'
  | 'wheelbarrow'
  | 'golden_crown'
  | 'vintage_biplane'
  | 'luxury_yacht'
  | 'cyber_drone';

export type ColorGroup =
  | 'brown'
  | 'light_blue'
  | 'pink'
  | 'orange'
  | 'red'
  | 'yellow'
  | 'green'
  | 'dark_blue'
  | 'railroad'
  | 'utility';

export type TileType =
  | 'go'
  | 'property'
  | 'railroad'
  | 'utility'
  | 'tax'
  | 'chance'
  | 'community_chest'
  | 'jail'
  | 'free_parking'
  | 'go_to_jail';

export interface TileDefinition {
  id: number;
  name: string;
  shortName: string;
  type: TileType;
  colorGroup?: ColorGroup;
  price?: number;
  mortgageValue?: number;
  houseCost?: number;
  rent?: [number, number, number, number, number, number];
  taxAmount?: number;
}

export type CardDeckType = 'chance' | 'community_chest';

export interface PropertyState {
  tileId: number;
  ownerId: string | null;
  houses: number; // 0..4 houses, 5 = hotel
  mortgaged: boolean;
}

export interface PlayerState {
  id: string;
  name: string;
  token: TokenType;
  color: string;
  cash: number;
  position: number;
  inJail: boolean;
  jailTurns: number;
  getOutOfJailCards: number;
  isBankrupt: boolean;
  connected: boolean;
  disconnectedAt: number | null;
  isHost: boolean;
  netWorth: number;
  profileId?: string;
}

export type GamePhase =
  | 'LOBBY'
  | 'AWAITING_ROLL'
  | 'AWAITING_BUS_CHOICE'
  | 'AWAITING_SPEED_TELEPORT'
  | 'AWAITING_BUY_DECISION'
  | 'AUCTION'
  | 'AWAITING_DEBT_RESOLUTION'
  | 'AWAITING_END_TURN'
  | 'GAME_OVER';

export interface AuctionBid {
  playerId: string;
  playerName: string;
  amount: number;
  timestamp: number;
}

export interface AuctionState {
  tileId: number;
  highestBid: number;
  highestBidderId: string | null;
  passedPlayerIds: string[];
  startedAt: number;
  endsAt: number;
  extensionCount: number;
  bidHistory: AuctionBid[];
}

export interface TradeOffer {
  id: string;
  fromPlayerId: string;
  toPlayerId: string;
  offerCash: number;
  requestCash: number;
  offerTileIds: number[];
  requestTileIds: number[];
  offerJailCards: number;
  requestJailCards: number;
  revision?: number;
  note?: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED';
  createdAt: number;
}

export interface SpectatorState {
  id: string;
  name: string;
  joinedAt: number;
  wantsNextMatch: boolean;
}

export interface VoicePeer {
  socketId: string;
  participantId: string;
  name: string;
  color: string;
  muted: boolean;
  speaking: boolean;
}

export interface ActiveMarketEvent {
  id: string;
  title: string;
  description: string;
  emoji: string;
  turnsRemaining: number;
  rentMultiplier?: number;
  railroadRentMultiplier?: number;
  buildCostMultiplier?: number;
  taxMultiplier?: number;
  goSalaryBonus?: number;
}

export interface SecretMission {
  id: string;
  title: string;
  description: string;
  reward: number;
  kind:
    | 'RAIL_BARON'
    | 'LANDLORD_MOGUL'
    | 'ARCHITECT'
    | 'HIGH_ROLLER'
    | 'DEAL_BROKER'
    | 'MONOPOLIST';
  target: number;
  progress: number;
  completed: boolean;
}

export interface PlayerMatchStats {
  rentCollected: number;
  rentPaid: number;
  biggestSingleRent: number;
  jailVisits: number;
  auctionsWon: number;
  tradesCompleted: number;
  structuresBuilt: number;
  missionsCompleted: number;
}

export interface TurnHistoryPoint {
  turn: number;
  netWorths: Record<string, number>;
}

export interface PlayerProfile {
  profileId: string;
  displayName: string;
  gamesPlayed: number;
  wins: number;
  lifetimeRentCollected: number;
  lifetimeTradesCompleted: number;
  highestNetWorth: number;
  biggestSingleRent: number;
  unlockedTokens: TokenType[];
  updatedAt: number;
}

export interface DiceRollEvent {
  rollId: string;
  d1: number;
  d2: number;
  speedDie?: SpeedDieFace;
  isTriples?: boolean;
  total: number;
  isDoubles: boolean;
  playerId: string;
  fromPos: number;
  toPos: number;
  passedGo: boolean;
  teleported: boolean;
  path: number[];
  timestamp: number;
}

export interface CardDrawEvent {
  eventId: string;
  cardId: string;
  deck: CardDeckType;
  title: string;
  description: string;
  playerId: string;
  timestamp: number;
}

export interface PendingDebt {
  playerId: string;
  creditorId: string | 'BANK';
  amount: number;
  reason: string;
}

export type FxEvent =
  | {
      id: string;
      kind: 'CASH_TRANSFER';
      fromId: string | 'BANK';
      toId: string | 'BANK';
      amount: number;
      tileId: number;
      label?: string;
      timestamp: number;
    }
  | {
      id: string;
      kind: 'JAIL_SLAM';
      playerId: string;
      timestamp: number;
    }
  | {
      id: string;
      kind: 'JACKPOT_BURST';
      playerId: string;
      amount: number;
      tileId: number;
      label?: string;
      timestamp: number;
    }
  | {
      id: string;
      kind: 'STRUCTURE_SLAM';
      playerId: string;
      tileId: number;
      level: number;
      timestamp: number;
    }
  | {
      id: string;
      kind: 'BANKRUPTCY_SPOTLIGHT';
      playerId: string;
      timestamp: number;
    };

export type LogEntryType =
  | 'roll'
  | 'purchase'
  | 'rent'
  | 'build'
  | 'auction'
  | 'trade'
  | 'card'
  | 'jail'
  | 'tax'
  | 'bankruptcy'
  | 'system'
  | 'chat';

export interface LogEntry {
  id: string;
  type: LogEntryType;
  message: string;
  playerId?: string;
  playerName?: string;
  playerColor?: string;
  amount?: number;
  timestamp: number;
}

export interface RoomSettings {
  roomName: string;
  isPublic: boolean;
  mapThemeId: MapThemeId;
  speedDieEnabled: boolean;
  startingCash: number;
  /** Seconds per turn; 0 = Unlimited */
  turnTimerSeconds: number;
  maxPlayers: number;
  freeParkingJackpot: boolean;
  doubleRentFullSet: boolean;
  evenBuild: boolean;
  auctionsEnabled: boolean;
  noRentInJail: boolean;
  allowMortgage: boolean;
  dynamicEconomy: boolean;
  skyscrapersEnabled: boolean;
  secretMissions: boolean;
  unlockAllTokens: boolean;
}

export interface GameState {
  roomCode: string;
  phase: GamePhase;
  settings: RoomSettings;
  players: PlayerState[];
  spectators: SpectatorState[];
  properties: Record<number, PropertyState>;
  turnOrder: string[];
  activePlayerId: string | null;
  turnNumber: number;
  turnEndsAt: number | null;
  buyDecisionEndsAt: number | null;
  pendingBuyTileId: number | null;
  pendingBusOptions: { d1: number; d2: number; sum: number } | null;
  doublesStreak: number;
  canRollAgain: boolean;
  lastRoll: DiceRollEvent | null;
  lastCard: CardDrawEvent | null;
  activeMarketEvent: ActiveMarketEvent | null;
  auction: AuctionState | null;
  pendingTrades: TradeOffer[];
  pendingDebt: PendingDebt | null;
  freeParkingPot: number;
  housesRemaining: number;
  hotelsRemaining: number;
  skyscrapersRemaining: number;
  winnerId: string | null;
  matchStats: Record<string, PlayerMatchStats>;
  turnHistory: TurnHistoryPoint[];
  fxEvents: FxEvent[];
  logs: LogEntry[];
  stateVersion: number;
  serverTime: number;
}

export interface PublicRoomSummary {
  roomCode: string;
  roomName: string;
  phase: GamePhase;
  playerCount: number;
  maxPlayers: number;
  startingCash: number;
  turnTimerSeconds: number;
  hostName: string;
}

export interface RoomPreview {
  roomCode: string;
  roomName: string;
  phase: GamePhase;
  maxPlayers: number;
  settings: RoomSettings;
  players: { name: string; color: string; token: TokenType; isHost: boolean }[];
}

export interface EmoteEvent {
  id: string;
  playerId: string;
  emote: string;
  timestamp: number;
}

export interface RoomJoinedPayload {
  roomCode: string;
  playerId: string;
  sessionToken: string;
  state: GameState;
}

export interface ActionResponse {
  ok: boolean;
  error?: string;
  roomCode?: string;
  playerId?: string;
  sessionToken?: string;
}

export type CameraMode = 'overview' | 'follow' | 'free';

export const HERO_TOKENS: TokenType[] = [
  'spider_man',
  'iron_man',
  'batman',
  'captain_america',
  'thor',
  'hulk',
  'black_panther',
  'wonder_woman',
];

export const BASE_TOKENS: TokenType[] = [
  'top_hat',
  'roadster',
  'battleship',
  'scottie_dog',
  'thimble',
  'wheelbarrow',
];

export const PRESTIGE_TOKENS: TokenType[] = [
  'golden_crown',
  'vintage_biplane',
  'luxury_yacht',
  'cyber_drone',
];

export const ALL_TOKENS: TokenType[] = [...HERO_TOKENS, ...BASE_TOKENS, ...PRESTIGE_TOKENS];

export const PLAYER_COLORS: string[] = [
  '#e0b44c',
  '#38bdf8',
  '#f43f5e',
  '#34d399',
  '#a78bfa',
  '#fb923c',
  '#f472b6',
  '#2dd4bf',
];

export const TOKEN_META: Record<
  TokenType,
  {
    label: string;
    finish: string;
    glyph: string;
    category: 'hero' | 'classic' | 'luxury';
    accent?: string;
  }
> = {
  spider_man: {
    label: 'Spider-Man',
    finish: 'Crimson & Cobalt Web Suit',
    glyph: '🕷️',
    category: 'hero',
    accent: '#ef4444',
  },
  iron_man: {
    label: 'Iron Man',
    finish: 'Crimson & Gold Mark Armor',
    glyph: '🦾',
    category: 'hero',
    accent: '#f59e0b',
  },
  batman: {
    label: 'Batman',
    finish: 'Obsidian Dark Knight',
    glyph: '🦇',
    category: 'hero',
    accent: '#eab308',
  },
  captain_america: {
    label: 'Capt. America',
    finish: 'Vibranium Shield Suit',
    glyph: '🛡️',
    category: 'hero',
    accent: '#3b82f6',
  },
  thor: {
    label: 'Thor',
    finish: 'Asgardian Storm Armor',
    glyph: '⚡',
    category: 'hero',
    accent: '#38bdf8',
  },
  hulk: {
    label: 'Hulk',
    finish: 'Gamma Emerald Titan',
    glyph: '💪',
    category: 'hero',
    accent: '#22c55e',
  },
  black_panther: {
    label: 'Black Panther',
    finish: 'Wakandan Vibranium Weave',
    glyph: '🐆',
    category: 'hero',
    accent: '#a855f7',
  },
  wonder_woman: {
    label: 'Wonder Woman',
    finish: 'Amazonian Gold Armor',
    glyph: '⭐',
    category: 'hero',
    accent: '#f43f5e',
  },
  top_hat: { label: 'Top Hat', finish: 'Polished Brass', glyph: '🎩', category: 'classic' },
  roadster: { label: 'Roadster', finish: 'Brushed Silver', glyph: '🏎️', category: 'classic' },
  battleship: { label: 'Battleship', finish: 'Anodized Steel', glyph: '🚢', category: 'classic' },
  scottie_dog: { label: 'Scottie Dog', finish: 'Warm Pewter', glyph: '🐕', category: 'classic' },
  thimble: { label: 'Thimble', finish: 'Champagne Steel', glyph: '🪡', category: 'classic' },
  wheelbarrow: { label: 'Wheelbarrow', finish: 'Antique Copper', glyph: '🛒', category: 'classic' },
  golden_crown: {
    label: 'Royal Crown',
    finish: '24K Sovereign Gold',
    glyph: '👑',
    category: 'luxury',
  },
  vintage_biplane: {
    label: 'Aviator Plane',
    finish: 'Chrome Titanium',
    glyph: '✈️',
    category: 'luxury',
  },
  luxury_yacht: {
    label: 'Superyacht',
    finish: 'Pearl Platinum',
    glyph: '🛥️',
    category: 'luxury',
  },
  cyber_drone: {
    label: 'Cyber Drone',
    finish: 'Neon Obsidian',
    glyph: '🛸',
    category: 'luxury',
  },
};

export const COLOR_GROUP_HEX: Record<ColorGroup, string> = {
  brown: '#7c4728',
  light_blue: '#6cbfe8',
  pink: '#d4488c',
  orange: '#ea7c23',
  red: '#d32f2f',
  yellow: '#e6be25',
  green: '#1e8449',
  dark_blue: '#1e429f',
  railroad: '#2d333b',
  utility: '#5b6b73',
};

export const COLOR_GROUP_TILES: Record<ColorGroup, number[]> = {
  brown: [1, 3],
  light_blue: [6, 8, 9],
  pink: [11, 13, 14],
  orange: [16, 18, 19],
  red: [21, 23, 24],
  yellow: [26, 27, 29],
  green: [31, 32, 34],
  dark_blue: [37, 39],
  railroad: [5, 15, 25, 35],
  utility: [12, 28],
};

export const BOARD_TILES: TileDefinition[] = [
  { id: 0, name: 'GO', shortName: 'GO', type: 'go' },
  {
    id: 1,
    name: 'Old Dock Lane',
    shortName: 'Old Dock',
    type: 'property',
    colorGroup: 'brown',
    price: 60,
    mortgageValue: 30,
    houseCost: 50,
    rent: [2, 10, 30, 90, 160, 250],
  },
  { id: 2, name: 'Community Chest', shortName: 'Chest', type: 'community_chest' },
  {
    id: 3,
    name: 'Canal Row',
    shortName: 'Canal Row',
    type: 'property',
    colorGroup: 'brown',
    price: 60,
    mortgageValue: 30,
    houseCost: 50,
    rent: [4, 20, 60, 180, 320, 450],
  },
  { id: 4, name: 'City Income Tax', shortName: 'Income Tax', type: 'tax', taxAmount: 200 },
  {
    id: 5,
    name: 'Union Central Rail',
    shortName: 'Union Rail',
    type: 'railroad',
    colorGroup: 'railroad',
    price: 200,
    mortgageValue: 100,
  },
  {
    id: 6,
    name: 'Harbor View Ave',
    shortName: 'Harbor View',
    type: 'property',
    colorGroup: 'light_blue',
    price: 100,
    mortgageValue: 50,
    houseCost: 50,
    rent: [6, 30, 90, 270, 400, 550],
  },
  { id: 7, name: 'Chance', shortName: 'Chance', type: 'chance' },
  {
    id: 8,
    name: 'Pier Terrace',
    shortName: 'Pier Terr.',
    type: 'property',
    colorGroup: 'light_blue',
    price: 100,
    mortgageValue: 50,
    houseCost: 50,
    rent: [6, 30, 90, 270, 400, 550],
  },
  {
    id: 9,
    name: 'Bayside Blvd',
    shortName: 'Bayside',
    type: 'property',
    colorGroup: 'light_blue',
    price: 120,
    mortgageValue: 60,
    houseCost: 50,
    rent: [8, 40, 100, 300, 450, 600],
  },
  { id: 10, name: 'Ironworks Jail', shortName: 'Jail', type: 'jail' },
  {
    id: 11,
    name: 'Velvet Plaza',
    shortName: 'Velvet Plz',
    type: 'property',
    colorGroup: 'pink',
    price: 140,
    mortgageValue: 70,
    houseCost: 100,
    rent: [10, 50, 150, 450, 625, 750],
  },
  {
    id: 12,
    name: 'Metro Electric Grid',
    shortName: 'Electric',
    type: 'utility',
    colorGroup: 'utility',
    price: 150,
    mortgageValue: 75,
  },
  {
    id: 13,
    name: 'Opera House Ave',
    shortName: 'Opera Ave',
    type: 'property',
    colorGroup: 'pink',
    price: 140,
    mortgageValue: 70,
    houseCost: 100,
    rent: [10, 50, 150, 450, 625, 750],
  },
  {
    id: 14,
    name: 'Conservatory Row',
    shortName: 'Conserv.',
    type: 'property',
    colorGroup: 'pink',
    price: 160,
    mortgageValue: 80,
    houseCost: 100,
    rent: [12, 60, 180, 500, 700, 900],
  },
  {
    id: 15,
    name: 'Northstar Express',
    shortName: 'Northstar',
    type: 'railroad',
    colorGroup: 'railroad',
    price: 200,
    mortgageValue: 100,
  },
  {
    id: 16,
    name: 'Brass Foundry St',
    shortName: 'Foundry St',
    type: 'property',
    colorGroup: 'orange',
    price: 180,
    mortgageValue: 90,
    houseCost: 100,
    rent: [14, 70, 200, 550, 750, 950],
  },
  { id: 17, name: 'Community Chest', shortName: 'Chest', type: 'community_chest' },
  {
    id: 18,
    name: 'Clocktower Sq',
    shortName: 'Clocktower',
    type: 'property',
    colorGroup: 'orange',
    price: 180,
    mortgageValue: 90,
    houseCost: 100,
    rent: [14, 70, 200, 550, 750, 950],
  },
  {
    id: 19,
    name: 'Guildhall Ave',
    shortName: 'Guildhall',
    type: 'property',
    colorGroup: 'orange',
    price: 200,
    mortgageValue: 100,
    houseCost: 100,
    rent: [16, 80, 220, 600, 800, 1000],
  },
  { id: 20, name: 'Grand Pavilion', shortName: 'Free Park', type: 'free_parking' },
  {
    id: 21,
    name: 'Crimson Heights',
    shortName: 'Crimson',
    type: 'property',
    colorGroup: 'red',
    price: 220,
    mortgageValue: 110,
    houseCost: 150,
    rent: [18, 90, 250, 700, 875, 1050],
  },
  { id: 22, name: 'Chance', shortName: 'Chance', type: 'chance' },
  {
    id: 23,
    name: 'Scarlet Arcade',
    shortName: 'Scarlet',
    type: 'property',
    colorGroup: 'red',
    price: 220,
    mortgageValue: 110,
    houseCost: 150,
    rent: [18, 90, 250, 700, 875, 1050],
  },
  {
    id: 24,
    name: 'Sovereign Blvd',
    shortName: 'Sovereign',
    type: 'property',
    colorGroup: 'red',
    price: 240,
    mortgageValue: 120,
    houseCost: 150,
    rent: [20, 100, 300, 750, 925, 1100],
  },
  {
    id: 25,
    name: 'Grand Harbor Rail',
    shortName: 'Harbor Rail',
    type: 'railroad',
    colorGroup: 'railroad',
    price: 200,
    mortgageValue: 100,
  },
  {
    id: 26,
    name: 'Sunlit Promenade',
    shortName: 'Sunlit',
    type: 'property',
    colorGroup: 'yellow',
    price: 260,
    mortgageValue: 130,
    houseCost: 150,
    rent: [22, 110, 330, 800, 975, 1150],
  },
  {
    id: 27,
    name: 'Amber Terrace',
    shortName: 'Amber Terr.',
    type: 'property',
    colorGroup: 'yellow',
    price: 260,
    mortgageValue: 130,
    houseCost: 150,
    rent: [22, 110, 330, 800, 975, 1150],
  },
  {
    id: 28,
    name: 'Aqueduct Waterworks',
    shortName: 'Waterworks',
    type: 'utility',
    colorGroup: 'utility',
    price: 150,
    mortgageValue: 75,
  },
  {
    id: 29,
    name: 'Golden Mile',
    shortName: 'Golden Mile',
    type: 'property',
    colorGroup: 'yellow',
    price: 280,
    mortgageValue: 140,
    houseCost: 150,
    rent: [24, 120, 360, 850, 1025, 1200],
  },
  { id: 30, name: 'Go To Jail', shortName: 'Go To Jail', type: 'go_to_jail' },
  {
    id: 31,
    name: 'Veridian Gardens',
    shortName: 'Veridian',
    type: 'property',
    colorGroup: 'green',
    price: 300,
    mortgageValue: 150,
    houseCost: 200,
    rent: [26, 130, 390, 900, 1100, 1275],
  },
  {
    id: 32,
    name: 'Botanical Row',
    shortName: 'Botanical',
    type: 'property',
    colorGroup: 'green',
    price: 300,
    mortgageValue: 150,
    houseCost: 200,
    rent: [26, 130, 390, 900, 1100, 1275],
  },
  { id: 33, name: 'Community Chest', shortName: 'Chest', type: 'community_chest' },
  {
    id: 34,
    name: 'Emerald Crest',
    shortName: 'Emerald',
    type: 'property',
    colorGroup: 'green',
    price: 320,
    mortgageValue: 160,
    houseCost: 200,
    rent: [28, 150, 450, 1000, 1200, 1400],
  },
  {
    id: 35,
    name: 'Skyline Transit',
    shortName: 'Skyline Rail',
    type: 'railroad',
    colorGroup: 'railroad',
    price: 200,
    mortgageValue: 100,
  },
  { id: 36, name: 'Chance', shortName: 'Chance', type: 'chance' },
  {
    id: 37,
    name: 'Sapphire Park',
    shortName: 'Sapphire Pk',
    type: 'property',
    colorGroup: 'dark_blue',
    price: 350,
    mortgageValue: 175,
    houseCost: 200,
    rent: [35, 175, 500, 1100, 1300, 1500],
  },
  { id: 38, name: 'Luxury Estate Tax', shortName: 'Luxury Tax', type: 'tax', taxAmount: 100 },
  {
    id: 39,
    name: 'Metropolis Plaza',
    shortName: 'Metropolis',
    type: 'property',
    colorGroup: 'dark_blue',
    price: 400,
    mortgageValue: 200,
    houseCost: 200,
    rent: [50, 200, 600, 1400, 1700, 2000],
  },
];

export function getTile(tileId: number): TileDefinition {
  return BOARD_TILES[((tileId % 40) + 40) % 40];
}
