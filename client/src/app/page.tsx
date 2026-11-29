'use client';

import dynamic from 'next/dynamic';
import { Suspense, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { AuctionOverlay } from '../components/ui/AuctionOverlay';
import { ChatLog } from '../components/ui/ChatLog';
import { LobbyScreen } from '../components/ui/LobbyScreen';
import { PlayerHUD } from '../components/ui/PlayerHUD';
import { TitleDeedModal } from '../components/ui/TitleDeedModal';
import { TradeModal } from '../components/ui/TradeModal';
import { VictoryAnalyticsModal } from '../components/ui/VictoryAnalyticsModal';
import { useGameStore } from '../network/useGameStore';

const TabletopCanvas = dynamic(
  () => import('../components/canvas/TabletopCanvas'),
  {
    ssr: false,
    loading: () => (
      <div className="fixed inset-0 z-0 flex items-center justify-center bg-[#091210] px-6 text-amber-200/80">
        <div className="text-center">
          <p className="font-serif text-xl font-bold tracking-widest text-amber-400">
            METROPOLIS TYCOON 3D
          </p>
          <p className="mt-2 text-xs text-amber-100/60">
            Preparing mahogany, linen &amp; brass tabletop...
          </p>
        </div>
      </div>
    ),
  }
);

function MetropolisViewport() {
  const searchParams = useSearchParams();
  const initialRoomCode = searchParams.get('room') ?? '';

  const initSocket = useGameStore((s) => s.initSocket);
  const gameState = useGameStore((s) => s.gameState);

  useEffect(() => {
    initSocket();
  }, [initSocket]);

  const inActiveMatch = Boolean(gameState && gameState.phase !== 'LOBBY');

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-[#091210]">
      <TabletopCanvas />

      {!inActiveMatch ? (
        <LobbyScreen initialRoomCode={initialRoomCode} />
      ) : (
        <>
          <PlayerHUD />
          <ChatLog />
          <TitleDeedModal />
          <AuctionOverlay />
          <TradeModal />
          <VictoryAnalyticsModal />
        </>
      )}
    </main>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-[100dvh] w-full items-center justify-center bg-[#091210] text-amber-300">
          Loading Metropolis Tycoon 3D...
        </div>
      }
    >
      <MetropolisViewport />
    </Suspense>
  );
}
