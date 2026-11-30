import {
  ALL_TOKENS,
  BASE_TOKENS,
  CARD_BY_ID,
  CHANCE_CARDS,
  COMMUNITY_CHEST_CARDS,
  getTile,
  PLAYER_COLORS,
} from './boardData.js';
import { ALL_MAP_THEME_IDS, getThemedTileName } from './mapThemes.js';
import { rollNextMarketEvent } from './marketEvents.js';
import {
  createMissionForPlayer,
  evaluateSecretMission,
  SECRET_MISSION_TEMPLATES,
} from './missions.js';
import {
  applyBuildStructure,
  applyMortgageProperty,
  applySellStructure,
  applyUnmortgageProperty,
  buildStepPath,
  calculateRent,
  computeMaxLiquidationCash,
  computeRepairsCost,
  createInitialProperties,
  createShuffledDecks,
  executeTradeSwap,
  findNextMrMonopolyTarget,
  generateToken,
  getNearestTileOfType,
  getPlayer,
  GO_SALARY,
  JAIL_BAIL,
  JAIL_TILE,
  recomputeAllNetWorths,
  resolveBankruptcy,
  rollServerDice,
  shuffleDeck,
  TOTAL_HOTELS_BANK,
  TOTAL_HOUSES_BANK,
  TOTAL_SKYSCRAPERS_BANK,
  validateTradeOffer,
} from './rulesEngine.js';
import type {
  ActionResponse,
  CardDeckType,
  EmoteEvent,
  FxEvent,
  GameState,
  LogEntry,
  LogEntryType,
  PersistedRoomRecord,
  PlayerMatchStats,
  PlayerState,
  PublicRoomSummary,
  RoomJoinedPayload,
  RoomPreview,
  RoomSettings,
  SecretMission,
  TokenType,
  TradeOffer,
} from './types.js';

const BUY_DECISION_MS = 25_000;
const AUCTION_DURATION_MS = 15_000;
const AUCTION_ANTI_SNIPE_MS = 3_000;
const MAX_LOGS = 140;
const MAX_FX_EVENTS = 8;

export interface RoomBroadcaster {
  emitState: (roomCode: string, state: GameState) => void;
  emitEmote: (roomCode: string, emote: EmoteEvent) => void;
  emitPublicRooms: () => void;
  persistRoom: (record: PersistedRoomRecord) => void;
  onPlayerKicked?: (socketId: string, reason: string) => void;
  onSpectatorPromoted?: (socketId: string, payload: RoomJoinedPayload) => void;
  emitPrivateMission?: (socketId: string, mission: SecretMission | null) => void;
  onMatchFinished?: (state: GameState) => void;
}

export interface GameRoomOptions {
  /** Keep live player/spectator socket bindings & connected flags when hydrating from shared Redis */
  preserveLiveConnections?: boolean;
  /** Disable in-process 250ms setInterval (use deadline-driven checkDeadlines() in serverless mode) */
  disableTickLoop?: boolean;
}

export class GameRoom {
  public state: GameState;
  private sessionTokens = new Map<string, string>(); // sessionToken -> playerId
  private playerSockets = new Map<string, string>(); // playerId -> socketId
  private spectatorSockets = new Map<string, string>(); // spectatorId -> socketId
  private secretMissions = new Map<string, SecretMission>(); // playerId -> private mission (never leaked in STATE_UPDATE!)
  private chanceDeck: string[];
  private communityDeck: string[];
  private tickInterval: NodeJS.Timeout | null = null;
  private pendingPostBailRoll: { total: number; fromPos: number } | null = null;
  private readonly disableTickLoop: boolean;

  constructor(
    roomCode: string,
    private readonly broadcaster: RoomBroadcaster,
    initialSettings?: Partial<RoomSettings>,
    restored?: PersistedRoomRecord,
    options?: GameRoomOptions
  ) {
    this.disableTickLoop = Boolean(options?.disableTickLoop);
    if (restored) {
      this.state = structuredClone(restored.state);
      // Backfill new richup.io settings defaults if restoring an older record
      this.state.settings = {
        roomName: this.state.settings.roomName || `Room ${roomCode}`,
        isPublic: this.state.settings.isPublic ?? false,
        mapThemeId: ALL_MAP_THEME_IDS.includes(this.state.settings.mapThemeId)
          ? this.state.settings.mapThemeId
          : 'metropolis',
        speedDieEnabled: this.state.settings.speedDieEnabled ?? false,
        startingCash: this.state.settings.startingCash ?? 1500,
        turnTimerSeconds: this.state.settings.turnTimerSeconds ?? 60,
        maxPlayers: this.state.settings.maxPlayers ?? 6,
        freeParkingJackpot: this.state.settings.freeParkingJackpot ?? false,
        doubleRentFullSet: this.state.settings.doubleRentFullSet ?? true,
        evenBuild: this.state.settings.evenBuild ?? true,
        auctionsEnabled: this.state.settings.auctionsEnabled ?? true,
        noRentInJail: this.state.settings.noRentInJail ?? false,
        allowMortgage: this.state.settings.allowMortgage ?? true,
        dynamicEconomy: this.state.settings.dynamicEconomy ?? false,
        skyscrapersEnabled: this.state.settings.skyscrapersEnabled ?? false,
        secretMissions: this.state.settings.secretMissions ?? false,
        unlockAllTokens: this.state.settings.unlockAllTokens ?? false,
      };
      if (this.state.pendingBusOptions === undefined) {
        this.state.pendingBusOptions = null;
      }
      if (this.state.activeMarketEvent === undefined) {
        this.state.activeMarketEvent = null;
      }
      if (typeof this.state.skyscrapersRemaining !== 'number') {
        this.state.skyscrapersRemaining = TOTAL_SKYSCRAPERS_BANK;
      }
      if (!this.state.matchStats) {
        this.state.matchStats = {};
      }
      if (!Array.isArray(this.state.turnHistory)) {
        this.state.turnHistory = [];
      }
      this.chanceDeck = [...restored.chanceDeck];
      this.communityDeck = [...restored.communityDeck];
      for (const [tok, pid] of Object.entries(restored.sessionTokens)) {
        this.sessionTokens.set(tok, pid);
      }
      if (restored.secretMissions) {
        for (const [pid, mission] of Object.entries(restored.secretMissions)) {
          if (mission) this.secretMissions.set(pid, structuredClone(mission));
        }
      }
      this.pendingPostBailRoll = restored.pendingPostBailRoll
        ? { ...restored.pendingPostBailRoll }
        : null;
      if (!Array.isArray(this.state.fxEvents)) {
        this.state.fxEvents = [];
      }
      if (!Array.isArray(this.state.spectators)) {
        this.state.spectators = [];
      }

      if (options?.preserveLiveConnections) {
        if (restored.playerSockets) {
          for (const [pid, sid] of Object.entries(restored.playerSockets)) {
            if (sid) this.playerSockets.set(pid, sid);
          }
        }
        if (restored.spectatorSockets) {
          for (const [specId, sid] of Object.entries(restored.spectatorSockets)) {
            if (sid) this.spectatorSockets.set(specId, sid);
          }
        }
      } else {
        for (const p of this.state.players) {
          p.connected = false;
        }
        this.state.spectators = [];
      }
    } else {
      const decks = createShuffledDecks();
      this.chanceDeck = decks.chanceDeck;
      this.communityDeck = decks.communityDeck;
      const settings: RoomSettings = {
        roomName: initialSettings?.roomName?.trim().slice(0, 32) || `Private Table ${roomCode}`,
        isPublic: initialSettings?.isPublic ?? false,
        mapThemeId:
          initialSettings?.mapThemeId && ALL_MAP_THEME_IDS.includes(initialSettings.mapThemeId)
            ? initialSettings.mapThemeId
            : 'metropolis',
        speedDieEnabled: initialSettings?.speedDieEnabled ?? false,
        startingCash: clampInt(initialSettings?.startingCash ?? 1500, 500, 5000),
        turnTimerSeconds:
          initialSettings?.turnTimerSeconds === 0
            ? 0
            : clampInt(initialSettings?.turnTimerSeconds ?? 60, 15, 180),
        maxPlayers: clampInt(initialSettings?.maxPlayers ?? 6, 2, 6),
        freeParkingJackpot: initialSettings?.freeParkingJackpot ?? false,
        doubleRentFullSet: initialSettings?.doubleRentFullSet ?? true,
        evenBuild: initialSettings?.evenBuild ?? true,
        auctionsEnabled: initialSettings?.auctionsEnabled ?? true,
        noRentInJail: initialSettings?.noRentInJail ?? false,
        allowMortgage: initialSettings?.allowMortgage ?? true,
        dynamicEconomy: initialSettings?.dynamicEconomy ?? false,
        skyscrapersEnabled: initialSettings?.skyscrapersEnabled ?? false,
        secretMissions: initialSettings?.secretMissions ?? false,
        unlockAllTokens: initialSettings?.unlockAllTokens ?? false,
      };
      this.state = {
        roomCode,
        phase: 'LOBBY',
        settings,
        players: [],
        spectators: [],
        properties: createInitialProperties(),
        turnOrder: [],
        activePlayerId: null,
        turnNumber: 0,
        turnEndsAt: null,
        buyDecisionEndsAt: null,
        pendingBuyTileId: null,
        pendingBusOptions: null,
        doublesStreak: 0,
        canRollAgain: false,
        lastRoll: null,
        lastCard: null,
        activeMarketEvent: null,
        auction: null,
        pendingTrades: [],
        pendingDebt: null,
        freeParkingPot: 0,
        housesRemaining: TOTAL_HOUSES_BANK,
        hotelsRemaining: TOTAL_HOTELS_BANK,
        skyscrapersRemaining: TOTAL_SKYSCRAPERS_BANK,
        winnerId: null,
        matchStats: {},
        turnHistory: [],
        fxEvents: [],
        logs: [],
        stateVersion: 1,
        serverTime: Date.now(),
      };
    }

    if (this.state.phase !== 'LOBBY' && this.state.phase !== 'GAME_OVER') {
      this.startTickLoop();
    }
  }

  public get roomCode(): string {
    return this.state.roomCode;
  }

  public getSummary(): PublicRoomSummary {
    const host = this.state.players.find((p) => p.isHost) ?? this.state.players[0];
    return {
      roomCode: this.state.roomCode,
      roomName: this.state.settings.roomName,
      phase: this.state.phase,
      playerCount: this.state.players.length,
      maxPlayers: this.state.settings.maxPlayers,
      startingCash: this.state.settings.startingCash,
      turnTimerSeconds: this.state.settings.turnTimerSeconds,
      hostName: host?.name ?? 'Open Table',
    };
  }

  public getPreview(): RoomPreview {
    return {
      roomCode: this.state.roomCode,
      roomName: this.state.settings.roomName,
      phase: this.state.phase,
      maxPlayers: this.state.settings.maxPlayers,
      settings: structuredClone(this.state.settings),
      players: this.state.players.map((p) => ({
        name: p.name,
        color: p.color,
        token: p.token,
        isHost: p.isHost,
      })),
    };
  }

