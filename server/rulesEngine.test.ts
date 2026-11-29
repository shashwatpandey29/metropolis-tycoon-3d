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
});
