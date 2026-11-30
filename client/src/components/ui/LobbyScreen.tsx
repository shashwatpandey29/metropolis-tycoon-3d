'use client';

import {
  Check,
  Crown,
  Globe,
  Link2,
  Lock,
  LogOut,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Share2,
  Sliders,
  UserMinus,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import {
  ALL_CLIENT_THEMES,
  getClientTheme,
} from '../../network/mapThemes';
import {
  BASE_TOKENS,
  HERO_TOKENS,
  PLAYER_COLORS,
  PRESTIGE_TOKENS,
  TOKEN_META,
  type RoomSettings,
  type TokenType,
} from '../../network/types';
import { useGameStore } from '../../network/useGameStore';
import { CopyButton } from './CopyButton';
import { VoiceBar } from './VoiceBar';

interface LobbyScreenProps {
  initialRoomCode?: string;
}

const RULE_TOGGLES: {
  key: keyof Pick<
    RoomSettings,
    | 'speedDieEnabled'
    | 'dynamicEconomy'
    | 'skyscrapersEnabled'
    | 'secretMissions'
    | 'doubleRentFullSet'
    | 'evenBuild'
    | 'auctionsEnabled'
    | 'freeParkingJackpot'
    | 'noRentInJail'
    | 'allowMortgage'
  >;
  label: string;
  desc: string;
}[] = [
  {
    key: 'speedDieEnabled',
    label: '⚡ Speed Die Turbo Mode',
    desc: '3rd golden die with Bus, Tycoon jump & Triples teleport (~30m games)',
  },
  {
    key: 'dynamicEconomy',
    label: '📰 City News Market Events',
    desc: 'Periodic global twists: Rent Boom, Tax Holiday, Transit Strike & more',
  },
  {
    key: 'skyscrapersEnabled',
    label: '🏙️ Level 6 Skyscraper Landmarks',
    desc: 'Upgrade maxed Hotel monopolies into towering 1.5× rent Skyscrapers',
  },
  {
    key: 'secretMissions',
    label: '🎯 Private Secret Missions',
    desc: 'Each player gets a hidden side objective for a surprise +300 bonus',
  },
  {
    key: 'doubleRentFullSet',
    label: 'Double Rent on Full Set',
    desc: 'Owning all streets of one color doubles base rent',
  },
  {
    key: 'evenBuild',
    label: 'Even Build Rule',
    desc: 'Build & sell houses evenly across color groups',
  },
  {
    key: 'auctionsEnabled',
    label: 'Auction Unbought Properties',
    desc: 'Declining a tile starts a 15s live bidding war',
  },
  {
    key: 'freeParkingJackpot',
    label: 'Vacation Cash (Free Parking)',
    desc: 'Taxes & fines pool on Grand Pavilion',
  },
  {
    key: 'noRentInJail',
    label: 'No Rent in Prison',
    desc: 'Players locked in Jail collect $0 rent',
  },
  {
    key: 'allowMortgage',
    label: 'Allow Mortgaging',
    desc: 'Mortgage unimproved properties for emergency cash',
  },
];

export function LobbyScreen({ initialRoomCode = '' }: LobbyScreenProps) {
  const connectionStatus = useGameStore((s) => s.connectionStatus);
  const gameState = useGameStore((s) => s.gameState);
  const playerId = useGameStore((s) => s.playerId);
  const savedSession = useGameStore((s) => s.savedSession);
  const publicRooms = useGameStore((s) => s.publicRooms);
  const myProfile = useGameStore((s) => s.myProfile);
  const leaderboard = useGameStore((s) => s.leaderboard);
  const roomPreview = useGameStore((s) => s.roomPreview);
  const roomPreviewError = useGameStore((s) => s.roomPreviewError);
  const busyAction = useGameStore((s) => s.busyAction);

  const fetchRoomPreview = useGameStore((s) => s.fetchRoomPreview);
  const clearRoomPreview = useGameStore((s) => s.clearRoomPreview);
  const createRoom = useGameStore((s) => s.createRoom);
  const joinRoom = useGameStore((s) => s.joinRoom);
  const joinSpectator = useGameStore((s) => s.joinSpectator);
  const reconnectSavedSession = useGameStore((s) => s.reconnectSavedSession);
  const leaveRoom = useGameStore((s) => s.leaveRoom);
  const refreshPublicRooms = useGameStore((s) => s.refreshPublicRooms);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const selectToken = useGameStore((s) => s.selectToken);
  const selectColor = useGameStore((s) => s.selectColor);
  const kickPlayer = useGameStore((s) => s.kickPlayer);
  const startGame = useGameStore((s) => s.startGame);
  const sendChat = useGameStore((s) => s.sendChat);

  const [tab, setTab] = useState<'play' | 'join'>(initialRoomCode ? 'join' : 'play');
  const [playerName, setPlayerName] = useState('');
  const [selectedToken, setSelectedToken] = useState<TokenType>('spider_man');
  const [selectedColor, setSelectedColor] = useState<string>(PLAYER_COLORS[0]);
  const [joinCode, setJoinCode] = useState(initialRoomCode.toUpperCase());
  const [lobbyChatDraft, setLobbyChatDraft] = useState('');
  const [canNativeShare, setCanNativeShare] = useState(false);

  const inviteUrlId = useId();
  const roomCodeId = useId();

  useEffect(() => {
    setCanNativeShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function');
  }, []);

  const isServerReachable = connectionStatus === 'connected' || connectionStatus === 'ready';

  useEffect(() => {
    if (initialRoomCode && isServerReachable && !gameState) {
      const code = initialRoomCode.trim().toUpperCase();
      setJoinCode(code);
      setTab('join');
      void fetchRoomPreview(code);
    }
  }, [initialRoomCode, isServerReachable, gameState, fetchRoomPreview]);

  const inviteUrl =
    typeof window !== 'undefined' && gameState
      ? `${window.location.origin}/?room=${gameState.roomCode}`
      : '';

  const handleNativeShare = async () => {
    if (!inviteUrl || !gameState || typeof navigator === 'undefined' || !navigator.share) return;
    try {
      await navigator.share({
        title: `Join ${gameState.settings.roomName} — METROPOLIS TYCOON 3D`,
        text: `Jump into our 3D Monopoly table (#${gameState.roomCode})!`,
        url: inviteUrl,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  // =========================================================================
  // WAITING ROOM SALON (MOBILE-FIRST SCROLLABLE, SAFE-AREA PADDED)
  // =========================================================================
  if (gameState && gameState.phase === 'LOBBY') {
    const me = gameState.players.find((p) => p.id === playerId);
    const isHost = Boolean(me?.isHost);
    const takenTokens = new Map<TokenType, string>();
    const takenColors = new Map<string, string>();
    for (const p of gameState.players) {
      takenTokens.set(p.token, p.id);
      takenColors.set(p.color, p.id);
    }
    const lobbyMessages = gameState.logs
      .filter((l) => l.type === 'chat' || l.type === 'system')
      .slice(-20);

    return (
      <div className="pointer-events-auto fixed inset-0 z-20 flex items-start justify-center overflow-y-auto overscroll-contain bg-[#07110e]/78 safe-top safe-bottom safe-x sm:items-center sm:p-5 backdrop-blur-md">
        <div className="my-2 w-full max-w-5xl rounded-2xl border border-amber-400/35 bg-gradient-to-b from-[#13211d]/96 to-[#0a1210]/98 p-4 text-amber-50 shadow-2xl sm:my-auto sm:p-6">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-400/20 pb-3.5">
            <div className="min-w-0">
              <p className="text-[10px] font-bold tracking-[0.24em] text-amber-400 uppercase sm:text-[11px]">
                Metropolis Tycoon 3D · Friends Only
              </p>
              <h1 className="font-serif text-xl font-bold text-amber-100 sm:text-3xl">
                {gameState.settings.roomName}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <VoiceBar />
              <div className="flex items-center gap-2 rounded-xl border border-amber-400/30 bg-black/40 px-2.5 py-1">
                <span className="text-xs text-amber-200/70">Code</span>
                <code
                  id={roomCodeId}
                  className="font-mono text-sm font-extrabold tracking-widest text-amber-300 sm:text-base"
                >
                  {gameState.roomCode}
                </code>
                <CopyButton targetId={roomCodeId} label="Copy room code" />
              </div>

              <button
                type="button"
                onClick={() => void leaveRoom()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/30 bg-rose-950/50 px-3 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-900/60"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Leave
              </button>
            </div>
          </div>

          {/* Share Invite Link Bar (with Native Mobile Share Sheet Button!) */}
          <div className="mt-3.5 flex flex-col gap-2.5 rounded-xl border-2 border-emerald-400/35 bg-emerald-950/40 p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300">
                <Link2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold tracking-wider text-emerald-300 uppercase sm:text-[11px]">
                  Invite Friends To Join
                </p>
                <p id={inviteUrlId} className="truncate font-mono text-xs text-emerald-50">
                  {inviteUrl}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <CopyButton
                targetId={inviteUrlId}
                label="Copy invite link"
                visibleText="Copy Link"
                className="flex-1 border-emerald-400/50 bg-emerald-500/25 px-3.5 py-2 text-emerald-100 hover:bg-emerald-500/35 sm:flex-none"
              />
              {canNativeShare && (
                <button
                  type="button"
                  onClick={() => void handleNativeShare()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-bold text-stone-950 transition hover:bg-emerald-400 sm:flex-none"
                >
                  <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Share
                </button>
              )}
            </div>
          </div>

          {/* Main 2-Column Responsive Layout */}
          <div className="mt-4 grid gap-4 lg:grid-cols-12">
            {/* Left (7 cols): Players + Appearance + Lobby Chat */}
            <div className="space-y-4 lg:col-span-7">
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-amber-200">
                    <Users className="h-4 w-4 text-amber-400" aria-hidden="true" />
                    Friends Seated ({gameState.players.length}/{gameState.settings.maxPlayers})
                  </h2>
                  <span className="text-[11px] text-white/50">Humans only</span>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  {gameState.players.map((p) => {
                    const meta = TOKEN_META[p.token];
                    return (
                      <div
                        key={p.id}
                        className={`flex items-center justify-between rounded-xl border p-2.5 sm:p-3 ${
                          p.id === playerId
                            ? 'border-amber-400/65 bg-amber-500/12'
                            : 'border-white/10 bg-black/35'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="relative">
                            <span
                              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 bg-black/55 text-lg"
                              style={{ borderColor: p.color }}
                            >
                              {meta.glyph}
                            </span>
                            <span
                              className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border border-black ${
                                p.connected ? 'bg-emerald-400' : 'bg-amber-400'
                              }`}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-sm font-bold text-white">
                                {p.name}
                              </span>
                              {p.isHost && (
                                <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-label="Host" />
                              )}
                              {p.id === playerId && (
                                <span className="rounded bg-amber-400/20 px-1.5 py-0.2 text-[10px] font-bold text-amber-200">
                                  YOU
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-amber-200/70">
                              {meta.label} · {p.connected ? 'Ready' : 'Reconnecting...'}
                            </p>
                          </div>
                        </div>

                        {isHost && p.id !== playerId && (
                          <button
                            type="button"
                            onClick={() => void kickPlayer(p.id)}
                            aria-label={`Remove ${p.name}`}
                            className="rounded-lg p-2 text-rose-300/80 transition hover:bg-rose-500/20 hover:text-rose-200"
                          >
                            <UserMinus className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    );
                  })}

                  {Array.from({
                    length: Math.max(0, gameState.settings.maxPlayers - gameState.players.length),
                  }).map((_, idx) => (
                    <div
                      key={`open_${idx}`}
                      className="flex items-center justify-center rounded-xl border border-dashed border-white/12 bg-black/15 p-3 text-xs text-white/40"
                    >
                      Waiting for friend...
                    </div>
                  ))}
                </div>
              </div>

              {/* Appearance Customizer */}
              <div className="space-y-3 rounded-xl border border-white/10 bg-black/30 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold tracking-wider text-amber-200/80 uppercase">
                    Color &amp; 3D Piece
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {PLAYER_COLORS.map((hex) => {
                      const owner = takenColors.get(hex);
                      const mine = owner === playerId;
                      const taken = Boolean(owner && !mine);
                      return (
                        <button
                          key={hex}
                          type="button"
                          disabled={taken}
                          onClick={() => void selectColor(hex)}
                          aria-label={`Select color ${hex}`}
                          className={`mt-micro flex h-8 w-8 items-center justify-center rounded-full border-2 transition sm:h-6 sm:w-6 ${
                            mine
                              ? 'scale-110 border-white ring-2 ring-amber-400/60'
                              : taken
                                ? 'cursor-not-allowed border-black/40 opacity-25'
                                : 'border-black/40 hover:scale-110'
                          }`}
                          style={{ backgroundColor: hex }}
                        >
                          {mine && <Check className="h-3.5 w-3.5 text-stone-950" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div>
                    <p className="mb-1.5 text-[10px] font-bold tracking-wider text-rose-300/90 uppercase">
                      🦸 Superheroes (All Unlocked)
                    </p>
                    <div className="grid grid-cols-4 gap-1.5">
                      {HERO_TOKENS.map((tok) => {
                        const owner = takenTokens.get(tok);
                        const isMine = owner === playerId;
                        const isTakenOther = Boolean(owner && !isMine);
                        const meta = TOKEN_META[tok];
                        return (
                          <button
                            key={tok}
                            type="button"
                            disabled={isTakenOther}
                            title={meta.finish}
                            onClick={() => void selectToken(tok)}
                            className={`flex flex-col items-center justify-center rounded-xl border px-1.5 py-2 text-center transition ${
                              isMine
                                ? 'border-amber-400 bg-amber-500/25 text-amber-100 ring-1 ring-amber-400/50'
                                : isTakenOther
                                  ? 'cursor-not-allowed border-white/5 bg-black/25 opacity-35'
                                  : 'border-rose-400/25 bg-rose-950/20 text-amber-50/90 hover:border-amber-400/60'
                            }`}
                          >
                            <span className="text-lg leading-none">{meta.glyph}</span>
                            <span className="mt-1 truncate text-[10px] font-semibold">
                              {meta.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <p className="mb-1.5 text-[10px] font-bold tracking-wider text-amber-200/70 uppercase">
                      🏛️ Classics &amp; Luxury
                    </p>
                    <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                      {[...BASE_TOKENS, ...PRESTIGE_TOKENS].map((tok) => {
                        const owner = takenTokens.get(tok);
                        const isMine = owner === playerId;
                        const isTakenOther = Boolean(owner && !isMine);
                        const meta = TOKEN_META[tok];
                        return (
                          <button
                            key={tok}
                            type="button"
                            disabled={isTakenOther}
                            title={meta.finish}
                            onClick={() => void selectToken(tok)}
                            className={`flex flex-col items-center justify-center rounded-xl border px-1.5 py-2 text-center transition ${
                              isMine
                                ? 'border-amber-400 bg-amber-500/22 text-amber-100'
                                : isTakenOther
                                  ? 'cursor-not-allowed border-white/5 bg-black/25 opacity-35'
                                  : meta.category === 'luxury'
                                    ? 'border-amber-400/30 bg-amber-500/10 text-amber-100 hover:border-amber-300'
                                    : 'border-white/10 bg-black/25 text-amber-100/80 hover:border-amber-400/50'
                            }`}
                          >
                            <span className="text-lg leading-none">{meta.glyph}</span>
                            <span className="mt-1 truncate text-[10px] font-semibold">
                              {meta.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Built-in Lobby Chat */}
              <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                <p className="mb-2 text-[11px] font-bold tracking-wider text-amber-300/75 uppercase">
                  Lobby Chat
                </p>
                <div className="h-24 space-y-1.5 overflow-y-auto pr-1 text-xs">
                  {lobbyMessages.map((msg) => (
                    <p key={msg.id} className="text-amber-50/85">
                      {msg.type === 'chat' && msg.playerName ? (
                        <>
                          <strong style={{ color: msg.playerColor ?? '#fcd34d' }}>
                            {msg.playerName}:
                          </strong>{' '}
                          {msg.message}
                        </>
                      ) : (
                        <span className="text-white/50">{msg.message}</span>
                      )}
                    </p>
                  ))}
                </div>
                <form
                  className="mt-2 flex gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!lobbyChatDraft.trim()) return;
                    void sendChat(lobbyChatDraft);
                    setLobbyChatDraft('');
                  }}
                >
                  <input
                    type="text"
                    maxLength={220}
                    value={lobbyChatDraft}
                    onChange={(e) => setLobbyChatDraft(e.target.value)}
                    placeholder="Say hi while friends join..."
                    className="flex-1 rounded-lg border border-white/15 bg-[#091210] px-3 py-2 text-base text-white placeholder-white/40 focus:border-amber-400 focus:outline-none sm:text-xs"
                  />
                  <button
                    type="submit"
                    aria-label="Send lobby message"
                    className="rounded-lg bg-amber-500 px-3.5 py-2 text-stone-950 hover:bg-amber-400"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                  </button>
                </form>
              </div>
            </div>

            {/* Right (5 cols): Richup.io Custom House Rules + Start */}
            <div className="flex flex-col justify-between rounded-xl border border-amber-400/25 bg-black/35 p-4 lg:col-span-5">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-amber-200">
                    <Sliders className="h-4 w-4 text-amber-400" aria-hidden="true" />
                    Game Settings &amp; Rules
                  </h2>
                  <button
                    type="button"
                    disabled={!isHost}
                    onClick={() => void updateSettings({ isPublic: !gameState.settings.isPublic })}
                    className={`mt-micro inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                      gameState.settings.isPublic
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-white/10 text-amber-200/80'
                    }`}
                  >
                    {gameState.settings.isPublic ? (
                      <>
                        <Globe className="h-3.5 w-3.5" aria-hidden="true" /> Public
                      </>
                    ) : (
                      <>
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" /> Private
                      </>
                    )}
                  </button>
                </div>

                {/* 3D World Map Theme Selector */}
                <div>
                  <p className="mb-1.5 text-[11px] font-bold tracking-wider text-amber-200/75 uppercase">
                    3D World Map
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {ALL_CLIENT_THEMES.map((t) => {
                      const active = (gameState.settings.mapThemeId ?? 'metropolis') === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          disabled={!isHost}
                          onClick={() => void updateSettings({ mapThemeId: t.id })}
                          className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition ${
                            active
                              ? 'border-amber-400 bg-amber-400/20 text-amber-100 shadow-inner'
                              : 'border-white/10 bg-black/30 text-white/75 hover:border-white/25'
                          } disabled:cursor-default`}
                        >
                          <span className="text-lg">{t.badgeEmoji}</span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold">{t.name}</p>
                            <p className="text-[10px] text-amber-300/80">
                              Currency: {t.currencySymbol}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 1-Click Mode Preset Bar */}
                {isHost && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-bold tracking-wider text-white/45 uppercase">
                      Presets:
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void updateSettings({
                          speedDieEnabled: false,
                          startingCash: 1500,
                          freeParkingJackpot: false,
                          evenBuild: true,
                          auctionsEnabled: true,
                        })
                      }
                      className="mt-micro rounded-lg border border-white/15 bg-white/5 px-2 py-1 text-[10px] font-bold text-amber-100 hover:bg-white/15"
                    >
                      Classic
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void updateSettings({
                          speedDieEnabled: true,
                          dynamicEconomy: false,
                          skyscrapersEnabled: false,
                          secretMissions: false,
                          startingCash: 2000,
                          freeParkingJackpot: true,
                          evenBuild: false,
                          auctionsEnabled: true,
                        })
                      }
                      className="mt-micro rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 py-1 text-[10px] font-bold text-amber-200 hover:bg-amber-500/25"
                    >
                      ⚡ Turbo Richup
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void updateSettings({
                          speedDieEnabled: true,
                          dynamicEconomy: true,
                          skyscrapersEnabled: true,
                          secretMissions: true,
                          unlockAllTokens: true,
                          startingCash: 2000,
                          freeParkingJackpot: true,
                          evenBuild: true,
                          auctionsEnabled: true,
                        })
                      }
                      className="mt-micro rounded-lg border border-rose-400/45 bg-rose-500/20 px-2 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/30"
                    >
                      🔥 Chaos Tycoon v2
                    </button>
                  </div>
                )}

                {/* Numeric Selectors (16px font on mobile avoids iOS auto-zoom) */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] text-amber-200/70">Max Players</label>
                    <select
                      disabled={!isHost}
                      value={gameState.settings.maxPlayers}
                      onChange={(e) => void updateSettings({ maxPlayers: Number(e.target.value) })}
                      className="w-full rounded-lg border border-white/15 bg-[#091210] px-2.5 py-2 font-mono text-base text-white disabled:opacity-65 sm:text-xs"
                    >
                      {[2, 3, 4, 5, 6].map((n) => (
                        <option key={n} value={n} disabled={n < gameState.players.length}>
                          {n} Players
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-amber-200/70">Starting Cash</label>
                    <select
                      disabled={!isHost}
                      value={gameState.settings.startingCash}
                      onChange={(e) => void updateSettings({ startingCash: Number(e.target.value) })}
                      className="w-full rounded-lg border border-white/15 bg-[#091210] px-2.5 py-2 font-mono text-base text-white disabled:opacity-65 sm:text-xs"
                    >
                      {[1000, 1500, 2000, 2500, 3000].map((c) => (
                        <option key={c} value={c}>
                          {getClientTheme(gameState.settings.mapThemeId).currencySymbol}
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-amber-200/70">Turn Timer</label>
                    <select
                      disabled={!isHost}
                      value={gameState.settings.turnTimerSeconds}
                      onChange={(e) =>
                        void updateSettings({ turnTimerSeconds: Number(e.target.value) })
                      }
                      className="w-full rounded-lg border border-white/15 bg-[#091210] px-2.5 py-2 font-mono text-base text-white disabled:opacity-65 sm:text-xs"
                    >
                      <option value={30}>30s</option>
                      <option value={45}>45s</option>
                      <option value={60}>60s</option>
                      <option value={90}>90s</option>
                      <option value={0}>Unlimited</option>
                    </select>
                  </div>
                </div>

                {/* Richup.io House Rule Toggles */}
                <div className="space-y-2 pt-1">
                  {RULE_TOGGLES.map((rule) => {
                    const enabled = gameState.settings[rule.key];
                    return (
                      <div
                        key={rule.key}
                        className="flex items-center justify-between gap-2 rounded-lg border border-white/8 bg-black/25 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-amber-100">{rule.label}</p>
                          <p className="text-[11px] leading-snug text-white/50">{rule.desc}</p>
                        </div>
                        <button
                          type="button"
                          disabled={!isHost}
                          aria-pressed={enabled}
                          onClick={() => void updateSettings({ [rule.key]: !enabled })}
                          className={`mt-micro shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold uppercase transition ${
                            enabled
                              ? 'bg-emerald-500/25 text-emerald-300 ring-1 ring-emerald-400/40'
                              : 'bg-white/8 text-white/45'
                          } disabled:cursor-default`}
                        >
                          {enabled ? 'ON' : 'OFF'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-5 border-t border-white/10 pt-3">
                {isHost ? (
                  <button
                    type="button"
                    disabled={gameState.players.length < 2}
                    onClick={() => void startGame()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 via-yellow-500 to-amber-600 px-5 py-3.5 text-sm font-extrabold text-stone-950 shadow-lg shadow-amber-500/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    {gameState.players.length < 2
                      ? 'Waiting for 1+ Friend to Join...'
                      : `Start Game (${gameState.players.length} Players)`}
                  </button>
                ) : (
                  <p className="text-center text-xs font-medium text-amber-200/80">
                    Waiting for host to start the game...
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // ENTRY SCREEN (MOBILE-FIRST SCROLLABLE, NON-ZOOMING INPUTS)
  // =========================================================================
  return (
    <div className="pointer-events-auto fixed inset-0 z-20 flex items-start justify-center overflow-y-auto overscroll-contain bg-[#060f0c]/74 safe-top safe-bottom safe-x sm:items-center sm:p-5 backdrop-blur-sm">
      <div className="my-2 w-full max-w-4xl rounded-2xl border border-amber-400/35 bg-gradient-to-b from-[#13211d]/96 to-[#0a1210]/96 p-4 text-amber-50 shadow-2xl sm:my-auto sm:p-8">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-400/20 pb-4">
          <div>
            <p className="text-[10px] font-bold tracking-[0.24em] text-amber-400 uppercase sm:text-[11px]">
              Play Online With Friends · 3D Tabletop
            </p>
            <h1 className="mt-1 font-serif text-2xl font-bold tracking-wide text-amber-100 sm:text-4xl">
              METROPOLIS TYCOON <span className="text-amber-400">3D</span>
            </h1>
          </div>

          <div
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${
              isServerReachable
                ? 'border-emerald-400/40 bg-emerald-950/60 text-emerald-300'
                : 'border-amber-400/40 bg-amber-950/60 text-amber-300'
            }`}
          >
            {isServerReachable ? (
              <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {connectionStatus === 'connected'
              ? 'Live Connected'
              : connectionStatus === 'ready'
                ? 'Multiplayer Ready'
                : 'Connecting...'}
          </div>
        </div>

        {/* Saved Session Banner */}
        {savedSession && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-amber-500/15 px-4 py-3">
            <div>
              <p className="text-xs font-semibold text-amber-200">
                Resume room{' '}
                <span className="font-mono font-bold text-amber-300">{savedSession.roomCode}</span>{' '}
                as {savedSession.playerName}
              </p>
              <p className="text-[11px] text-amber-100/70">
                Reclaim your exact seat, properties, and cash immediately.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void reconnectSavedSession()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Rejoin Seat
            </button>
          </div>
        )}

        {/* Direct Invite Link Preview Banner */}
        {roomPreview && (
          <div className="mt-4 rounded-xl border-2 border-emerald-400/45 bg-emerald-950/40 p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-bold tracking-[0.22em] text-emerald-300 uppercase">
                  You&apos;re Invited to Join
                </p>
                <h2 className="font-serif text-lg font-bold text-white sm:text-xl">
                  {roomPreview.roomName}{' '}
                  <span className="font-mono text-sm text-emerald-300">#{roomPreview.roomCode}</span>
                </h2>
              </div>
              <button
                type="button"
                onClick={clearRoomPreview}
                className="text-xs text-white/65 underline hover:text-white"
              >
                Create my own
              </button>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-emerald-100/75">
                Seated ({roomPreview.players.length}/{roomPreview.maxPlayers}):
              </span>
              {roomPreview.players.map((p, i) => (
                <span
                  key={i}
                  className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/40 px-2.5 py-0.5 text-xs font-semibold"
                  style={{ color: p.color }}
                >
                  {TOKEN_META[p.token].glyph} {p.name}
                </span>
              ))}
            </div>

            {(roomPreview.phase !== 'LOBBY' ||
              roomPreview.players.length >= roomPreview.maxPlayers) && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-emerald-400/20 pt-2.5">
                <span className="text-xs text-emerald-100/80">
                  {roomPreview.phase !== 'LOBBY'
                    ? 'Match already in progress — watch live in 3D and auto-join the rematch!'
                    : 'Table is full — watch live in 3D as a spectator!'}
                </span>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() =>
                    void joinSpectator(roomPreview.roomCode, playerName.trim() || 'Spectator')
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 px-3.5 py-2 text-xs font-extrabold text-stone-950 shadow transition hover:bg-emerald-300"
                >
                  👁️ Watch Live as Spectator
                </button>
              </div>
            )}
          </div>
        )}

        {roomPreviewError && initialRoomCode && !roomPreview && (
          <div className="mt-4 rounded-xl border border-rose-400/40 bg-rose-950/40 px-4 py-2.5 text-xs text-rose-200">
            {roomPreviewError} You can create a fresh private table below!
          </div>
        )}

        <div className="mt-5 grid gap-5 lg:grid-cols-12">
          {/* Left: Profile + Appearance + Primary Action */}
          <div className="space-y-4 lg:col-span-7">
            <div className="space-y-3.5 rounded-xl border border-white/10 bg-black/30 p-3.5 sm:p-4">
              <div>
                <label
                  htmlFor="tycoon-name"
                  className="mb-1.5 block text-xs font-semibold tracking-wider text-amber-200/85 uppercase"
                >
                  Enter Your Nickname
                </label>
                <input
                  id="tycoon-name"
                  type="text"
                  maxLength={20}
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="e.g. Alex"
                  className="w-full rounded-xl border border-amber-400/30 bg-[#091210] px-4 py-3 text-base font-medium text-white placeholder-white/35 focus:border-amber-400 focus:outline-none sm:text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold tracking-wider text-amber-200/80 uppercase">
                  Choose Color
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {PLAYER_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setSelectedColor(hex)}
                      aria-label={`Pick color ${hex}`}
                      className={`mt-micro flex h-8 w-8 items-center justify-center rounded-full border-2 transition sm:h-6 sm:w-6 ${
                        selectedColor === hex
                          ? 'scale-115 border-white ring-2 ring-amber-400/60'
                          : 'border-black/40 hover:scale-110'
                      }`}
                      style={{ backgroundColor: hex }}
                    >
                      {selectedColor === hex && (
                        <Check className="h-3.5 w-3.5 text-stone-950" aria-hidden="true" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <p className="text-xs font-semibold tracking-wider text-amber-200/80 uppercase">
                  Choose 3D Piece · All 18 Unlocked
                </p>

                <div>
                  <p className="mb-1.5 text-[10px] font-bold tracking-wider text-rose-300/90 uppercase">
                    🦸 Superheroes
                  </p>
                  <div className="grid grid-cols-4 gap-1.5">
                    {HERO_TOKENS.map((tok) => {
                      const meta = TOKEN_META[tok];
                      return (
                        <button
                          key={tok}
                          type="button"
                          title={meta.finish}
                          onClick={() => setSelectedToken(tok)}
                          className={`flex flex-col items-center justify-center rounded-xl border px-1.5 py-2 transition ${
                            selectedToken === tok
                              ? 'border-amber-400 bg-amber-500/25 text-amber-100 ring-1 ring-amber-400/50'
                              : 'border-rose-400/25 bg-rose-950/20 text-white/85 hover:border-amber-400/60'
                          }`}
                        >
                          <span className="text-lg leading-none">{meta.glyph}</span>
                          <span className="mt-1 truncate text-[10px] font-semibold">
                            {meta.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-[10px] font-bold tracking-wider text-amber-200/70 uppercase">
                    🏛️ Classics &amp; Luxury
                  </p>
                  <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                    {[...BASE_TOKENS, ...PRESTIGE_TOKENS].map((tok) => {
                      const meta = TOKEN_META[tok];
                      return (
                        <button
                          key={tok}
                          type="button"
                          title={meta.finish}
                          onClick={() => setSelectedToken(tok)}
                          className={`flex flex-col items-center justify-center rounded-xl border px-1.5 py-2 transition ${
                            selectedToken === tok
                              ? 'border-amber-400 bg-amber-500/22 text-amber-100'
                              : meta.category === 'luxury'
                                ? 'border-amber-400/30 bg-amber-500/10 text-amber-100/90 hover:border-amber-300'
                                : 'border-white/10 bg-black/25 text-white/75 hover:border-amber-400/40'
                          }`}
                        >
                          <span className="text-lg leading-none">{meta.glyph}</span>
                          <span className="mt-1 truncate text-[10px] font-semibold">
                            {meta.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-amber-400/25 bg-black/30 p-3.5 sm:p-4">
              <div className="mb-3.5 grid grid-cols-2 gap-1.5 rounded-lg bg-black/45 p-1">
                <button
                  type="button"
                  onClick={() => setTab('play')}
                  className={`rounded-md py-2 text-xs font-bold transition ${
                    tab === 'play'
                      ? 'bg-amber-500 text-stone-950'
                      : 'text-amber-100/75 hover:text-white'
                  }`}
                >
                  Create Private Game
                </button>
                <button
                  type="button"
                  onClick={() => setTab('join')}
                  className={`rounded-md py-2 text-xs font-bold transition ${
                    tab === 'join'
                      ? 'bg-amber-500 text-stone-950'
                      : 'text-amber-100/75 hover:text-white'
                  }`}
                >
                  Join With Code
                </button>
              </div>

              {tab === 'play' ? (
                <div className="space-y-3">
                  <p className="text-xs text-amber-100/75">
                    Start a private room instantly, tune house rules inside the lobby, and share the
                    link with up to 5 friends.
                  </p>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() =>
                      void createRoom(playerName || 'Host', selectedToken, selectedColor, {
                        roomName: `${playerName.trim() || 'Private'}'s Table`,
                        isPublic: false,
                        startingCash: 1500,
                        turnTimerSeconds: 60,
                        maxPlayers: 6,
                      })
                    }
                    className="w-full rounded-xl bg-gradient-to-r from-amber-400 via-yellow-500 to-amber-500 py-3.5 text-sm font-extrabold text-stone-950 shadow-lg shadow-amber-500/25 transition hover:brightness-110 disabled:opacity-50"
                  >
                    Create a Private Game
                  </button>
                </div>
              ) : (
                <form
                  className="space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void joinRoom(joinCode, playerName || 'Player', selectedToken, selectedColor);
                  }}
                >
                  <input
                    type="text"
                    maxLength={6}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="ENTER 6-CHAR CODE"
                    aria-label="Room code"
                    className="w-full rounded-xl border border-amber-400/35 bg-[#091210] px-4 py-3 text-center font-mono text-xl font-extrabold tracking-[0.3em] text-amber-300 uppercase placeholder-white/25 focus:border-amber-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busyAction || joinCode.trim().length < 4}
                    className="w-full rounded-xl bg-gradient-to-r from-emerald-400 to-teal-500 py-3.5 text-sm font-extrabold text-stone-950 shadow-lg transition hover:brightness-110 disabled:opacity-50"
                  >
                    {roomPreview ? `Join ${roomPreview.roomName}` : 'Join Game'}
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Right: Open Public Tables Browser */}
          <div className="flex flex-col rounded-xl border border-amber-400/20 bg-black/30 p-3.5 sm:p-4 lg:col-span-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-amber-200">
                <Globe className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                Open Public Tables
              </h2>
              <button
                type="button"
                onClick={refreshPublicRooms}
                className="mt-micro inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1.5 text-xs text-white/75 hover:bg-white/10"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Refresh
              </button>
            </div>

            <div className="max-h-[280px] flex-1 space-y-2.5 overflow-y-auto pr-1 sm:max-h-[340px]">
              {publicRooms.length === 0 ? (
                <div className="flex h-36 flex-col items-center justify-center rounded-xl border border-dashed border-white/10 p-4 text-center sm:h-48">
                  <Users className="mb-2 h-7 w-7 text-amber-400/45" aria-hidden="true" />
                  <p className="text-xs font-semibold text-amber-100/80">
                    No public rooms open yet
                  </p>
                  <p className="mt-1 text-[11px] text-white/45">
                    Create a private game and invite friends with one tap!
                  </p>
                </div>
              ) : (
                publicRooms.map((rm) => {
                  const joinable = rm.phase === 'LOBBY' && rm.playerCount < rm.maxPlayers;
                  return (
                    <div
                      key={rm.roomCode}
                      className="rounded-xl border border-white/10 bg-[#0d1714]/90 p-3 transition hover:border-amber-400/35"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-amber-100">
                            {rm.roomName}
                          </p>
                          <p className="text-[11px] text-white/55">
                            Host: {rm.hostName} ·{' '}
                            <span className="font-mono text-amber-300/90">{rm.roomCode}</span>
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            rm.phase === 'LOBBY'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {rm.phase === 'LOBBY' ? 'OPEN' : 'LIVE'}
                        </span>
                      </div>
                      <div className="mt-2.5 flex items-center justify-between text-[11px] text-white/65">
                        <span className="font-mono">
                          {rm.playerCount}/{rm.maxPlayers} · ${rm.startingCash} ·{' '}
                          {rm.turnTimerSeconds === 0 ? '∞' : `${rm.turnTimerSeconds}s`}
                        </span>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() =>
                            joinable
                              ? void joinRoom(
                                  rm.roomCode,
                                  playerName || 'Player',
                                  selectedToken,
                                  selectedColor
                                )
                              : void joinSpectator(rm.roomCode, playerName || 'Spectator')
                          }
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                            joinable
                              ? 'bg-amber-500/20 text-amber-200 hover:bg-amber-500/35'
                              : 'bg-sky-500/20 text-sky-200 hover:bg-sky-500/35'
                          }`}
                        >
                          {joinable ? 'Join' : '👁️ Watch'}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Career Stats & Hall of Tycoons Leaderboard */}
            <div className="mt-3 border-t border-amber-400/15 pt-3">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-amber-300 uppercase">
                  <Crown className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  Hall of Tycoons
                </h3>
                {myProfile && myProfile.gamesPlayed > 0 && (
                  <span className="font-mono text-[10px] text-emerald-300">
                    You: {myProfile.wins}W / {myProfile.gamesPlayed}G
                  </span>
                )}
              </div>
              {leaderboard.length === 0 ? (
                <p className="text-[11px] text-white/45">
                  Finish a match to claim #1 on the Hall of Tycoons leaderboard!
                </p>
              ) : (
                <div className="max-h-32 space-y-1 overflow-y-auto pr-1 text-[11px]">
                  {leaderboard.slice(0, 6).map((prof, idx) => (
                    <div
                      key={prof.profileId}
                      className="flex items-center justify-between rounded-lg bg-black/30 px-2.5 py-1.5"
                    >
                      <span className="truncate font-semibold text-amber-100">
                        <span className="mr-1.5 font-mono text-amber-400">#{idx + 1}</span>
                        {prof.displayName}
                      </span>
                      <span className="shrink-0 font-mono text-emerald-300">
                        {prof.wins}W · {prof.gamesPlayed}G
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
