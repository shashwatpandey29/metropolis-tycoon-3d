export type TokenType =
  | 'top_hat'
  | 'roadster'
  | 'battleship'
  | 'scottie_dog'
  | 'thimble'
  | 'wheelbarrow';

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
}

export type GamePhase =
  | 'LOBBY'
  | 'AWAITING_ROLL'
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
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED';
  createdAt: number;
}

export interface DiceRollEvent {
  rollId: string;
  d1: number;
  d2: number;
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
}

export interface GameState {
  roomCode: string;
  phase: GamePhase;
  settings: RoomSettings;
  players: PlayerState[];
  properties: Record<number, PropertyState>;
  turnOrder: string[];
  activePlayerId: string | null;
  turnNumber: number;
  turnEndsAt: number | null;
  buyDecisionEndsAt: number | null;
  pendingBuyTileId: number | null;
  doublesStreak: number;
  canRollAgain: boolean;
  lastRoll: DiceRollEvent | null;
  lastCard: CardDrawEvent | null;
  auction: AuctionState | null;
  pendingTrades: TradeOffer[];
  pendingDebt: PendingDebt | null;
  freeParkingPot: number;
  housesRemaining: number;
  hotelsRemaining: number;
  winnerId: string | null;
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
