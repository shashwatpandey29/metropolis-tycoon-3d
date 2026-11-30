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
  /** [base, 1h, 2h, 3h, 4h, hotel] */
  rent?: [number, number, number, number, number, number];
  taxAmount?: number;
}

export type CardDeckType = 'chance' | 'community_chest';

export type CardEffect =
  | { kind: 'ADVANCE_TO'; tileId: number; collectGoIfPassed: boolean }
  | { kind: 'ADVANCE_TO_NEAREST'; targetType: 'railroad' | 'utility'; rentMultiplier?: number }
  | { kind: 'GO_BACK'; spaces: number }
  | { kind: 'COLLECT'; amount: number }
  | { kind: 'PAY'; amount: number }
  | { kind: 'COLLECT_FROM_EACH'; amount: number }
  | { kind: 'PAY_EACH'; amount: number }
  | { kind: 'REPAIRS'; perHouse: number; perHotel: number }
  | { kind: 'GO_TO_JAIL' }
  | { kind: 'GET_OUT_OF_JAIL_FREE' };

export interface CardDefinition {
  id: string;
  deck: CardDeckType;
  title: string;
  description: string;
  effect: CardEffect;
}

export interface PropertyState {
  tileId: number;
  ownerId: string | null;
  /** 0..4 = houses, 5 = hotel */
  houses: number;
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
  /** Seconds per turn; 0 = Unlimited (great for friends on voice chat) */
  turnTimerSeconds: number;
  maxPlayers: number;
  /** Richup.io custom house rules */
  freeParkingJackpot: boolean;
  doubleRentFullSet: boolean;
  evenBuild: boolean;
  auctionsEnabled: boolean;
  noRentInJail: boolean;
  allowMortgage: boolean;
  /** Mega v2.0 Strategic Twists & Showcase */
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

export interface PersistedRoomRecord {
  roomCode: string;
  state: GameState;
  sessionTokens: Record<string, string>; // sessionToken -> playerId
  playerSockets?: Record<string, string>; // playerId -> socketId (serverless hydration)
  spectatorSockets?: Record<string, string>; // spectatorId -> socketId (serverless hydration)
  secretMissions?: Record<string, SecretMission>; // private per-player missions (never in STATE_UPDATE)
  pendingPostBailRoll?: { total: number; fromPos: number } | null;
  chanceDeck: string[];
  communityDeck: string[];
  updatedAt: number;
}

export interface ActionResponse {
  ok: boolean;
  error?: string;
  roomCode?: string;
  playerId?: string;
  sessionToken?: string;
}