  public toPersistedRecord(): PersistedRoomRecord {
    return {
      roomCode: this.state.roomCode,
      state: structuredClone(this.state),
      sessionTokens: Object.fromEntries(this.sessionTokens.entries()),
      playerSockets: Object.fromEntries(this.playerSockets.entries()),
      spectatorSockets: Object.fromEntries(this.spectatorSockets.entries()),
      secretMissions: Object.fromEntries(
        Array.from(this.secretMissions.entries()).map(([k, v]) => [k, structuredClone(v)])
      ),
      pendingPostBailRoll: this.pendingPostBailRoll ? { ...this.pendingPostBailRoll } : null,
      chanceDeck: [...this.chanceDeck],
      communityDeck: [...this.communityDeck],
      updatedAt: Date.now(),
    };
  }

  public destroy(): void {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  public getPlayerIdBySocket(socketId: string): string | null {
    for (const [pid, sid] of this.playerSockets.entries()) {
      if (sid === socketId) return pid;
    }
    return null;
  }

  public getSpectatorIdBySocket(socketId: string): string | null {
    for (const [specId, sid] of this.spectatorSockets.entries()) {
      if (sid === socketId) return specId;
    }
    return null;
  }

  public getParticipantInfo(socketId: string): { id: string; name: string; color: string } | null {
    const pid = this.getPlayerIdBySocket(socketId);
    if (pid) {
      const p = getPlayer(this.state, pid);
      if (p) return { id: p.id, name: p.name, color: p.color };
    }
    const specId = this.getSpectatorIdBySocket(socketId);
    if (specId) {
      const s = this.state.spectators.find((sp) => sp.id === specId);
      if (s) return { id: s.id, name: `${s.name} (Viewer)`, color: '#94a3b8' };
    }
    return null;
  }

  public joinSpectator(
    socketId: string,
    rawName: string
  ): { ok: true; spectatorId: string; state: GameState } | { ok: false; error: string } {
    if (this.state.spectators.length >= 16) {
      return { ok: false, error: 'Spectator gallery is full (max 16 viewers).' };
    }
    const cleanName = sanitizeName(rawName) || `Viewer ${this.state.spectators.length + 1}`;
    const spectatorId = `spec_${generateToken(5)}`;
    this.spectatorSockets.set(spectatorId, socketId);
    this.state.spectators.push({
      id: spectatorId,
      name: cleanName,
      joinedAt: Date.now(),
      wantsNextMatch: true,
    });
    this.addLog('system', `👁️ ${cleanName} joined to watch live.`);
    this.commitAndBroadcast();
    return { ok: true, spectatorId, state: this.snapshot() };
  }

  public reconnectSpectator(
    socketId: string,
    spectatorId: string,
    fallbackName = 'Spectator'
  ): { ok: true; spectatorId: string; state: GameState } | { ok: false; error: string } {
    const existing = this.state.spectators.find((s) => s.id === spectatorId);
    if (existing) {
      this.spectatorSockets.set(spectatorId, socketId);
      this.commitAndBroadcast();
      return { ok: true, spectatorId, state: this.snapshot() };
    }
    return this.joinSpectator(socketId, fallbackName);
  }

  public leaveSpectator(socketId: string, silent = false): boolean {
    const specId = this.getSpectatorIdBySocket(socketId);
    if (!specId) return false;
    this.spectatorSockets.delete(socketId);
    for (const [id, sid] of this.spectatorSockets.entries()) {
      if (sid === socketId) this.spectatorSockets.delete(id);
    }
    const spec = this.state.spectators.find((s) => s.id === specId);
    this.state.spectators = this.state.spectators.filter((s) => s.id !== specId);
    if (spec) {
      if (!silent) {
        this.addLog('system', `👁️ ${spec.name} stopped watching.`);
      }
      this.commitAndBroadcast();
    }
    return true;
  }

  public setSpectatorQueue(spectatorId: string, wantsNextMatch: boolean): ActionResponse {
    const spec = this.state.spectators.find((s) => s.id === spectatorId);
    if (!spec) return { ok: false, error: 'Spectator not found.' };
    spec.wantsNextMatch = Boolean(wantsNextMatch);
    this.commitAndBroadcast();
    return { ok: true };
  }

  public hasConnectedHumans(): boolean {
    return this.state.players.some((p) => p.connected) || this.state.spectators.length > 0;
  }

  // =========================================================================
  // LOBBY, FRIEND INVITE JOIN & SESSION RECONNECTION
  // =========================================================================

  public joinPlayer(
    socketId: string,
    rawName: string,
    preferredToken?: TokenType,
    preferredColor?: string,
    profileId?: string
  ): { ok: true; payload: RoomJoinedPayload } | { ok: false; error: string } {
    if (this.state.phase !== 'LOBBY') {
      return { ok: false, error: 'This match is already underway. Only seated players can reconnect.' };
    }
    if (this.state.players.length >= this.state.settings.maxPlayers) {
      return {
        ok: false,
        error: `This room is full (${this.state.settings.maxPlayers}/${this.state.settings.maxPlayers} players).`,
      };
    }

    const name = sanitizeName(rawName) || `Player ${this.state.players.length + 1}`;
    const token = this.pickAvailableToken(preferredToken);
    const color = this.pickAvailableColor(preferredColor);
    const playerId = `p_${generateToken(6)}`;
    const sessionToken = generateToken(24);
    const isHost = this.state.players.length === 0;

    const player: PlayerState = {
      id: playerId,
      name,
      token,
      color,
      cash: this.state.settings.startingCash,
      position: 0,
      inJail: false,
      jailTurns: 0,
      getOutOfJailCards: 0,
      isBankrupt: false,
      connected: true,
      disconnectedAt: null,
      isHost,
      netWorth: this.state.settings.startingCash,
      profileId: profileId?.trim().slice(0, 48) || undefined,
    };

    this.state.players.push(player);
    this.sessionTokens.set(sessionToken, playerId);
    this.playerSockets.set(playerId, socketId);
    this.addLog('system', `${name} joined the room.`, player);
    this.commitAndBroadcast(true);

    return {
      ok: true,
      payload: {
        roomCode: this.state.roomCode,
        playerId,
        sessionToken,
        state: this.snapshot(),
      },
    };
  }

  public reconnectSession(
    socketId: string,
    sessionToken: string
  ): { ok: true; payload: RoomJoinedPayload } | { ok: false; error: string } {
    const playerId = this.sessionTokens.get(sessionToken);
    if (!playerId) {
      return { ok: false, error: 'Session token not recognized for this room.' };
    }
    const player = getPlayer(this.state, playerId);
    if (!player) {
      return { ok: false, error: 'Seat no longer exists in this room.' };
    }

    const wasOfflineLong =
      !player.connected &&
      player.disconnectedAt !== null &&
      Date.now() - player.disconnectedAt > 20_000;

    this.playerSockets.set(playerId, socketId);
    player.connected = true;
    player.disconnectedAt = null;

    if (wasOfflineLong) {
      this.addLog('system', `${player.name} reconnected to their seat.`, player);
    }
    this.pushPrivateMission(playerId);
    this.commitAndBroadcast(true);

    return {
      ok: true,
      payload: {
        roomCode: this.state.roomCode,
        playerId,
        sessionToken,
        state: this.snapshot(),
      },
    };
  }

  public handleDisconnect(socketId: string, silent = false): void {
    const playerId = this.getPlayerIdBySocket(socketId);
    if (!playerId) return;
    const player = getPlayer(this.state, playerId);
    this.playerSockets.delete(playerId);
    if (!player) return;

    player.connected = false;
    player.disconnectedAt = Date.now();
    if (!silent) {
      this.addLog('system', `${player.name} lost connection (seat held for reconnect).`, player);
    }
    this.commitAndBroadcast(true);
  }

  public leavePlayer(playerId: string): ActionResponse {
    const player = getPlayer(this.state, playerId);
    if (!player) return { ok: false, error: 'Player not found.' };

    this.playerSockets.delete(playerId);

    if (this.state.phase === 'LOBBY') {
      this.state.players = this.state.players.filter((p) => p.id !== playerId);
      for (const [tok, pid] of this.sessionTokens.entries()) {
        if (pid === playerId) this.sessionTokens.delete(tok);
      }
      if (player.isHost && this.state.players.length > 0) {
        this.state.players[0].isHost = true;
      }
      this.addLog('system', `${player.name} left the lobby.`);
      this.commitAndBroadcast(true);
      return { ok: true };
    }

    // Mid-game leave: bankrupt cleanly to the Bank so friends can keep playing uninterrupted
    if (!player.isBankrupt && this.state.phase !== 'GAME_OVER') {
      this.declareBankruptcy(playerId);
    }
    player.connected = false;
    this.commitAndBroadcast(true);
    return { ok: true };
  }

  public kickPlayer(hostId: string, targetId: string): ActionResponse {
    const host = getPlayer(this.state, hostId);
    if (!host?.isHost) return { ok: false, error: 'Only the host can remove players.' };
    if (hostId === targetId) return { ok: false, error: 'You cannot kick yourself.' };
    if (this.state.phase !== 'LOBBY') {
      return { ok: false, error: 'Players can only be kicked before the game starts.' };
    }
    const target = getPlayer(this.state, targetId);
    if (!target) return { ok: false, error: 'Player not found.' };

    const targetSocket = this.playerSockets.get(targetId);
    this.playerSockets.delete(targetId);
    this.state.players = this.state.players.filter((p) => p.id !== targetId);
    for (const [tok, pid] of this.sessionTokens.entries()) {
      if (pid === targetId) this.sessionTokens.delete(tok);
    }

    this.addLog('system', `${target.name} was removed from the lobby by the host.`);
    if (targetSocket && this.broadcaster.onPlayerKicked) {
      this.broadcaster.onPlayerKicked(targetSocket, 'You were removed from the room by the host.');
    }
    this.commitAndBroadcast(true);
    return { ok: true };
  }

  public updateSettings(playerId: string, patch: Partial<RoomSettings>): ActionResponse {
    const player = getPlayer(this.state, playerId);
    if (!player?.isHost) return { ok: false, error: 'Only the host can change room settings.' };
    if (this.state.phase !== 'LOBBY') {
      return { ok: false, error: 'Cannot change settings after the game starts.' };
    }

    if (typeof patch.roomName === 'string' && patch.roomName.trim()) {
      this.state.settings.roomName = patch.roomName.trim().slice(0, 32);
    }
    if (typeof patch.isPublic === 'boolean') {
      this.state.settings.isPublic = patch.isPublic;
    }
    if (patch.mapThemeId && ALL_MAP_THEME_IDS.includes(patch.mapThemeId)) {
      this.state.settings.mapThemeId = patch.mapThemeId;
    }
    if (typeof patch.speedDieEnabled === 'boolean') {
      this.state.settings.speedDieEnabled = patch.speedDieEnabled;
    }
    if (typeof patch.dynamicEconomy === 'boolean') {
      this.state.settings.dynamicEconomy = patch.dynamicEconomy;
    }
    if (typeof patch.skyscrapersEnabled === 'boolean') {
      this.state.settings.skyscrapersEnabled = patch.skyscrapersEnabled;
    }
    if (typeof patch.secretMissions === 'boolean') {
      this.state.settings.secretMissions = patch.secretMissions;
    }
    if (typeof patch.unlockAllTokens === 'boolean') {
      this.state.settings.unlockAllTokens = patch.unlockAllTokens;
    }
    if (typeof patch.maxPlayers === 'number') {
      this.state.settings.maxPlayers = clampInt(
        patch.maxPlayers,
        Math.max(2, this.state.players.length),
        6
      );
    }
    if (typeof patch.startingCash === 'number') {
      this.state.settings.startingCash = clampInt(patch.startingCash, 500, 5000);
      for (const p of this.state.players) {
        p.cash = this.state.settings.startingCash;
        p.netWorth = this.state.settings.startingCash;
      }
    }
    if (typeof patch.turnTimerSeconds === 'number') {
      this.state.settings.turnTimerSeconds =
        patch.turnTimerSeconds === 0 ? 0 : clampInt(patch.turnTimerSeconds, 15, 180);
    }
    if (typeof patch.freeParkingJackpot === 'boolean') {
      this.state.settings.freeParkingJackpot = patch.freeParkingJackpot;
    }
    if (typeof patch.doubleRentFullSet === 'boolean') {
      this.state.settings.doubleRentFullSet = patch.doubleRentFullSet;
    }
    if (typeof patch.evenBuild === 'boolean') {
      this.state.settings.evenBuild = patch.evenBuild;
    }
    if (typeof patch.auctionsEnabled === 'boolean') {
      this.state.settings.auctionsEnabled = patch.auctionsEnabled;
    }
    if (typeof patch.noRentInJail === 'boolean') {
      this.state.settings.noRentInJail = patch.noRentInJail;
    }
    if (typeof patch.allowMortgage === 'boolean') {
      this.state.settings.allowMortgage = patch.allowMortgage;
    }

    this.commitAndBroadcast(true);
    return { ok: true };
  }

  public selectToken(playerId: string, token: TokenType): ActionResponse {
    if (this.state.phase !== 'LOBBY') return { ok: false, error: 'Tokens lock once game starts.' };
    if (!ALL_TOKENS.includes(token)) return { ok: false, error: 'Invalid token choice.' };
    const player = getPlayer(this.state, playerId);
    if (!player) return { ok: false, error: 'Player not found.' };

    const taken = this.state.players.some((p) => p.id !== playerId && p.token === token);
    if (taken) return { ok: false, error: 'That token is already chosen by another friend.' };

    player.token = token;
    this.commitAndBroadcast();
    return { ok: true };
  }

  public selectColor(playerId: string, color: string): ActionResponse {
    if (this.state.phase !== 'LOBBY') return { ok: false, error: 'Colors lock once game starts.' };
    if (!PLAYER_COLORS.includes(color)) return { ok: false, error: 'Invalid color swatch.' };
    const player = getPlayer(this.state, playerId);
    if (!player) return { ok: false, error: 'Player not found.' };

    const taken = this.state.players.some((p) => p.id !== playerId && p.color === color);
    if (taken) return { ok: false, error: 'That color is already chosen by another friend.' };

    player.color = color;
    this.commitAndBroadcast();
    return { ok: true };
  }

  public startGame(hostId: string): ActionResponse {
    const host = getPlayer(this.state, hostId);
    if (!host?.isHost) return { ok: false, error: 'Only the host can start the game.' };
    if (this.state.phase !== 'LOBBY') return { ok: false, error: 'Match already in progress.' };
    if (this.state.players.length < 2) {
      return {
        ok: false,
        error: 'Share the invite link so at least 2 friends are seated before starting.',
      };
    }

    this.resetBoardForNewMatch();
    const first = getPlayer(this.state, this.state.activePlayerId!)!;
    this.addLog('system', `METROPOLIS TYCOON 3D begins! ${first.name} rolls first.`, first);
    this.startTickLoop();
    this.commitAndBroadcast(true);
    return { ok: true };
  }

  public rematch(hostId: string): ActionResponse {
    const host = getPlayer(this.state, hostId);
    if (!host?.isHost) return { ok: false, error: 'Only the host can start a rematch.' };
    if (this.state.phase !== 'GAME_OVER') {
      return { ok: false, error: 'Rematch is available once the current match finishes.' };
    }
    if (this.state.players.length < 2) {
      return { ok: false, error: 'Need at least 2 players for a rematch.' };
    }

    this.state.phase = 'LOBBY';
    this.state.winnerId = null;
    this.state.lastRoll = null;
    this.state.lastCard = null;
    this.state.pendingTrades = [];
    this.state.pendingDebt = null;
    this.state.auction = null;
    for (const p of this.state.players) {
      p.cash = this.state.settings.startingCash;
      p.netWorth = this.state.settings.startingCash;
      p.position = 0;
      p.inJail = false;
      p.jailTurns = 0;
      p.getOutOfJailCards = 0;
      p.isBankrupt = false;
    }
    this.state.properties = createInitialProperties();

    // Auto-seat queued spectators into open seats on rematch!
    const queuedSpecs = this.state.spectators.filter((s) => s.wantsNextMatch);
    for (const spec of queuedSpecs) {
      if (this.state.players.length >= this.state.settings.maxPlayers) break;
      const sockId = this.spectatorSockets.get(spec.id);
      if (!sockId) continue;
      this.spectatorSockets.delete(spec.id);
      this.state.spectators = this.state.spectators.filter((s) => s.id !== spec.id);
      const seat = this.joinPlayer(sockId, spec.name);
      if (seat.ok && this.broadcaster.onSpectatorPromoted) {
        this.broadcaster.onSpectatorPromoted(sockId, seat.payload);
      }
    }

    this.addLog('system', `${host.name} returned the room to the Lobby for a rematch!`);
    this.commitAndBroadcast(true);
    return { ok: true };
  }

  private resetBoardForNewMatch(): void {
    const decks = createShuffledDecks();
    this.chanceDeck = decks.chanceDeck;
    this.communityDeck = decks.communityDeck;

    for (const p of this.state.players) {
      p.cash = this.state.settings.startingCash;
      p.position = 0;
      p.inJail = false;
      p.jailTurns = 0;
      p.getOutOfJailCards = 0;
      p.isBankrupt = false;
      p.netWorth = this.state.settings.startingCash;
    }

    this.state.properties = createInitialProperties();
    this.state.housesRemaining = TOTAL_HOUSES_BANK;
    this.state.hotelsRemaining = TOTAL_HOTELS_BANK;
    this.state.skyscrapersRemaining = TOTAL_SKYSCRAPERS_BANK;
    this.state.freeParkingPot = 0;
    this.state.activeMarketEvent = null;
    this.state.pendingTrades = [];
    this.state.pendingDebt = null;
    this.state.auction = null;
    this.state.lastRoll = null;
    this.state.lastCard = null;
    this.state.winnerId = null;
    this.state.pendingBusOptions = null;
    this.state.fxEvents = [];
    this.state.matchStats = {};
    for (const p of this.state.players) {
      this.state.matchStats[p.id] = createEmptyMatchStats();
    }
    this.state.turnOrder = shuffleDeck(this.state.players.map((p) => p.id));
    this.state.activePlayerId = this.state.turnOrder[0];
    this.state.turnNumber = 1;
    this.state.turnHistory = [
      {
        turn: 1,
        netWorths: Object.fromEntries(this.state.players.map((p) => [p.id, p.netWorth])),
      },
    ];
    this.state.doublesStreak = 0;
    this.state.canRollAgain = false;
    this.state.phase = 'AWAITING_ROLL';

    // Privately deal 1 Secret Tycoon Mission per player when enabled
    this.secretMissions.clear();
    if (this.state.settings.secretMissions) {
      const shuffledTemplates = shuffleDeck(SECRET_MISSION_TEMPLATES);
      this.state.players.forEach((p, idx) => {
        const template = shuffledTemplates[idx % shuffledTemplates.length];
        const mission = createMissionForPlayer(template, idx);
        this.secretMissions.set(p.id, mission);
        this.pushPrivateMission(p.id);
      });
    } else {
      for (const p of this.state.players) this.pushPrivateMission(p.id);
    }

    this.resetTurnTimer();
  }

  // =========================================================================
  // AUTHORITATIVE GAMEPLAY ACTIONS
  // =========================================================================

  public rollDice(playerId: string): ActionResponse {
    if (this.state.phase !== 'AWAITING_ROLL') {
      return { ok: false, error: 'Cannot roll dice right now.' };
    }
    if (this.state.activePlayerId !== playerId) {
      return { ok: false, error: 'It is not your turn.' };
    }
    const player = getPlayer(this.state, playerId);
    if (!player || player.isBankrupt) return { ok: false, error: 'Player is not active.' };

    const speedActive = Boolean(this.state.settings.speedDieEnabled && !player.inJail);
    const { d1, d2, speedDie, total, isDoubles, isTriples } = rollServerDice(speedActive);
    const fromPos = player.position;
    const rollId = `roll_${Date.now()}_${generateToken(4)}`;
    this.state.lastCard = null;
    this.state.pendingBusOptions = null;

    // --- JAIL ROLL HANDLING ---
    if (player.inJail) {
      if (isDoubles) {
        player.inJail = false;
        player.jailTurns = 0;
        const toPos = (fromPos + total) % 40;
        const path = buildStepPath(fromPos, toPos);
        player.position = toPos;
        this.state.canRollAgain = false;
        this.state.doublesStreak = 0;

        this.state.lastRoll = {
          rollId,
          d1,
          d2,
          total,
          isDoubles,
          playerId,
          fromPos,
          toPos,
          passedGo: false,
          teleported: false,
          path,
          timestamp: Date.now(),
        };
        this.addLog(
          'jail',
          `${player.name} rolled doubles (${d1}+${d2}) and broke out of Jail to ${getTile(toPos).name}!`,
          player
        );
        this.resolveLanding(playerId, toPos, total);
        this.commitAndBroadcast();
        return { ok: true };
      }

      player.jailTurns += 1;
      if (player.jailTurns < 3) {
        this.state.lastRoll = {
          rollId,
          d1,
          d2,
          total,
          isDoubles: false,
          playerId,
          fromPos,
          toPos: fromPos,
          passedGo: false,
          teleported: false,
          path: [fromPos],
          timestamp: Date.now(),
        };
        this.state.canRollAgain = false;
        this.state.phase = 'AWAITING_END_TURN';
        this.addLog(
          'jail',
          `${player.name} rolled ${d1}+${d2} (attempt ${player.jailTurns}/3) and remains in Jail.`,
          player
        );
        this.commitAndBroadcast();
        return { ok: true };
      }

      // 3rd failed roll -> mandatory $50 bail and move
      player.inJail = false;
      player.jailTurns = 0;
      const toPos = (fromPos + total) % 40;
      const path = buildStepPath(fromPos, toPos);
      player.position = toPos;
      this.state.canRollAgain = false;
      this.state.doublesStreak = 0;

      this.state.lastRoll = {
        rollId,
        d1,
        d2,
        total,
        isDoubles: false,
        playerId,
        fromPos,
        toPos,
        passedGo: false,
        teleported: false,
        path,
        timestamp: Date.now(),
      };

      if (player.cash >= JAIL_BAIL) {
        player.cash -= JAIL_BAIL;
        if (this.state.settings.freeParkingJackpot) this.state.freeParkingPot += JAIL_BAIL;
        recomputeAllNetWorths(this.state);
        this.addLog(
          'jail',
          `${player.name} paid mandatory $${JAIL_BAIL} bail on 3rd turn and moved to ${getTile(toPos).name}.`,
          player,
          -JAIL_BAIL
        );
        this.resolveLanding(playerId, toPos, total);
      } else {
        this.addLog(
          'jail',
          `${player.name} must raise $${JAIL_BAIL} for mandatory 3rd-turn bail!`,
          player
        );
        this.pendingPostBailRoll = { total, fromPos: toPos };
        this.openDebt(playerId, 'BANK', JAIL_BAIL, 'Mandatory 3rd-turn Jail Bail');
      }
      this.commitAndBroadcast();
      return { ok: true };
    }

    // --- SPEED DIE TRIPLES (1-1-1, 2-2-2, 3-3-3): Pick ANY tile on the board! ---
    if (isTriples && speedDie) {
      this.state.doublesStreak = 0;
      this.state.canRollAgain = false;
      this.state.lastRoll = {
        rollId,
        d1,
        d2,
        speedDie,
        isTriples: true,
        total,
        isDoubles: false,
        playerId,
        fromPos,
        toPos: fromPos,
        passedGo: false,
        teleported: false,
        path: [],
        timestamp: Date.now(),
      };
      this.state.phase = 'AWAITING_SPEED_TELEPORT';
      this.resetTurnTimer();
      this.addLog(
        'roll',
        `${player.name} rolled TRIPLES (${d1}-${d2}-${speedDie})! Choose ANY tile on the board to teleport!`,
        player
      );
      this.commitAndBroadcast();
      return { ok: true };
    }

    // --- STANDARD ROLL HANDLING ---
    if (isDoubles) {
      this.state.doublesStreak += 1;
      if (this.state.doublesStreak >= 3) {
        this.state.doublesStreak = 0;
        this.state.canRollAgain = false;
        player.position = JAIL_TILE;
        player.inJail = true;
        player.jailTurns = 0;
        this.state.lastRoll = {
          rollId,
          d1,
          d2,
          speedDie,
          total,
          isDoubles: true,
          playerId,
          fromPos,
          toPos: JAIL_TILE,
          passedGo: false,
          teleported: true,
          path: [JAIL_TILE],
          timestamp: Date.now(),
        };
        this.state.phase = 'AWAITING_END_TURN';
        this.pushFx({ kind: 'JAIL_SLAM', playerId });
        this.addLog(
          'jail',
          `${player.name} rolled 3 consecutive doubles (${d1}+${d2}) — sent to Jail for speeding!`,
          player
        );
        this.commitAndBroadcast();
        return { ok: true };
      }
      this.state.canRollAgain = true;
    } else {
      this.state.doublesStreak = 0;
      this.state.canRollAgain = false;
    }

    // --- SPEED DIE BUS CHOICE (Choose d1, d2, or d1+d2!) ---
    if (speedDie === 'BUS') {
      this.state.pendingBusOptions = { d1, d2, sum: d1 + d2 };
      this.state.lastRoll = {
        rollId,
        d1,
        d2,
        speedDie,
        total: d1 + d2,
        isDoubles,
        playerId,
        fromPos,
        toPos: fromPos,
        passedGo: false,
        teleported: false,
        path: [],
        timestamp: Date.now(),
      };
      this.state.phase = 'AWAITING_BUS_CHOICE';
      this.resetTurnTimer();
      this.addLog(
        'roll',
        `${player.name} rolled ${d1} + ${d2} + 🚌 BUS! Choose to advance ${d1}, ${d2}, or ${d1 + d2} spaces.`,
        player
      );
      this.commitAndBroadcast();
      return { ok: true };
    }

    let rawNext = fromPos + total;
    let passedGo = rawNext >= 40;
    let toPos = rawNext % 40;
    let path = buildStepPath(fromPos, toPos);
    let mrMonopolyTargetName: string | null = null;

    // --- SPEED DIE MR. MONOPOLY BONUS JUMP ---
    if (speedDie === 'MR_MONOPOLY' && toPos !== 30) {
      const jump = findNextMrMonopolyTarget(this.state, playerId, toPos);
      if (jump && jump.tileId !== toPos) {
        const extraPath = buildStepPath(toPos, jump.tileId);
        path = [...path, ...extraPath];
        if (jump.passedGo) passedGo = true;
        toPos = jump.tileId;
        mrMonopolyTargetName = getThemedTileName(
          toPos,
          getTile(toPos).name,
          this.state.settings.mapThemeId
        );
      }
    }

    player.position = toPos;

    if (passedGo) {
      player.cash += GO_SALARY;
      recomputeAllNetWorths(this.state);
      this.pushFx({
        kind: 'CASH_TRANSFER',
        fromId: 'BANK',
        toId: playerId,
        amount: GO_SALARY,
        tileId: 0,
        label: 'GO!',
      });
    }

    this.state.lastRoll = {
      rollId,
      d1,
      d2,
      speedDie,
      total,
      isDoubles,
      playerId,
      fromPos,
      toPos,
      passedGo,
      teleported: false,
      path,
      timestamp: Date.now(),
    };

    const destName = getThemedTileName(toPos, getTile(toPos).name, this.state.settings.mapThemeId);
    const speedTag =
      typeof speedDie === 'number'
        ? ` + ⚡${speedDie}`
        : speedDie === 'MR_MONOPOLY'
          ? ' + 🎩 Tycoon'
          : '';
    this.addLog(
      'roll',
      `${player.name} rolled ${d1} + ${d2}${speedTag} = ${total}${isDoubles ? ' (DOUBLES!)' : ''} → ${mrMonopolyTargetName ? `🎩 ${mrMonopolyTargetName}` : destName}${passedGo ? ' (+GO)' : ''}.`,
      player
    );

    this.resolveLanding(playerId, toPos, total);
    this.commitAndBroadcast();
    return { ok: true };
  }

  public chooseBusMove(playerId: string, steps: number): ActionResponse {
    if (
      this.state.phase !== 'AWAITING_BUS_CHOICE' ||
      this.state.activePlayerId !== playerId ||
      !this.state.pendingBusOptions
    ) {
      return { ok: false, error: 'No Speed Die Bus move is pending.' };
    }
    const opts = this.state.pendingBusOptions;
    if (steps !== opts.d1 && steps !== opts.d2 && steps !== opts.sum) {
      return { ok: false, error: `Choose ${opts.d1}, ${opts.d2}, or ${opts.sum} spaces.` };
    }
    const player = getPlayer(this.state, playerId)!;
    const fromPos = player.position;
    const rawNext = fromPos + steps;
    const passedGo = rawNext >= 40;
    const toPos = rawNext % 40;
    const path = buildStepPath(fromPos, toPos);
    player.position = toPos;
    this.state.pendingBusOptions = null;

    if (passedGo) {
      player.cash += GO_SALARY;
      recomputeAllNetWorths(this.state);
      this.pushFx({
        kind: 'CASH_TRANSFER',
        fromId: 'BANK',
        toId: playerId,
        amount: GO_SALARY,
        tileId: 0,
        label: 'GO!',
      });
    }

    const rollId = `bus_${Date.now()}_${generateToken(4)}`;
    this.state.lastRoll = {
      rollId,
      d1: opts.d1,
      d2: opts.d2,
      speedDie: 'BUS',
      total: steps,
      isDoubles: opts.d1 === opts.d2,
      playerId,
      fromPos,
      toPos,
      passedGo,
      teleported: false,
      path,
      timestamp: Date.now(),
    };

    const destName = getThemedTileName(toPos, getTile(toPos).name, this.state.settings.mapThemeId);
    this.addLog(
      'roll',
      `🚌 ${player.name} took the Express Bus ${steps} space${steps === 1 ? '' : 's'} → ${destName}${passedGo ? ' (+GO)' : ''}.`,
      player
    );

    this.resolveLanding(playerId, toPos, steps);
    this.commitAndBroadcast();
    return { ok: true };
  }

  public chooseSpeedTeleport(playerId: string, tileId: number): ActionResponse {
    if (this.state.phase !== 'AWAITING_SPEED_TELEPORT' || this.state.activePlayerId !== playerId) {
      return { ok: false, error: 'No Speed Die Triples teleport is pending.' };
    }
    const target = Math.floor(tileId);
    if (!Number.isInteger(target) || target < 0 || target > 39) {
      return { ok: false, error: 'Invalid destination tile.' };
    }
    const player = getPlayer(this.state, playerId)!;
    const fromPos = player.position;
    const passedGo = target !== fromPos && target < fromPos;
    player.position = target;

    if (passedGo) {
      player.cash += GO_SALARY;
      recomputeAllNetWorths(this.state);
      this.pushFx({
        kind: 'CASH_TRANSFER',
        fromId: 'BANK',
        toId: playerId,
        amount: GO_SALARY,
        tileId: 0,
        label: 'GO!',
      });
    }

    const rollId = `trip_${Date.now()}_${generateToken(4)}`;
    this.state.lastRoll = {
      rollId,
      d1: this.state.lastRoll?.d1 ?? 1,
      d2: this.state.lastRoll?.d2 ?? 1,
      speedDie: this.state.lastRoll?.speedDie,
      isTriples: true,
      total: this.state.lastRoll?.total ?? 3,
      isDoubles: false,
      playerId,
      fromPos,
      toPos: target,
      passedGo,
      teleported: true,
      path: [target],
      timestamp: Date.now(),
    };

    const destName = getThemedTileName(target, getTile(target).name, this.state.settings.mapThemeId);
    this.addLog(
      'roll',
      `⚡ ${player.name} used Triples Teleport → ${destName}${passedGo ? ' (+GO)' : ''}!`,
      player
    );

    this.resolveLanding(playerId, target, this.state.lastRoll.total);
    this.commitAndBroadcast();
    return { ok: true };
  }

  public payBail(playerId: string): ActionResponse {
    if (this.state.phase !== 'AWAITING_ROLL' || this.state.activePlayerId !== playerId) {
      return { ok: false, error: 'You can only pay bail at the start of your turn.' };
    }
    const player = getPlayer(this.state, playerId);
    if (!player || !player.inJail) return { ok: false, error: 'You are not in Jail.' };
    if (player.cash < JAIL_BAIL) {
      return { ok: false, error: `Insufficient funds (need $${JAIL_BAIL} for bail).` };
    }

    player.cash -= JAIL_BAIL;
    player.inJail = false;
    player.jailTurns = 0;
    if (this.state.settings.freeParkingJackpot) {
      this.state.freeParkingPot += JAIL_BAIL;
    }
    recomputeAllNetWorths(this.state);
    this.addLog('jail', `${player.name} paid $${JAIL_BAIL} bail and is free to roll.`, player, -JAIL_BAIL);
    this.commitAndBroadcast();
    return { ok: true };
  }

  public useJailCard(playerId: string): ActionResponse {
    if (this.state.phase !== 'AWAITING_ROLL' || this.state.activePlayerId !== playerId) {
      return { ok: false, error: 'You can only use a Jail Free card at the start of your turn.' };
    }
    const player = getPlayer(this.state, playerId);
    if (!player || !player.inJail) return { ok: false, error: 'You are not in Jail.' };
    if (player.getOutOfJailCards <= 0) {
      return { ok: false, error: 'You do not hold a Get Out of Jail Free card.' };
    }

    player.getOutOfJailCards -= 1;
    player.inJail = false;
    player.jailTurns = 0;
    this.chanceDeck.push('ch_jail_free');
    this.addLog('jail', `${player.name} used a Get Out of Jail Free card!`, player);
    this.commitAndBroadcast();
    return { ok: true };
  }

  public buyProperty(playerId: string): ActionResponse {
    if (
      this.state.phase !== 'AWAITING_BUY_DECISION' ||
      this.state.activePlayerId !== playerId ||
      this.state.pendingBuyTileId === null
    ) {
      return { ok: false, error: 'No property purchase is pending for you.' };
    }

    const player = getPlayer(this.state, playerId)!;
    const tileId = this.state.pendingBuyTileId;
    const tile = getTile(tileId);
    const prop = this.state.properties[tileId];
    const price = tile.price ?? 0;

    if (!prop || prop.ownerId !== null) {
      return { ok: false, error: 'Property is no longer available.' };
    }
    if (player.cash < price) {
      return { ok: false, error: `Insufficient funds ($${price} required).` };
    }

    player.cash -= price;
    prop.ownerId = playerId;
    this.state.pendingBuyTileId = null;
    this.state.buyDecisionEndsAt = null;
    recomputeAllNetWorths(this.state);

    this.addLog('purchase', `${player.name} purchased ${tile.name} for $${price}.`, player, -price);
    this.finishMoveStep();
    this.commitAndBroadcast();
    return { ok: true };
  }

  public declineProperty(playerId: string): ActionResponse {
    if (
      this.state.phase !== 'AWAITING_BUY_DECISION' ||
      this.state.activePlayerId !== playerId ||
      this.state.pendingBuyTileId === null
    ) {
      return { ok: false, error: 'No pending property offer to decline.' };
    }

    const player = getPlayer(this.state, playerId)!;
    const tileId = this.state.pendingBuyTileId;
    const tile = getTile(tileId);

    if (this.state.settings.auctionsEnabled) {
      this.addLog('auction', `${player.name} declined ${tile.name} — live Auction started!`, player);
      this.startAuction(tileId);
    } else {
      this.state.pendingBuyTileId = null;
      this.state.buyDecisionEndsAt = null;
      this.addLog('purchase', `${player.name} passed on ${tile.name}.`, player);
      this.finishMoveStep();
    }

    this.commitAndBroadcast();
    return { ok: true };
  }

  public placeBid(playerId: string, amount: number): ActionResponse {
    const auction = this.state.auction;
    if (this.state.phase !== 'AUCTION' || !auction) {
      return { ok: false, error: 'No live auction is active.' };
    }
    const player = getPlayer(this.state, playerId);
    if (!player || player.isBankrupt) {
      return { ok: false, error: 'Bankrupt players cannot bid.' };
    }
    if (auction.passedPlayerIds.includes(playerId)) {
      return { ok: false, error: 'You already folded from this auction.' };
    }
    if (auction.highestBidderId === playerId) {
      return { ok: false, error: 'You already hold the highest bid.' };
    }

    const rounded = Math.floor(amount);
    const minRequired = auction.highestBidderId === null ? 10 : auction.highestBid + 10;
    if (!Number.isFinite(rounded) || rounded < minRequired) {
      return { ok: false, error: `Minimum valid bid is $${minRequired}.` };
    }
    if (rounded > player.cash) {
      return { ok: false, error: `Bid exceeds your available cash ($${player.cash}).` };
    }

    const now = Date.now();
    auction.highestBid = rounded;
    auction.highestBidderId = playerId;
    auction.bidHistory.push({
      playerId,
      playerName: player.name,
      amount: rounded,
      timestamp: now,
    });
    if (auction.bidHistory.length > 20) {
      auction.bidHistory.shift();
    }

    let extended = false;
    if (auction.endsAt - now < AUCTION_ANTI_SNIPE_MS) {
      auction.endsAt = now + AUCTION_ANTI_SNIPE_MS;
      auction.extensionCount += 1;
      extended = true;
    }

    this.addLog(
      'auction',
      `${player.name} bid $${rounded} on ${getTile(auction.tileId).name}${extended ? ' (+3s anti-snipe!)' : ''}.`,
      player,
      rounded
    );

    this.checkAuctionEarlyCompletion();
    this.commitAndBroadcast();
    return { ok: true };
  }

  public passAuction(playerId: string): ActionResponse {
    const auction = this.state.auction;
    if (this.state.phase !== 'AUCTION' || !auction) {
      return { ok: false, error: 'No live auction is active.' };
    }
    const player = getPlayer(this.state, playerId);
    if (!player || player.isBankrupt) return { ok: false, error: 'Invalid player.' };
    if (auction.highestBidderId === playerId) {
      return { ok: false, error: 'Highest bidder cannot fold.' };
    }
    if (auction.passedPlayerIds.includes(playerId)) {
      return { ok: true };
    }

    auction.passedPlayerIds.push(playerId);
    this.addLog('auction', `${player.name} folded from the auction.`, player);
    this.checkAuctionEarlyCompletion();
    this.commitAndBroadcast();
    return { ok: true };
  }

  public buildStructure(playerId: string, tileId: number): ActionResponse {
    if (this.state.phase === 'LOBBY' || this.state.phase === 'GAME_OVER' || this.state.phase === 'AUCTION') {
      return { ok: false, error: 'Cannot build structures during this phase.' };
    }
    const res = applyBuildStructure(this.state, playerId, tileId);
    if (!res.ok) return { ok: false, error: res.error };

    const player = getPlayer(this.state, playerId)!;
    const tile = getTile(tileId);
    const prop = this.state.properties[tileId];
    this.getOrCreateStats(playerId).structuresBuilt += 1;
    this.pushFx({
      kind: 'STRUCTURE_SLAM',
      playerId,
      tileId,
      level: prop?.houses ?? 1,
    });
    const label = res.isSkyscraper ? 'Skyscraper Landmark' : res.isHotel ? 'Hotel' : 'House';
    this.addLog(
      'build',
      `${player.name} built a ${label} on ${getThemedTileName(tileId, tile.name, this.state.settings.mapThemeId)} (-${res.cost}).`,
      player,
      -(res.cost ?? 0)
    );
    this.commitAndBroadcast();
    return { ok: true };
  }

  public sellStructure(playerId: string, tileId: number): ActionResponse {
    if (this.state.phase === 'LOBBY' || this.state.phase === 'GAME_OVER' || this.state.phase === 'AUCTION') {
      return { ok: false, error: 'Cannot sell structures during this phase.' };
    }
    const res = applySellStructure(this.state, playerId, tileId);
    if (!res.ok) return { ok: false, error: res.error };

    const player = getPlayer(this.state, playerId)!;
    const tile = getTile(tileId);
    const soldLabel = res.wasSkyscraper ? 'Skyscraper' : res.wasHotel ? 'Hotel' : 'House';
    this.addLog(
      'build',
      `${player.name} sold a ${soldLabel} on ${getThemedTileName(tileId, tile.name, this.state.settings.mapThemeId)} (+${res.refund}).`,
      player,
      res.refund
    );
    this.commitAndBroadcast();
    return { ok: true };
  }

  public mortgageProperty(playerId: string, tileId: number): ActionResponse {
    if (this.state.phase === 'LOBBY' || this.state.phase === 'GAME_OVER' || this.state.phase === 'AUCTION') {
      return { ok: false, error: 'Cannot mortgage properties during this phase.' };
    }
    const res = applyMortgageProperty(this.state, playerId, tileId);
    if (!res.ok) return { ok: false, error: res.error };

    const player = getPlayer(this.state, playerId)!;
    const tile = getTile(tileId);
    this.addLog(
      'purchase',
      `${player.name} mortgaged ${tile.name} for +$${res.payout}.`,
      player,
      res.payout
    );
    this.commitAndBroadcast();
    return { ok: true };
  }

  public unmortgageProperty(playerId: string, tileId: number): ActionResponse {
    if (this.state.phase === 'LOBBY' || this.state.phase === 'GAME_OVER' || this.state.phase === 'AUCTION') {
      return { ok: false, error: 'Cannot unmortgage properties during this phase.' };
    }
    const res = applyUnmortgageProperty(this.state, playerId, tileId);
    if (!res.ok) return { ok: false, error: res.error };

    const player = getPlayer(this.state, playerId)!;
    const tile = getTile(tileId);
    this.addLog(
      'purchase',
      `${player.name} unmortgaged ${tile.name} for -$${res.cost} (incl. 10% interest).`,
      player,
      -(res.cost ?? 0)
    );
    this.commitAndBroadcast();
    return { ok: true };
  }

  public proposeTrade(
    fromPlayerId: string,
    payload: {
      toPlayerId: string;
      offerCash: number;
      requestCash: number;
      offerTileIds: number[];
      requestTileIds: number[];
      offerJailCards: number;
      requestJailCards: number;
      note?: string;
    },
    revision = 1
  ): ActionResponse {
    if (this.state.phase === 'LOBBY' || this.state.phase === 'GAME_OVER' || this.state.phase === 'AUCTION') {
      return { ok: false, error: 'Trading is paused during Lobby, Auction, or Game Over.' };
    }

    const offerInput = {
      fromPlayerId,
      toPlayerId: payload.toPlayerId,
      offerCash: Math.max(0, Math.floor(payload.offerCash || 0)),
      requestCash: Math.max(0, Math.floor(payload.requestCash || 0)),
      offerTileIds: payload.offerTileIds || [],
      requestTileIds: payload.requestTileIds || [],
      offerJailCards: Math.max(0, Math.floor(payload.offerJailCards || 0)),
      requestJailCards: Math.max(0, Math.floor(payload.requestJailCards || 0)),
    };

    const check = validateTradeOffer(this.state, offerInput);
    if (!check.valid) return { ok: false, error: check.reason };

    const cleanNote = payload.note?.trim().slice(0, 120) || undefined;
    const offer: TradeOffer = {
      id: `tr_${Date.now()}_${generateToken(4)}`,
      ...offerInput,
      revision,
      note: cleanNote,
      status: 'PENDING',
      createdAt: Date.now(),
    };

    this.state.pendingTrades = [
      ...this.state.pendingTrades.filter((t) => t.status === 'PENDING').slice(-10),
      offer,
    ];

    const from = getPlayer(this.state, fromPlayerId)!;
    const to = getPlayer(this.state, payload.toPlayerId)!;
    this.addLog(
      'trade',
      `${from.name} sent a ${revision > 1 ? `counter-offer (v${revision})` : 'trade proposal'} to ${to.name}${cleanNote ? `: "${cleanNote}"` : '.'}`,
      from
    );
    this.commitAndBroadcast();
    return { ok: true };
  }

  public counterTrade(
    playerId: string,
    originalTradeId: string,
    payload: {
      offerCash: number;
      requestCash: number;
      offerTileIds: number[];
      requestTileIds: number[];
      offerJailCards: number;
      requestJailCards: number;
      note?: string;
    }
  ): ActionResponse {
    const original = this.state.pendingTrades.find(
      (t) => t.id === originalTradeId && t.status === 'PENDING'
    );
    if (!original) return { ok: false, error: 'Original trade offer is no longer active.' };
    if (original.toPlayerId !== playerId) {
      return { ok: false, error: 'Only the recipient can counter-offer this trade.' };
    }
    original.status = 'CANCELLED';
    return this.proposeTrade(
      playerId,
      {
        toPlayerId: original.fromPlayerId,
        ...payload,
      },
      (original.revision ?? 1) + 1
    );
  }

  public acceptTrade(playerId: string, tradeId: string): ActionResponse {
    const trade = this.state.pendingTrades.find((t) => t.id === tradeId && t.status === 'PENDING');
    if (!trade) return { ok: false, error: 'Trade offer is no longer pending.' };
    if (trade.toPlayerId !== playerId) {
      return { ok: false, error: 'Only the recipient can accept this trade.' };
    }

    const res = executeTradeSwap(this.state, trade);
    if (!res.valid) {
      trade.status = 'CANCELLED';
      this.commitAndBroadcast();
      return { ok: false, error: res.reason };
    }

    trade.status = 'ACCEPTED';
    this.getOrCreateStats(trade.fromPlayerId).tradesCompleted += 1;
    this.getOrCreateStats(trade.toPlayerId).tradesCompleted += 1;
    const from = getPlayer(this.state, trade.fromPlayerId)!;
    const to = getPlayer(this.state, trade.toPlayerId)!;
    this.addLog('trade', `${to.name} accepted ${from.name}'s trade proposal!`, to);
    this.commitAndBroadcast();
    return { ok: true };
  }

  public declineTrade(playerId: string, tradeId: string): ActionResponse {
    const trade = this.state.pendingTrades.find((t) => t.id === tradeId && t.status === 'PENDING');
    if (!trade) return { ok: false, error: 'Trade offer not found.' };
    if (trade.toPlayerId !== playerId) {
      return { ok: false, error: 'Only the recipient can decline this trade.' };
    }

    trade.status = 'DECLINED';
    const to = getPlayer(this.state, playerId)!;
    this.addLog('trade', `${to.name} declined the trade offer.`, to);
    this.commitAndBroadcast();
    return { ok: true };
  }

  public cancelTrade(playerId: string, tradeId: string): ActionResponse {
    const trade = this.state.pendingTrades.find((t) => t.id === tradeId && t.status === 'PENDING');
    if (!trade) return { ok: false, error: 'Trade offer not found.' };
    if (trade.fromPlayerId !== playerId) {
      return { ok: false, error: 'Only the proposer can cancel this trade.' };
    }

    trade.status = 'CANCELLED';
    this.commitAndBroadcast();
    return { ok: true };
  }

  public payDebt(playerId: string): ActionResponse {
    const debt = this.state.pendingDebt;
    if (this.state.phase !== 'AWAITING_DEBT_RESOLUTION' || !debt || debt.playerId !== playerId) {
      return { ok: false, error: 'You have no pending debt to settle.' };
    }
    const debtor = getPlayer(this.state, playerId)!;
    if (debtor.cash < debt.amount) {
      return {
        ok: false,
        error: `Need $${debt.amount - debtor.cash} more cash. Mortgage properties, sell structures, or trade first.`,
      };
    }

    debtor.cash -= debt.amount;
    if (debt.creditorId === 'BANK') {
      if (this.state.settings.freeParkingJackpot) {
        this.state.freeParkingPot += debt.amount;
      }
      this.addLog('tax', `${debtor.name} settled $${debt.amount} (${debt.reason}).`, debtor, -debt.amount);
    } else {
      const creditor = getPlayer(this.state, debt.creditorId);
      if (creditor && !creditor.isBankrupt) {
        creditor.cash += debt.amount;
        this.addLog(
          'rent',
          `${debtor.name} paid $${debt.amount} to ${creditor.name} (${debt.reason}).`,
          debtor,
          -debt.amount
        );
      }
    }

    this.state.pendingDebt = null;
    recomputeAllNetWorths(this.state);

    if (this.pendingPostBailRoll) {
      const { total, fromPos } = this.pendingPostBailRoll;
      this.pendingPostBailRoll = null;
      this.resolveLanding(playerId, fromPos, total);
    } else {
      this.finishMoveStep();
    }

    this.commitAndBroadcast();
    return { ok: true };
  }

  public declareBankruptcy(playerId: string): ActionResponse {
    if (this.state.phase === 'LOBBY' || this.state.phase === 'GAME_OVER') {
      return { ok: false, error: 'Cannot declare bankruptcy right now.' };
    }
    const player = getPlayer(this.state, playerId);
    if (!player || player.isBankrupt) return { ok: false, error: 'Already bankrupt.' };

    const debt = this.state.pendingDebt?.playerId === playerId ? this.state.pendingDebt : null;
    if (!debt && this.state.activePlayerId !== playerId) {
      return { ok: false, error: 'You can only forfeit on your own turn or while in debt.' };
    }

    const creditorId = debt?.creditorId ?? 'BANK';
    const creditorName =
      creditorId === 'BANK' ? 'the Bank' : (getPlayer(this.state, creditorId)?.name ?? 'the Bank');
    this.pendingPostBailRoll = null;

    const { winnerId } = resolveBankruptcy(this.state, playerId, creditorId);
    this.pushFx({ kind: 'BANKRUPTCY_SPOTLIGHT', playerId });
    this.addLog(
      'bankruptcy',
      `${player.name} declared BANKRUPTCY! Assets transferred to ${creditorName}.`,
      player
    );

    if (winnerId) {
      const winner = getPlayer(this.state, winnerId)!;
      this.addLog('system', `🏆 ${winner.name} wins METROPOLIS TYCOON 3D!`, winner);
      this.stopTickLoop();
      this.recordTurnHistorySnapshot();
      this.broadcaster.onMatchFinished?.(this.snapshot());
    } else if (this.state.activePlayerId === playerId) {
      this.advanceToNextTurn();
    }

    this.commitAndBroadcast(true);
    return { ok: true };
  }

  public endTurn(playerId: string): ActionResponse {
    if (this.state.phase !== 'AWAITING_END_TURN') {
      return { ok: false, error: 'Cannot end turn during the current phase.' };
    }
    if (this.state.activePlayerId !== playerId) {
      return { ok: false, error: 'It is not your turn.' };
    }

    this.advanceToNextTurn();
    this.commitAndBroadcast();
    return { ok: true };
  }

  public sendChat(participantId: string, rawMessage: string): ActionResponse {
    const text = rawMessage.trim().slice(0, 220);
    if (!text) return { ok: false, error: 'Empty message.' };

    const player = getPlayer(this.state, participantId);
    if (player) {
      this.addLog('chat', text, player);
      this.commitAndBroadcast();
      return { ok: true };
    }
    const spec = this.state.spectators.find((s) => s.id === participantId);
    if (spec) {
      this.state.logs.push({
        id: `log_${Date.now()}_${generateToken(3)}`,
        type: 'chat',
        message: text,
        playerId: spec.id,
        playerName: `👁️ ${spec.name}`,
        playerColor: '#94a3b8',
        timestamp: Date.now(),
      });
      if (this.state.logs.length > MAX_LOGS) {
        this.state.logs.splice(0, this.state.logs.length - MAX_LOGS);
      }
      this.commitAndBroadcast();
      return { ok: true };
    }
    return { ok: false, error: 'Participant not in room.' };
  }

  public sendEmote(playerId: string, emote: string): ActionResponse {
    const allowed = ['🎩', '💰', '🔥', '😅', '👏', '😱', '🎲', '👑'];
    if (!allowed.includes(emote)) return { ok: false, error: 'Unsupported emote.' };
    const player = getPlayer(this.state, playerId);
    if (!player) return { ok: false, error: 'Player not in room.' };

    this.broadcaster.emitEmote(this.state.roomCode, {
      id: `em_${Date.now()}_${generateToken(3)}`,
      playerId,
      emote,
      timestamp: Date.now(),
    });
    return { ok: true };
  }

  // =========================================================================
  // INTERNAL RESOLUTION HELPERS
  // =========================================================================

  private resolveLanding(
    playerId: string,
    tileId: number,
    diceTotal: number,
    cardRentMultiplier?: number
  ): void {
    const player = getPlayer(this.state, playerId)!;
    const tile = getTile(tileId);

    switch (tile.type) {
      case 'go':
      case 'jail':
        this.finishMoveStep();
        return;

      case 'free_parking':
        if (this.state.settings.freeParkingJackpot && this.state.freeParkingPot > 0) {
          const pot = this.state.freeParkingPot;
          this.state.freeParkingPot = 0;
          player.cash += pot;
          recomputeAllNetWorths(this.state);
          this.pushFx({
            kind: 'JACKPOT_BURST',
            playerId,
            amount: pot,
            tileId: 20,
            label: 'JACKPOT!',
          });
          this.addLog('card', `${player.name} collected the $${pot} Vacation Cash jackpot!`, player, pot);
        }
        this.finishMoveStep();
        return;

      case 'go_to_jail':
        player.position = JAIL_TILE;
        player.inJail = true;
        player.jailTurns = 0;
        this.getOrCreateStats(playerId).jailVisits += 1;
        this.state.doublesStreak = 0;
        this.state.canRollAgain = false;
        if (this.state.lastRoll && this.state.lastRoll.playerId === playerId) {
          this.state.lastRoll.toPos = JAIL_TILE;
          this.state.lastRoll.teleported = true;
        }
        this.state.phase = 'AWAITING_END_TURN';
        this.pushFx({ kind: 'JAIL_SLAM', playerId });
        this.addLog('jail', `${player.name} landed on Go To Jail and was locked up!`, player);
        return;

      case 'tax': {
        const baseTax = tile.taxAmount ?? 100;
        const mult = this.state.activeMarketEvent?.taxMultiplier ?? 1;
        const amount = Math.round(baseTax * mult);
        if (amount <= 0) {
          this.addLog('tax', `🏛️ Civic Tax Relief waived ${tile.name} for ${player.name}!`, player);
          this.finishMoveStep();
          return;
        }
        this.chargePlayer(playerId, 'BANK', amount, tile.name, 'tax');
        return;
      }

      case 'chance':
        this.drawAndResolveCard(playerId, 'chance', diceTotal);
        return;

      case 'community_chest':
        this.drawAndResolveCard(playerId, 'community_chest', diceTotal);
        return;

      case 'property':
      case 'railroad':
      case 'utility': {
        const prop = this.state.properties[tileId];
        if (!prop) {
          this.finishMoveStep();
          return;
        }
        if (prop.ownerId === null) {
          this.state.phase = 'AWAITING_BUY_DECISION';
          this.state.pendingBuyTileId = tileId;
          this.state.buyDecisionEndsAt =
            this.state.settings.turnTimerSeconds === 0 ? null : Date.now() + BUY_DECISION_MS;
          return;
        }
        if (prop.ownerId === playerId || prop.mortgaged) {
          this.finishMoveStep();
          return;
        }

        const rent = calculateRent(this.state, tileId, diceTotal, cardRentMultiplier);
        if (rent <= 0) {
          if (this.state.settings.noRentInJail) {
            const owner = getPlayer(this.state, prop.ownerId);
            if (owner?.inJail) {
              this.addLog(
                'jail',
                `${owner.name} is in Jail — No Rent in Prison rule waived rent on ${tile.name}!`,
                player
              );
            }
          }
          this.finishMoveStep();
          return;
        }
        this.chargePlayer(playerId, prop.ownerId, rent, `Rent for ${tile.name}`, 'rent');
        return;
      }
    }
  }

  private drawAndResolveCard(playerId: string, deckType: CardDeckType, diceTotal: number): void {
    const player = getPlayer(this.state, playerId)!;
    const deck = deckType === 'chance' ? this.chanceDeck : this.communityDeck;
    if (deck.length === 0) {
      const source = deckType === 'chance' ? CHANCE_CARDS : COMMUNITY_CHEST_CARDS;
      deck.push(...shuffleDeck(source.map((c) => c.id)));
    }

    const cardId = deck.shift()!;
    const card = CARD_BY_ID[cardId];
    if (!card) {
      this.finishMoveStep();
      return;
    }

    if (card.effect.kind !== 'GET_OUT_OF_JAIL_FREE') {
      deck.push(cardId);
    }

    this.state.lastCard = {
      eventId: `card_${Date.now()}_${generateToken(3)}`,
      cardId: card.id,
      deck: deckType,
      title: card.title,
      description: card.description,
      playerId,
      timestamp: Date.now(),
    };

    const deckLabel = deckType === 'chance' ? 'Chance' : 'Community Chest';
    this.addLog('card', `${player.name} drew ${deckLabel}: "${card.title}" — ${card.description}`, player);

    const eff = card.effect;
    switch (eff.kind) {
      case 'COLLECT':
        player.cash += eff.amount;
        recomputeAllNetWorths(this.state);
        this.pushFx({
          kind: 'CASH_TRANSFER',
          fromId: 'BANK',
          toId: playerId,
          amount: eff.amount,
          tileId: player.position,
        });
        this.finishMoveStep();
        return;

      case 'PAY':
        this.chargePlayer(playerId, 'BANK', eff.amount, card.title, 'card');
        return;

      case 'GET_OUT_OF_JAIL_FREE':
        player.getOutOfJailCards += 1;
        this.finishMoveStep();
        return;

      case 'GO_TO_JAIL':
        player.position = JAIL_TILE;
        player.inJail = true;
        player.jailTurns = 0;
        this.state.doublesStreak = 0;
        this.state.canRollAgain = false;
        this.state.phase = 'AWAITING_END_TURN';
        this.pushFx({ kind: 'JAIL_SLAM', playerId });
        return;

      case 'COLLECT_FROM_EACH': {
        let collected = 0;
        for (const other of this.state.players) {
          if (other.id === playerId || other.isBankrupt) continue;
          const paid = Math.min(other.cash, eff.amount);
          other.cash -= paid;
          collected += paid;
          if (paid > 0) {
            this.pushFx({
              kind: 'CASH_TRANSFER',
              fromId: other.id,
              toId: playerId,
              amount: paid,
              tileId: player.position,
            });
          }
        }
        player.cash += collected;
        recomputeAllNetWorths(this.state);
        this.finishMoveStep();
        return;
      }

      case 'PAY_EACH': {
        const others = this.state.players.filter((p) => p.id !== playerId && !p.isBankrupt);
        const totalOwed = others.length * eff.amount;
        if (player.cash >= totalOwed) {
          player.cash -= totalOwed;
          for (const other of others) {
            other.cash += eff.amount;
            this.pushFx({
              kind: 'CASH_TRANSFER',
              fromId: playerId,
              toId: other.id,
              amount: eff.amount,
              tileId: player.position,
            });
          }
          recomputeAllNetWorths(this.state);
          this.finishMoveStep();
        } else {
          this.openDebt(playerId, 'BANK', totalOwed, card.title);
        }
        return;
      }

      case 'REPAIRS': {
        const { total } = computeRepairsCost(this.state, playerId, eff.perHouse, eff.perHotel);
        if (total <= 0) {
          this.finishMoveStep();
          return;
        }
        this.chargePlayer(playerId, 'BANK', total, `${card.title} ($${total})`, 'tax');
        return;
      }

      case 'ADVANCE_TO': {
        const fromPos = player.position;
        const passedGo = eff.collectGoIfPassed && (eff.tileId < fromPos || eff.tileId === 0);
        player.position = eff.tileId;
        if (passedGo) {
          player.cash += GO_SALARY;
          recomputeAllNetWorths(this.state);
          this.pushFx({
            kind: 'CASH_TRANSFER',
            fromId: 'BANK',
            toId: playerId,
            amount: GO_SALARY,
            tileId: 0,
            label: 'GO!',
          });
        }
        this.resolveLanding(playerId, eff.tileId, diceTotal);
        return;
      }

      case 'ADVANCE_TO_NEAREST': {
        const { tileId, passedGo } = getNearestTileOfType(player.position, eff.targetType);
        player.position = tileId;
        if (passedGo) {
          player.cash += GO_SALARY;
          recomputeAllNetWorths(this.state);
          this.pushFx({
            kind: 'CASH_TRANSFER',
            fromId: 'BANK',
            toId: playerId,
            amount: GO_SALARY,
            tileId: 0,
            label: 'GO!',
          });
        }
        this.resolveLanding(playerId, tileId, diceTotal, eff.rentMultiplier);
        return;
      }

      case 'GO_BACK': {
        const toPos = (player.position - eff.spaces + 40) % 40;
        player.position = toPos;
        this.resolveLanding(playerId, toPos, diceTotal);
        return;
      }
    }
  }

  private chargePlayer(
    debtorId: string,
    creditorId: string | 'BANK',
    amount: number,
    reason: string,
    logType: LogEntryType
  ): void {
    const debtor = getPlayer(this.state, debtorId)!;
    if (debtor.cash >= amount) {
      debtor.cash -= amount;
      if (creditorId === 'BANK') {
        if (this.state.settings.freeParkingJackpot) {
          this.state.freeParkingPot += amount;
        }
        this.pushFx({
          kind: 'CASH_TRANSFER',
          fromId: debtorId,
          toId: 'BANK',
          amount,
          tileId: debtor.position,
        });
        this.addLog(logType, `${debtor.name} paid $${amount} (${reason}).`, debtor, -amount);
      } else {
        const creditor = getPlayer(this.state, creditorId);
        if (creditor && !creditor.isBankrupt) {
          creditor.cash += amount;
          if (logType === 'rent') {
            const cStats = this.getOrCreateStats(creditorId);
            cStats.rentCollected += amount;
            if (amount > cStats.biggestSingleRent) cStats.biggestSingleRent = amount;
            this.getOrCreateStats(debtorId).rentPaid += amount;
          }
          this.pushFx({
            kind: 'CASH_TRANSFER',
            fromId: debtorId,
            toId: creditorId,
            amount,
            tileId: debtor.position,
            label: logType === 'rent' ? 'RENT' : undefined,
          });
          this.addLog(
            logType,
            `${debtor.name} paid $${amount} to ${creditor.name} (${reason}).`,
            debtor,
            -amount
          );
        }
      }
      recomputeAllNetWorths(this.state);
      this.finishMoveStep();
      return;
    }

    this.openDebt(debtorId, creditorId, amount, reason);
  }

  private openDebt(
    playerId: string,
    creditorId: string | 'BANK',
    amount: number,
    reason: string
  ): void {
    const debtor = getPlayer(this.state, playerId)!;
    const maxCash = computeMaxLiquidationCash(this.state, playerId);

    this.state.pendingDebt = {
      playerId,
      creditorId,
      amount,
      reason,
    };
    this.state.phase = 'AWAITING_DEBT_RESOLUTION';
    this.resetTurnTimer();
    this.addLog(
      'bankruptcy',
      `${debtor.name} owes $${amount} (${reason}) and must raise $${amount - debtor.cash}${maxCash < amount ? ' — insolvent!' : '.'}`,
      debtor
    );
  }

  private startAuction(tileId: number): void {
    const now = Date.now();
    this.state.phase = 'AUCTION';
    this.state.pendingBuyTileId = null;
    this.state.buyDecisionEndsAt = null;
    this.state.turnEndsAt = null;
    this.state.auction = {
      tileId,
      highestBid: 0,
      highestBidderId: null,
      passedPlayerIds: [],
      startedAt: now,
      endsAt: now + AUCTION_DURATION_MS,
      extensionCount: 0,
      bidHistory: [],
    };
  }

  private checkAuctionEarlyCompletion(): void {
    const auction = this.state.auction;
    if (!auction) return;
    const activePlayers = this.state.players.filter((p) => !p.isBankrupt);
    const remainingBidders = activePlayers.filter(
      (p) => !auction.passedPlayerIds.includes(p.id)
    );

    if (remainingBidders.length === 0) {
      this.resolveAuction();
      return;
    }
    if (
      auction.highestBidderId !== null &&
      remainingBidders.length === 1 &&
      remainingBidders[0].id === auction.highestBidderId
    ) {
      this.resolveAuction();
    }
  }

  private resolveAuction(): void {
    const auction = this.state.auction;
    if (!auction) return;
    const tile = getTile(auction.tileId);
    const prop = this.state.properties[auction.tileId];

    if (auction.highestBidderId && auction.highestBid > 0 && prop) {
      const winner = getPlayer(this.state, auction.highestBidderId);
      if (winner && !winner.isBankrupt && winner.cash >= auction.highestBid) {
        winner.cash -= auction.highestBid;
        prop.ownerId = winner.id;
        this.getOrCreateStats(winner.id).auctionsWon += 1;
        recomputeAllNetWorths(this.state);
        this.addLog(
          'auction',
          `SOLD! ${winner.name} won ${tile.name} at auction for $${auction.highestBid}!`,
          winner,
          -auction.highestBid
        );
      }
    } else {
      this.addLog('auction', `Auction closed with no bids. ${tile.name} remains with the Bank.`);
    }

    this.state.auction = null;
    this.resetTurnTimer();
    this.finishMoveStep();
  }

  private finishMoveStep(): void {
    if (this.state.phase === 'GAME_OVER') return;
    const active = this.state.activePlayerId
      ? getPlayer(this.state, this.state.activePlayerId)
      : undefined;

    if (active && !active.isBankrupt && !active.inJail && this.state.canRollAgain) {
      this.state.phase = 'AWAITING_ROLL';
      this.resetTurnTimer();
      return;
    }

    this.state.phase = 'AWAITING_END_TURN';
  }

  private advanceToNextTurn(): void {
    if (this.state.phase === 'GAME_OVER') return;
    const aliveIds = this.state.turnOrder.filter((id) => {
      const p = getPlayer(this.state, id);
      return p && !p.isBankrupt;
    });

    if (aliveIds.length <= 1) {
      this.state.winnerId = aliveIds[0] ?? null;
      this.state.phase = 'GAME_OVER';
      this.state.turnEndsAt = null;
      this.stopTickLoop();
      this.recordTurnHistorySnapshot();
      this.broadcaster.onMatchFinished?.(this.snapshot());
      return;
    }

    const currentIdx = this.state.activePlayerId
      ? this.state.turnOrder.indexOf(this.state.activePlayerId)
      : -1;

    let nextId = aliveIds[0];
    for (let offset = 1; offset <= this.state.turnOrder.length; offset++) {
      const candidate = this.state.turnOrder[(currentIdx + offset) % this.state.turnOrder.length];
      const p = getPlayer(this.state, candidate);
      if (p && !p.isBankrupt) {
        nextId = candidate;
        break;
      }
    }

    this.state.activePlayerId = nextId;
    this.state.turnNumber += 1;
    this.state.doublesStreak = 0;
    this.state.canRollAgain = false;
    this.state.pendingBuyTileId = null;
    this.state.buyDecisionEndsAt = null;
    this.state.pendingBusOptions = null;
    this.state.phase = 'AWAITING_ROLL';

    // Record compact Net Worth timeline snapshot for analytics chart
    this.recordTurnHistorySnapshot();

    // Advance or trigger City News Market Event cycle when enabled
    if (this.state.settings.dynamicEconomy) {
      if (this.state.activeMarketEvent) {
        this.state.activeMarketEvent.turnsRemaining -= 1;
        if (this.state.activeMarketEvent.turnsRemaining <= 0) {
          this.addLog(
            'system',
            `📰 Market Event ended: ${this.state.activeMarketEvent.title}.`
          );
          this.state.activeMarketEvent = null;
        }
      }
      const cadence = Math.max(4, aliveIds.length * 2);
      if (!this.state.activeMarketEvent && this.state.turnNumber >= 4 && this.state.turnNumber % cadence === 0) {
        const nextEvt = rollNextMarketEvent(undefined, Math.max(4, aliveIds.length * 2));
        this.state.activeMarketEvent = nextEvt;
        this.addLog(
          'system',
          `📰 BREAKING NEWS: ${nextEvt.emoji} ${nextEvt.title} — ${nextEvt.description}`
        );
      }
    }

    this.resetTurnTimer();
  }

  private resetTurnTimer(): void {
    this.state.turnEndsAt =
      this.state.settings.turnTimerSeconds === 0
        ? null
        : Date.now() + this.state.settings.turnTimerSeconds * 1000;
  }

  // =========================================================================
  // SERVER TICK LOOP (AUCTIONS & IDLE TURN TIMERS — ZERO BOTS)
  // =========================================================================

  private startTickLoop(): void {
    if (this.disableTickLoop || this.tickInterval) return;
    this.tickInterval = setInterval(() => this.onTick(), 250);
  }

  private stopTickLoop(): void {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  /**
   * Public idempotent deadline check — safe to call on-demand in stateless
   * serverless deployments (Vercel Fluid Compute) before any action or via SYNC_TIMERS.
   * Returns true if a deadline fired and mutated room state.
   */
  public checkDeadlines(): boolean {
    const beforeVersion = this.state.stateVersion;
    this.onTick();
    return this.state.stateVersion !== beforeVersion;
  }

  private onTick(): void {
    const now = Date.now();
    if (this.state.phase === 'LOBBY' || this.state.phase === 'GAME_OVER') return;

    // 1. Live Auction timer expiry
    if (this.state.phase === 'AUCTION' && this.state.auction) {
      if (now >= this.state.auction.endsAt) {
        this.resolveAuction();
        this.commitAndBroadcast();
      }
      return;
    }

    // 2. Buy decision timer expiry
    if (
      this.state.phase === 'AWAITING_BUY_DECISION' &&
      this.state.buyDecisionEndsAt &&
      now >= this.state.buyDecisionEndsAt &&
      this.state.pendingBuyTileId !== null
    ) {
      const actorId = this.state.activePlayerId;
      if (actorId) {
        this.declineProperty(actorId);
      }
      return;
    }

    // 3. Configurable turn timer expiry (only if timer > 0)
    const actorId = this.state.pendingDebt?.playerId ?? this.state.activePlayerId;
    const actor = actorId ? getPlayer(this.state, actorId) : undefined;
    if (!actor || actor.isBankrupt) return;

    if (this.state.turnEndsAt && now >= this.state.turnEndsAt) {
      this.addLog('system', `Turn clock expired for ${actor.name} — auto-advancing.`, actor);
      if (this.state.phase === 'AWAITING_ROLL') {
        this.rollDice(actor.id);
      } else if (this.state.phase === 'AWAITING_BUS_CHOICE' && this.state.pendingBusOptions) {
        this.chooseBusMove(actor.id, this.state.pendingBusOptions.sum);
      } else if (this.state.phase === 'AWAITING_SPEED_TELEPORT') {
        this.chooseSpeedTeleport(actor.id, (actor.position + 3) % 40);
      } else if (this.state.phase === 'AWAITING_BUY_DECISION') {
        this.declineProperty(actor.id);
      } else if (this.state.phase === 'AWAITING_DEBT_RESOLUTION') {
        if (actor.cash >= (this.state.pendingDebt?.amount ?? 0)) {
          this.payDebt(actor.id);
        } else {
          this.declareBankruptcy(actor.id);
        }
      } else if (this.state.phase === 'AWAITING_END_TURN') {
        this.endTurn(actor.id);
      }
    }
  }

  // =========================================================================
  // UTILITIES
  // =========================================================================

  private pickAvailableToken(preferred?: TokenType): TokenType {
    const taken = new Set(this.state.players.map((p) => p.token));
    if (preferred && ALL_TOKENS.includes(preferred) && !taken.has(preferred)) {
      return preferred;
    }
    return BASE_TOKENS.find((t) => !taken.has(t)) ?? BASE_TOKENS[0];
  }

  public getPrivateMissionForPlayer(playerId: string): SecretMission | null {
    return this.secretMissions.get(playerId) ?? null;
  }

  private getOrCreateStats(playerId: string): PlayerMatchStats {
    if (!this.state.matchStats[playerId]) {
      this.state.matchStats[playerId] = createEmptyMatchStats();
    }
    return this.state.matchStats[playerId];
  }

  private recordTurnHistorySnapshot(): void {
    const netWorths: Record<string, number> = {};
    for (const p of this.state.players) {
      netWorths[p.id] = p.isBankrupt ? 0 : p.netWorth;
    }
    this.state.turnHistory.push({ turn: this.state.turnNumber, netWorths });
    if (this.state.turnHistory.length > 120) {
      this.state.turnHistory.shift();
    }
  }

  private pushPrivateMission(playerId: string): void {
    const sockId = this.playerSockets.get(playerId);
    if (!sockId || !this.broadcaster.emitPrivateMission) return;
    const mission = this.secretMissions.get(playerId) ?? null;
    this.broadcaster.emitPrivateMission(sockId, mission ? { ...mission } : null);
  }

  private evaluateAllSecretMissions(): void {
    if (!this.state.settings.secretMissions || this.state.phase === 'LOBBY') return;
    for (const p of this.state.players) {
      const mission = this.secretMissions.get(p.id);
      if (!mission || mission.completed || p.isBankrupt) continue;
      const stats = this.getOrCreateStats(p.id);
      const prevProg = mission.progress;
      const { justCompleted } = evaluateSecretMission(mission, this.state, p.id, {
        rentCollected: stats.rentCollected,
        tradesCompleted: stats.tradesCompleted,
      });
      if (justCompleted) {
        p.cash += mission.reward;
        stats.missionsCompleted += 1;
        recomputeAllNetWorths(this.state);
        this.pushFx({
          kind: 'JACKPOT_BURST',
          playerId: p.id,
          amount: mission.reward,
          tileId: p.position,
          label: 'MISSION!',
        });
        this.addLog(
          'card',
          `🎯 ${p.name} completed Secret Mission "${mission.title}" and earned +${mission.reward}!`,
          p,
          mission.reward
        );
        this.pushPrivateMission(p.id);
      } else if (mission.progress !== prevProg) {
        this.pushPrivateMission(p.id);
      }
    }
  }

  private pickAvailableColor(preferred?: string): string {
    const taken = new Set(this.state.players.map((p) => p.color));
    if (preferred && PLAYER_COLORS.includes(preferred) && !taken.has(preferred)) {
      return preferred;
    }
    return PLAYER_COLORS.find((c) => !taken.has(c)) ?? PLAYER_COLORS[this.state.players.length % PLAYER_COLORS.length];
  }

  private pushFx(
    event:
      | Omit<Extract<FxEvent, { kind: 'CASH_TRANSFER' }>, 'id' | 'timestamp'>
      | Omit<Extract<FxEvent, { kind: 'JAIL_SLAM' }>, 'id' | 'timestamp'>
      | Omit<Extract<FxEvent, { kind: 'JACKPOT_BURST' }>, 'id' | 'timestamp'>
      | Omit<Extract<FxEvent, { kind: 'STRUCTURE_SLAM' }>, 'id' | 'timestamp'>
      | Omit<Extract<FxEvent, { kind: 'BANKRUPTCY_SPOTLIGHT' }>, 'id' | 'timestamp'>
  ): void {
    const full = {
      ...event,
      id: `fx_${Date.now()}_${generateToken(3)}`,
      timestamp: Date.now(),
    } as FxEvent;
    this.state.fxEvents.push(full);
    if (this.state.fxEvents.length > MAX_FX_EVENTS) {
      this.state.fxEvents.splice(0, this.state.fxEvents.length - MAX_FX_EVENTS);
    }
  }

  private addLog(type: LogEntryType, message: string, player?: PlayerState, amount?: number): void {
    const entry: LogEntry = {
      id: `log_${Date.now()}_${generateToken(3)}`,
      type,
      message,
      playerId: player?.id,
      playerName: player?.name,
      playerColor: player?.color,
      amount,
      timestamp: Date.now(),
    };
    this.state.logs.push(entry);
    if (this.state.logs.length > MAX_LOGS) {
      this.state.logs.splice(0, this.state.logs.length - MAX_LOGS);
    }
  }

  private snapshot(): GameState {
    this.state.serverTime = Date.now();
    return structuredClone(this.state);
  }

  private commitAndBroadcast(updatePublicList = false): void {
    this.evaluateAllSecretMissions();
    this.state.stateVersion += 1;
    this.state.serverTime = Date.now();
    this.broadcaster.emitState(this.state.roomCode, this.snapshot());
    this.broadcaster.persistRoom(this.toPersistedRecord());
    if (updatePublicList) {
      this.broadcaster.emitPublicRooms();
    }
  }
}

function createEmptyMatchStats(): PlayerMatchStats {
  return {
    rentCollected: 0,
    rentPaid: 0,
    biggestSingleRent: 0,
    jailVisits: 0,
    auctionsWon: 0,
    tradesCompleted: 0,
    structuresBuilt: 0,
    missionsCompleted: 0,
  };
}

function clampInt(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

function sanitizeName(raw: string): string {
  return (raw || '').replace(/[^\w\s\-'.]/g, '').trim().slice(0, 20);
}
