import {
  ALL_TOKENS,
  CARD_BY_ID,
  CHANCE_CARDS,
  COMMUNITY_CHEST_CARDS,
  getTile,
  PLAYER_COLORS,
} from './boardData.js';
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
  validateTradeOffer,
} from './rulesEngine.js';
import type {
  ActionResponse,
  CardDeckType,
  EmoteEvent,
  GameState,
  LogEntry,
  LogEntryType,
  PersistedRoomRecord,
  PlayerState,
  PublicRoomSummary,
  RoomJoinedPayload,
  RoomPreview,
  RoomSettings,
  TokenType,
  TradeOffer,
} from './types.js';

const BUY_DECISION_MS = 25_000;
const AUCTION_DURATION_MS = 15_000;
const AUCTION_ANTI_SNIPE_MS = 3_000;
const MAX_LOGS = 140;

export interface RoomBroadcaster {
  emitState: (roomCode: string, state: GameState) => void;
  emitEmote: (roomCode: string, emote: EmoteEvent) => void;
  emitPublicRooms: () => void;
  persistRoom: (record: PersistedRoomRecord) => void;
  onPlayerKicked?: (socketId: string, reason: string) => void;
}

export class GameRoom {
  public state: GameState;
  private sessionTokens = new Map<string, string>(); // sessionToken -> playerId
  private playerSockets = new Map<string, string>(); // playerId -> socketId
  private chanceDeck: string[];
  private communityDeck: string[];
  private tickInterval: NodeJS.Timeout | null = null;
  private pendingPostBailRoll: { total: number; fromPos: number } | null = null;

