import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { GameRoom, type RoomBroadcaster } from './GameRoom.js';
import {
  applyBuildStructure,
  applyMortgageProperty,
  applySellStructure,
  applyUnmortgageProperty,
  calculateRent,
  canBuildStructure,
  canMortgageProperty,
  executeTradeSwap,
  resolveBankruptcy,
  validateTradeOffer,
} from './rulesEngine.js';

function createMockBroadcaster(): RoomBroadcaster {
  return {
    emitState: () => {},
    emitEmote: () => {},
    emitPublicRooms: () => {},
    persistRoom: () => {},
  };
}

describe('METROPOLIS TYCOON 3D — Humans-Only Richup.io Rules & GameRoom', () => {
  const activeRooms: GameRoom[] = [];

  afterEach(() => {
    while (activeRooms.length) {
      activeRooms.pop()?.destroy();
    }
  });

  function setupTwoPlayerMatch(): { room: GameRoom; p1Id: string; p2Id: string; p1Token: string } {
    const room = new GameRoom('TEST99', createMockBroadcaster());
    activeRooms.push(room);
    const j1 = room.joinPlayer('sock1', 'Alice', 'top_hat');
    const j2 = room.joinPlayer('sock2', 'Bob', 'roadster');
    if (!j1.ok || !j2.ok) throw new Error('Join failed');
    const started = room.startGame(j1.payload.playerId);
    assert.equal(started.ok, true);
    return {
      room,
      p1Id: j1.payload.playerId,
      p2Id: j2.payload.playerId,
      p1Token: j1.payload.sessionToken,
    };
  }

  it('enforces even-building across color monopolies, hotel upgrades, and allows uneven builds when evenBuild=false', () => {
    const { room, p1Id } = setupTwoPlayerMatch();
    const s = room.state;

    s.properties[1].ownerId = p1Id;
    assert.equal(canBuildStructure(s, p1Id, 1).valid, false);

    s.properties[3].ownerId = p1Id;
    assert.equal(applyBuildStructure(s, p1Id, 1).ok, true);
    assert.equal(canBuildStructure(s, p1Id, 1).valid, false); // evenBuild=true blocks uneven

    // Richup.io toggle: disable evenBuild -> allows stacking houses unevenly
    s.settings.evenBuild = false;
    assert.equal(applyBuildStructure(s, p1Id, 1).ok, true);
    assert.equal(s.properties[1].houses, 2);
    assert.equal(s.properties[3].houses, 0);

    // Re-enable evenBuild and verify hotel upgrade & sell
    s.settings.evenBuild = true;
    assert.equal(applyBuildStructure(s, p1Id, 3).ok, true);
    assert.equal(applyBuildStructure(s, p1Id, 3).ok, true);
    for (let i = 0; i < 2; i++) {
      assert.equal(applyBuildStructure(s, p1Id, 1).ok, true);
      assert.equal(applyBuildStructure(s, p1Id, 3).ok, true);
    }
    const hotel = applyBuildStructure(s, p1Id, 1);
    assert.equal(hotel.ok, true);
    assert.equal(hotel.isHotel, true);
    assert.equal(s.properties[1].houses, 5);
    assert.equal(s.hotelsRemaining, 11);

    assert.equal(applySellStructure(s, p1Id, 3).ok, false);
    assert.equal(applySellStructure(s, p1Id, 1).ok, true);
    assert.equal(s.properties[1].houses, 4);
  });

  it('enforces mortgage toggle, no-buildings rule, and exact 10% unmortgage interest', () => {
    const { room, p1Id } = setupTwoPlayerMatch();
    const s = room.state;
    const p1 = s.players.find((p) => p.id === p1Id)!;

    s.properties[37].ownerId = p1Id;
    s.properties[39].ownerId = p1Id;
    applyBuildStructure(s, p1Id, 37);
    assert.equal(canMortgageProperty(s, p1Id, 39).valid, false);

    applySellStructure(s, p1Id, 37);
    s.settings.allowMortgage = false;
    assert.equal(canMortgageProperty(s, p1Id, 39).valid, false);

    s.settings.allowMortgage = true;
    const cashBefore = p1.cash;
    const mort = applyMortgageProperty(s, p1Id, 39);
    assert.equal(mort.ok, true);
    assert.equal(mort.payout, 200);

    const unmort = applyUnmortgageProperty(s, p1Id, 39);
    assert.equal(unmort.ok, true);
    assert.equal(unmort.cost, 220);
    assert.equal(p1.cash, cashBefore - 20);
  });

  it('supports richup.io No Rent in Prison, Double Rent on Full Set, Railroad, and Utility multipliers', () => {
    const { room, p1Id } = setupTwoPlayerMatch();
    const s = room.state;
    const p1 = s.players.find((p) => p.id === p1Id)!;

    s.properties[39].ownerId = p1Id;
    assert.equal(calculateRent(s, 39, 7), 50);

    s.properties[37].ownerId = p1Id;
    assert.equal(calculateRent(s, 39, 7), 100);

    // Disable doubleRentFullSet -> stays base rent
    s.settings.doubleRentFullSet = false;
    assert.equal(calculateRent(s, 39, 7), 50);
    s.settings.doubleRentFullSet = true;

    // Enable noRentInJail -> owner in Jail collects $0
    s.settings.noRentInJail = true;
    p1.inJail = true;
    assert.equal(calculateRent(s, 39, 7), 0);
    p1.inJail = false;
    assert.equal(calculateRent(s, 39, 7), 100);

    s.properties[5].ownerId = p1Id;
    s.properties[15].ownerId = p1Id;
    assert.equal(calculateRent(s, 5, 7), 50);
    assert.equal(calculateRent(s, 5, 7, 2), 100);

    s.properties[12].ownerId = p1Id;
    assert.equal(calculateRent(s, 12, 8), 32);
    s.properties[28].ownerId = p1Id;
    assert.equal(calculateRent(s, 12, 8), 80);
  });

  it('runs synchronized auctions with +3s anti-snipe and respects auctionsEnabled=false', () => {
    const { room, p1Id, p2Id } = setupTwoPlayerMatch();
    const activeId = room.state.activePlayerId!;
    const otherId = activeId === p1Id ? p2Id : p1Id;

    // With auctionsEnabled=false, declining skips auction cleanly
    room.state.settings.auctionsEnabled = false;
    room.state.phase = 'AWAITING_BUY_DECISION';
    room.state.pendingBuyTileId = 6;
    assert.equal(room.declineProperty(activeId).ok, true);
    assert.equal(room.state.phase, 'AWAITING_END_TURN');

    // With auctionsEnabled=true, declining launches live auction with anti-snipe
    room.state.settings.auctionsEnabled = true;
    room.state.phase = 'AWAITING_BUY_DECISION';
    room.state.pendingBuyTileId = 6;
    assert.equal(room.declineProperty(activeId).ok, true);
    assert.equal(room.state.phase, 'AUCTION');

    room.state.auction!.endsAt = Date.now() + 1200;
    assert.equal(room.placeBid(activeId, 50).ok, true);
    assert.equal(room.state.auction!.extensionCount, 1);

    assert.equal(room.placeBid(otherId, 70).ok, true);
    assert.equal(room.passAuction(activeId).ok, true);
    assert.equal(room.state.properties[6].ownerId, otherId);
  });

  it('validates P2P trades, sessionToken reconnection, lobby kick, color selection, and rematch', () => {
    const room = new GameRoom('FRIENDS', createMockBroadcaster());
    activeRooms.push(room);
    const j1 = room.joinPlayer('s1', 'Alice', 'top_hat', '#e0b44c');
    const j2 = room.joinPlayer('s2', 'Bob', 'roadster', '#38bdf8');
    const j3 = room.joinPlayer('s3', 'Charlie', 'battleship', '#f43f5e');
    assert.ok(j1.ok && j2.ok && j3.ok);

    // Select custom color & kick a player in lobby
    assert.equal(room.selectColor(j2.payload.playerId, '#34d399').ok, true);
    assert.equal(room.kickPlayer(j1.payload.playerId, j3.payload.playerId).ok, true);
    assert.equal(room.state.players.length, 2);

    assert.equal(room.startGame(j1.payload.playerId).ok, true);
    const s = room.state;
    const p1Id = j1.payload.playerId;
    const p2Id = j2.payload.playerId;

    s.properties[1].ownerId = p1Id;
    s.properties[6].ownerId = p2Id;
    const offer = {
      id: 't1',
      fromPlayerId: p1Id,
      toPlayerId: p2Id,
      offerCash: 100,
      requestCash: 0,
      offerTileIds: [1],
      requestTileIds: [6],
      offerJailCards: 0,
      requestJailCards: 0,
      status: 'PENDING' as const,
      createdAt: Date.now(),
    };
    assert.equal(validateTradeOffer(s, offer).valid, true);
    assert.equal(executeTradeSwap(s, offer).valid, true);
    assert.equal(s.properties[1].ownerId, p2Id);
    assert.equal(s.properties[6].ownerId, p1Id);

    // Reconnect
    room.handleDisconnect('s1');
    assert.equal(room.reconnectSession('s1_new', j1.payload.sessionToken).ok, true);

    // Bankruptcy -> GAME_OVER -> Rematch back to Lobby
    const { winnerId } = resolveBankruptcy(s, p1Id, p2Id);
    assert.equal(winnerId, p2Id);
    assert.equal(s.phase, 'GAME_OVER');
    assert.equal(room.rematch(p1Id).ok, true);
    assert.equal(s.phase, 'LOBBY');
  });

  it('supports Mega v2.0 World Maps, Speed Die Bus choice, Triples teleport, and FX event ring buffer', () => {
    const room = new GameRoom('V2MAPS', createMockBroadcaster(), {
      mapThemeId: 'royal_india',
      speedDieEnabled: true,
    });
    activeRooms.push(room);
    const j1 = room.joinPlayer('s1', 'Priya', 'top_hat');
    const j2 = room.joinPlayer('s2', 'Rohan', 'roadster');
    assert.ok(j1.ok && j2.ok);
    assert.equal(room.state.settings.mapThemeId, 'royal_india');
    assert.equal(room.state.settings.speedDieEnabled, true);
    assert.equal(room.startGame(j1.payload.playerId).ok, true);

    const activeId = room.state.activePlayerId!;
    // Simulate Speed Die BUS choice phase
    room.state.phase = 'AWAITING_BUS_CHOICE';
    room.state.pendingBusOptions = { d1: 2, d2: 5, sum: 7 };
    assert.equal(room.chooseBusMove(activeId, 4).ok, false); // invalid step
    assert.equal(room.chooseBusMove(activeId, 5).ok, true);
    assert.equal(room.state.players.find((p) => p.id === activeId)?.position, 5);

    // Simulate Speed Die Triples Teleport phase passing GO -> emits GO FX
    room.state.phase = 'AWAITING_SPEED_TELEPORT';
    assert.equal(room.chooseSpeedTeleport(activeId, 3).ok, true);
    assert.equal(room.state.players.find((p) => p.id === activeId)?.position, 3);
    assert.ok(room.state.fxEvents.some((e) => e.kind === 'CASH_TRANSFER' && e.label === 'GO!'));
  });

  it('supports Counter-Offer trading with revisions and Live Spectator auto-promotion on rematch', () => {
    let promotedCount = 0;
    const room = new GameRoom('SOCIAL', {
      ...createMockBroadcaster(),
      onSpectatorPromoted: () => {
        promotedCount += 1;
      },
    });
    activeRooms.push(room);
    const j1 = room.joinPlayer('s1', 'Alice', 'top_hat');
    const j2 = room.joinPlayer('s2', 'Bob', 'roadster');
    assert.ok(j1.ok && j2.ok);
    assert.equal(room.startGame(j1.payload.playerId).ok, true);

    const p1 = j1.payload.playerId;
    const p2 = j2.payload.playerId;
    room.state.properties[1].ownerId = p1;
    room.state.properties[6].ownerId = p2;

    // Propose -> Counter-Offer (v2) -> Accept -> updates tradesCompleted stats!
    assert.equal(
      room.proposeTrade(p1, {
        toPlayerId: p2,
        offerCash: 50,
        requestCash: 0,
        offerTileIds: [1],
        requestTileIds: [6],
        offerJailCards: 0,
        requestJailCards: 0,
      }).ok,
      true
    );
    const origId = room.state.pendingTrades[0].id;
    assert.equal(
      room.counterTrade(p2, origId, {
        offerCash: 0,
        requestCash: 100,
        offerTileIds: [6],
        requestTileIds: [1],
        offerJailCards: 0,
        requestJailCards: 0,
        note: 'Need 100 cash too!',
      }).ok,
      true
    );
    const counter = room.state.pendingTrades.find((t) => t.status === 'PENDING')!;
    assert.equal(counter.revision, 2);
    assert.equal(counter.fromPlayerId, p2);
    assert.equal(room.acceptTrade(p1, counter.id).ok, true);
    assert.equal(room.state.matchStats[p1].tradesCompleted, 1);
    assert.equal(room.state.matchStats[p2].tradesCompleted, 1);

    // Join mid-match as Spectator -> Rematch promotes spectator to seated player!
    const spec = room.joinSpectator('s3', 'Charlie');
    assert.equal(spec.ok, true);
    assert.equal(room.state.spectators.length, 1);
    room.state.phase = 'GAME_OVER';
    assert.equal(room.rematch(p1).ok, true);
    assert.equal(room.state.players.length, 3);
    assert.equal(promotedCount, 1);
  });

  it('enforces Level 6 Skyscrapers, City News market multipliers, and private Secret Missions', () => {
    const privatePushes: string[] = [];
    const room = new GameRoom(
      'TWISTS',
      {
        ...createMockBroadcaster(),
        emitPrivateMission: (sockId, mission) => {
          if (mission) privatePushes.push(`${sockId}:${mission.kind}:${mission.completed}`);
        },
      },
      {
        skyscrapersEnabled: true,
        dynamicEconomy: true,
        secretMissions: true,
      }
    );
    activeRooms.push(room);
    const j1 = room.joinPlayer('s1', 'Alice', 'golden_crown');
    const j2 = room.joinPlayer('s2', 'Bob', 'cyber_drone');
    assert.ok(j1.ok && j2.ok);
    assert.equal(room.startGame(j1.payload.playerId).ok, true);

    const p1 = j1.payload.playerId;
    const s = room.state;
    // Secret missions exist privately per player and are NOT in broadcast state
    assert.ok(room.getPrivateMissionForPlayer(p1));
    assert.equal('secretMissions' in s, false);
    assert.ok(privatePushes.length >= 2);

    // Give Alice monopoly + Hotels on Brown set (tiles 1 & 3), upgrade to Level 6 Skyscraper
    s.players.find((p) => p.id === p1)!.cash = 3000;
    s.properties[1].ownerId = p1;
    s.properties[3].ownerId = p1;
    s.properties[1].houses = 5;
    s.properties[3].houses = 5;

    const sky = applyBuildStructure(s, p1, 3);
    assert.equal(sky.ok, true);
    assert.equal(sky.isSkyscraper, true);
    assert.equal(s.properties[3].houses, 6);
    assert.equal(s.skyscrapersRemaining, 3);
    // Skyscraper rent = 1.5 * Hotel rent (450 * 1.5 = 675)
    assert.equal(calculateRent(s, 3, 7), 675);

    // City News Real Estate Boom (+25% rent -> 675 * 1.25 = 844) & Transit Strike ($0 rail rent)
    s.activeMarketEvent = {
      id: 'mkt_test',
      title: 'Real Estate Boom',
      description: '+25% rent',
      emoji: '📈',
      turnsRemaining: 3,
      rentMultiplier: 1.25,
      railroadRentMultiplier: 0,
    };
    assert.equal(calculateRent(s, 3, 7), Math.round(675 * 1.25));
    s.properties[5].ownerId = p1;
    assert.equal(calculateRent(s, 5, 7), 0);

    // Sell Skyscraper -> reverts cleanly to Hotel (houses=5) and restores supply
    const sold = applySellStructure(s, p1, 3);
    assert.equal(sold.ok, true);
    assert.equal(sold.wasSkyscraper, true);
    assert.equal(s.properties[3].houses, 5);
    assert.equal(s.skyscrapersRemaining, 4);
  });

  it('hydrates full live room state across serverless instances and resolves deadlines on demand', () => {
    const roomA = new GameRoom(
      'VCL001',
      createMockBroadcaster(),
      { secretMissions: true, auctionsEnabled: true },
      undefined,
      { disableTickLoop: true }
    );
    activeRooms.push(roomA);
    const j1 = roomA.joinPlayer('sock_a1', 'Alice');
    const j2 = roomA.joinPlayer('sock_a2', 'Bob');
    assert.ok(j1.ok && j2.ok);
    const spec = roomA.joinSpectator('sock_spec1', 'Watcher');
    assert.ok(spec.ok);
    assert.equal(roomA.startGame(j1.payload.playerId).ok, true);

    const p1 = j1.payload.playerId;
    const p2 = j2.payload.playerId;
    const originalMission = roomA.getPrivateMissionForPlayer(p1);
    assert.ok(originalMission);

    // Open an auction on tile 6 with a bid from Bob, then serialize to simulate Redis storage
    roomA.state.phase = 'AWAITING_BUY_DECISION';
    roomA.state.activePlayerId = p1;
    roomA.state.pendingBuyTileId = 6;
    assert.equal(roomA.declineProperty(p1).ok, true);
    assert.equal(roomA.placeBid(p2, 120).ok, true);

    const serialized = JSON.parse(JSON.stringify(roomA.toPersistedRecord()));

    // Hydrate on a brand-new serverless instance with preserveLiveConnections + disableTickLoop
    const roomB = new GameRoom('VCL001', createMockBroadcaster(), undefined, serialized, {
      preserveLiveConnections: true,
      disableTickLoop: true,
    });
    activeRooms.push(roomB);

    // Connections, socket mappings, spectators, and private secret missions survive intact
    assert.equal(roomB.getPlayerIdBySocket('sock_a1'), p1);
    assert.equal(roomB.getPlayerIdBySocket('sock_a2'), p2);
    assert.equal(roomB.getSpectatorIdBySocket('sock_spec1'), spec.spectatorId);
    assert.equal(roomB.state.players.every((p) => p.connected), true);
    assert.equal(roomB.state.spectators.length, 1);
    assert.equal(roomB.getPrivateMissionForPlayer(p1)?.kind, originalMission.kind);

    // Force auction expiry and resolve via on-demand checkDeadlines() (zero setInterval!)
    assert.ok(roomB.state.auction);
    roomB.state.auction.endsAt = Date.now() - 100;
    const changed = roomB.checkDeadlines();
    assert.equal(changed, true);
    assert.equal(roomB.state.auction, null);
    assert.equal(roomB.state.properties[6].ownerId, p2);
  });

  it('unlocks all 18 3D pieces by default including Spider-Man, Iron Man, Batman, and Captain America', () => {
    const room = new GameRoom('HERO01', createMockBroadcaster());
    activeRooms.push(room);
    assert.equal(room.state.settings.unlockAllTokens, true);

    const p1 = room.joinPlayer('h1', 'Peter', 'spider_man');
    const p2 = room.joinPlayer('h2', 'Tony', 'iron_man');
    const p3 = room.joinPlayer('h3', 'Bruce', 'batman');
    const p4 = room.joinPlayer('h4', 'Steve', 'captain_america');
    assert.ok(p1.ok && p2.ok && p3.ok && p4.ok);
    assert.equal(room.state.players[0].token, 'spider_man');
    assert.equal(room.state.players[1].token, 'iron_man');
    assert.equal(room.state.players[2].token, 'batman');
    assert.equal(room.state.players[3].token, 'captain_america');

    // Switching freely to Thor, Hulk, Black Panther, Wonder Woman, or Royal Crown works in lobby
    assert.equal(room.selectToken(p1.payload.playerId, 'thor').ok, true);
    assert.equal(room.selectToken(p2.payload.playerId, 'hulk').ok, true);
    assert.equal(room.selectToken(p3.payload.playerId, 'black_panther').ok, true);
    assert.equal(room.selectToken(p4.payload.playerId, 'wonder_woman').ok, true);
    assert.equal(room.selectToken(p1.payload.playerId, 'golden_crown').ok, true);
  });
});