  constructor(
    roomCode: string,
    private readonly broadcaster: RoomBroadcaster,
    initialSettings?: Partial<RoomSettings>,
    restored?: PersistedRoomRecord
  ) {
    if (restored) {
      this.state = structuredClone(restored.state);
      // Backfill new richup.io settings defaults if restoring an older record
      this.state.settings = {
        roomName: this.state.settings.roomName || `Room ${roomCode}`,
        isPublic: this.state.settings.isPublic ?? false,
        startingCash: this.state.settings.startingCash ?? 1500,
        turnTimerSeconds: this.state.settings.turnTimerSeconds ?? 60,
        maxPlayers: this.state.settings.maxPlayers ?? 6,
        freeParkingJackpot: this.state.settings.freeParkingJackpot ?? false,
        doubleRentFullSet: this.state.settings.doubleRentFullSet ?? true,
        evenBuild: this.state.settings.evenBuild ?? true,
        auctionsEnabled: this.state.settings.auctionsEnabled ?? true,
        noRentInJail: this.state.settings.noRentInJail ?? false,
        allowMortgage: this.state.settings.allowMortgage ?? true,
      };
      this.chanceDeck = [...restored.chanceDeck];
      this.communityDeck = [...restored.communityDeck];
      for (const [tok, pid] of Object.entries(restored.sessionTokens)) {
        this.sessionTokens.set(tok, pid);
      }
      for (const p of this.state.players) {
        p.connected = false;
      }
    } else {
      const decks = createShuffledDecks();
      this.chanceDeck = decks.chanceDeck;
      this.communityDeck = decks.communityDeck;
      const settings: RoomSettings = {
        roomName: initialSettings?.roomName?.trim().slice(0, 32) || `Private Table ${roomCode}`,
        isPublic: initialSettings?.isPublic ?? false,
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
      };
      this.state = {
        roomCode,
        phase: 'LOBBY',
        settings,
        players: [],
        properties: createInitialProperties(),
        turnOrder: [],
        activePlayerId: null,
        turnNumber: 0,
        turnEndsAt: null,
        buyDecisionEndsAt: null,
        pendingBuyTileId: null,
        doublesStreak: 0,
        canRollAgain: false,
        lastRoll: null,
        lastCard: null,
        auction: null,
        pendingTrades: [],
        pendingDebt: null,
        freeParkingPot: 0,
        housesRemaining: TOTAL_HOUSES_BANK,
        hotelsRemaining: TOTAL_HOTELS_BANK,
        winnerId: null,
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

  public hasConnectedHumans(): boolean {
    return this.state.players.some((p) => p.connected);
  }

  // =========================================================================
  // LOBBY, FRIEND INVITE JOIN & SESSION RECONNECTION
  // =========================================================================

  public joinPlayer(
    socketId: string,
    rawName: string,
    preferredToken?: TokenType,
    preferredColor?: string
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

    this.playerSockets.set(playerId, socketId);
    player.connected = true;
    player.disconnectedAt = null;

    this.addLog('system', `${player.name} reconnected to their seat.`, player);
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

  public handleDisconnect(socketId: string): void {
    const playerId = this.getPlayerIdBySocket(socketId);
    if (!playerId) return;
    const player = getPlayer(this.state, playerId);
    this.playerSockets.delete(playerId);
    if (!player) return;

    player.connected = false;
    player.disconnectedAt = Date.now();
    this.addLog('system', `${player.name} lost connection (seat held for reconnect).`, player);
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
    this.state.freeParkingPot = 0;
    this.state.pendingTrades = [];
    this.state.pendingDebt = null;
    this.state.auction = null;
    this.state.lastRoll = null;
    this.state.lastCard = null;
    this.state.winnerId = null;
    this.state.turnOrder = shuffleDeck(this.state.players.map((p) => p.id));
    this.state.activePlayerId = this.state.turnOrder[0];
    this.state.turnNumber = 1;
    this.state.doublesStreak = 0;
    this.state.canRollAgain = false;
    this.state.phase = 'AWAITING_ROLL';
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

    const { d1, d2, total, isDoubles } = rollServerDice();
    const fromPos = player.position;
    const rollId = `roll_${Date.now()}_${generateToken(4)}`;
    this.state.lastCard = null;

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

    const rawNext = fromPos + total;
    const passedGo = rawNext >= 40;
    const toPos = rawNext % 40;
    const path = buildStepPath(fromPos, toPos);
    player.position = toPos;

    if (passedGo) {
      player.cash += GO_SALARY;
      recomputeAllNetWorths(this.state);
    }

    this.state.lastRoll = {
      rollId,
      d1,
      d2,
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

    const destTile = getTile(toPos);
    this.addLog(
      'roll',
      `${player.name} rolled ${d1} + ${d2} = ${total}${isDoubles ? ' (DOUBLES!)' : ''} → ${destTile.name}${passedGo ? ' (+$200 GO)' : ''}.`,
      player
    );

    this.resolveLanding(playerId, toPos, total);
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
    this.addLog(
      'build',
      `${player.name} built a ${res.isHotel ? 'Hotel' : 'House'} on ${tile.name} (-$${res.cost}).`,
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
    this.addLog(
      'build',
      `${player.name} sold a ${res.wasHotel ? 'Hotel' : 'House'} on ${tile.name} (+$${res.refund}).`,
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
    }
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

    const offer: TradeOffer = {
      id: `tr_${Date.now()}_${generateToken(4)}`,
      ...offerInput,
      status: 'PENDING',
      createdAt: Date.now(),
    };

    this.state.pendingTrades = [
      ...this.state.pendingTrades.filter((t) => t.status === 'PENDING').slice(-10),
      offer,
    ];

    const from = getPlayer(this.state, fromPlayerId)!;
    const to = getPlayer(this.state, payload.toPlayerId)!;
    this.addLog('trade', `${from.name} proposed a trade to ${to.name}.`, from);
    this.commitAndBroadcast();
    return { ok: true };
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
    this.addLog(
      'bankruptcy',
      `${player.name} declared BANKRUPTCY! Assets transferred to ${creditorName}.`,
      player
    );

    if (winnerId) {
      const winner = getPlayer(this.state, winnerId)!;
      this.addLog('system', `🏆 ${winner.name} wins METROPOLIS TYCOON 3D!`, winner);
      this.stopTickLoop();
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

  public sendChat(playerId: string, rawMessage: string): ActionResponse {
    const player = getPlayer(this.state, playerId);
    if (!player) return { ok: false, error: 'Player not in room.' };
    const text = rawMessage.trim().slice(0, 220);
    if (!text) return { ok: false, error: 'Empty message.' };

    this.addLog('chat', text, player);
    this.commitAndBroadcast();
    return { ok: true };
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
          this.addLog('card', `${player.name} collected the $${pot} Vacation Cash jackpot!`, player, pot);
        }
        this.finishMoveStep();
        return;

      case 'go_to_jail':
        player.position = JAIL_TILE;
        player.inJail = true;
        player.jailTurns = 0;
        this.state.doublesStreak = 0;
        this.state.canRollAgain = false;
        if (this.state.lastRoll && this.state.lastRoll.playerId === playerId) {
          this.state.lastRoll.toPos = JAIL_TILE;
          this.state.lastRoll.teleported = true;
        }
        this.state.phase = 'AWAITING_END_TURN';
        this.addLog('jail', `${player.name} landed on Go To Jail and was locked up!`, player);
        return;

      case 'tax': {
        const amount = tile.taxAmount ?? 100;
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
        return;

      case 'COLLECT_FROM_EACH': {
        let collected = 0;
        for (const other of this.state.players) {
          if (other.id === playerId || other.isBankrupt) continue;
          const paid = Math.min(other.cash, eff.amount);
          other.cash -= paid;
          collected += paid;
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
          for (const other of others) other.cash += eff.amount;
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
        this.addLog(logType, `${debtor.name} paid $${amount} (${reason}).`, debtor, -amount);
      } else {
        const creditor = getPlayer(this.state, creditorId);
        if (creditor && !creditor.isBankrupt) {
          creditor.cash += amount;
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
    this.state.phase = 'AWAITING_ROLL';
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
    if (this.tickInterval) return;
    this.tickInterval = setInterval(() => this.onTick(), 250);
  }

  private stopTickLoop(): void {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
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
    return ALL_TOKENS.find((t) => !taken.has(t)) ?? ALL_TOKENS[0];
  }

  private pickAvailableColor(preferred?: string): string {
    const taken = new Set(this.state.players.map((p) => p.color));
    if (preferred && PLAYER_COLORS.includes(preferred) && !taken.has(preferred)) {
      return preferred;
    }
    return PLAYER_COLORS.find((c) => !taken.has(c)) ?? PLAYER_COLORS[this.state.players.length % PLAYER_COLORS.length];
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
    this.state.stateVersion += 1;
    this.state.serverTime = Date.now();
    this.broadcaster.emitState(this.state.roomCode, this.snapshot());
    this.broadcaster.persistRoom(this.toPersistedRecord());
    if (updatePublicList) {
      this.broadcaster.emitPublicRooms();
    }
  }
}

function clampInt(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

function sanitizeName(raw: string): string {
  return (raw || '').replace(/[^\w\s\-'.]/g, '').trim().slice(0, 20);
}
