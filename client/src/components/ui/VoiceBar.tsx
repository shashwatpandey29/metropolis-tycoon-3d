'use client';

import { Headphones, Mic, MicOff, PhoneOff, Radio, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useGameStore } from '../../network/useGameStore';
import { voiceClient, type VoiceClientSnapshot } from '../../network/voiceClient';

export function VoiceBar() {
  const voicePeers = useGameStore((s) => s.voicePeers);
  const [snap, setSnap] = useState<VoiceClientSnapshot>(() => voiceClient.getSnapshot());
  const [popoverOpen, setPopoverOpen] = useState(false);

  useEffect(() => {
    return voiceClient.subscribe(setSnap);
  }, []);

  // Desktop Spacebar Push-to-Talk shortcut when PTT mode is active
  useEffect(() => {
    if (!snap.joined || !snap.pushToTalk) return;
    const onDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        voiceClient.setPttActive(true);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        voiceClient.setPttActive(false);
      }
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, [snap.joined, snap.pushToTalk]);

  if (!snap.joined) {
    return (
      <div className="relative">
        <button
          type="button"
          onClick={() => void voiceClient.join()}
          title={snap.error ?? 'Join peer-to-peer table voice chat'}
          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-950/75 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 shadow-lg backdrop-blur-md transition hover:bg-emerald-900/80"
        >
          <Headphones className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          <span className="hidden sm:inline">Voice</span>
          {voicePeers.length > 0 && (
            <span className="rounded-full bg-emerald-400/25 px-1.5 font-mono text-[10px] font-bold text-emerald-200">
              {voicePeers.length}
            </span>
          )}
        </button>
        {snap.error && (
          <div className="absolute top-11 right-0 z-40 w-56 rounded-lg border border-rose-400/40 bg-rose-950/95 p-2 text-[11px] text-rose-100 shadow-xl">
            {snap.error}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="relative flex items-center gap-1">
      {snap.pushToTalk ? (
        <button
          type="button"
          onPointerDown={() => voiceClient.setPttActive(true)}
          onPointerUp={() => voiceClient.setPttActive(false)}
          onPointerLeave={() => voiceClient.setPttActive(false)}
          className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-bold shadow-lg backdrop-blur-md transition ${
            snap.pttActive
              ? 'border-emerald-300 bg-emerald-400 text-stone-950'
              : 'border-amber-400/40 bg-[#0d1915]/90 text-amber-200'
          }`}
        >
          <Radio className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{snap.pttActive ? 'Talking' : 'Hold PTT'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => voiceClient.toggleMute()}
          aria-label={snap.muted ? 'Unmute microphone' : 'Mute microphone'}
          className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-bold shadow-lg backdrop-blur-md transition ${
            snap.muted
              ? 'border-rose-400/45 bg-rose-950/85 text-rose-200'
              : snap.localSpeaking
                ? 'border-emerald-300 bg-emerald-500/30 text-emerald-100 ring-2 ring-emerald-400/60'
                : 'border-emerald-400/40 bg-[#0d1915]/90 text-emerald-200'
          }`}
        >
          {snap.muted ? (
            <MicOff className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
          ) : (
            <Mic className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">{snap.muted ? 'Muted' : 'Live'}</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => setPopoverOpen((v) => !v)}
        aria-label="Voice chat settings"
        className="inline-flex items-center gap-1 rounded-xl border border-amber-400/30 bg-[#0d1915]/90 px-2 py-1.5 font-mono text-[11px] font-bold text-amber-200 backdrop-blur-md hover:bg-[#142520]"
      >
        <Headphones className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
        {voicePeers.length}
      </button>

      {popoverOpen && (
        <div className="absolute top-11 right-0 z-40 w-60 rounded-xl border border-amber-400/35 bg-[#0d1815]/98 p-3 text-amber-50 shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <span className="text-[11px] font-bold tracking-wider text-emerald-300 uppercase">
              Table Voice ({voicePeers.length})
            </span>
            <button
              type="button"
              onClick={() => {
                voiceClient.leave();
                setPopoverOpen(false);
              }}
              className="mt-micro inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/35"
            >
              <PhoneOff className="h-3 w-3" aria-hidden="true" /> Leave
            </button>
          </div>

          <div className="mt-2 flex items-center justify-between rounded-lg bg-black/35 px-2.5 py-1.5 text-[11px]">
            <span className="text-amber-100/80">Push-to-Talk (Space)</span>
            <button
              type="button"
              onClick={() => voiceClient.togglePushToTalk()}
              className={`mt-micro rounded-full px-2 py-0.5 text-[10px] font-bold ${
                snap.pushToTalk ? 'bg-amber-400 text-stone-950' : 'bg-white/10 text-white/60'
              }`}
            >
              {snap.pushToTalk ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="mt-2 max-h-40 space-y-1 overflow-y-auto">
            {voicePeers.map((peer) => {
              const peerMutedLocally = snap.mutedPeerSockets.includes(peer.socketId);
              return (
                <div
                  key={peer.socketId}
                  className="flex items-center justify-between rounded-lg bg-black/25 px-2 py-1.5 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        peer.speaking
                          ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                          : peer.muted
                            ? 'bg-rose-400/70'
                            : 'bg-white/30'
                      }`}
                    />
                    <span className="truncate font-medium" style={{ color: peer.color }}>
                      {peer.name}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => voiceClient.toggleMutePeer(peer.socketId)}
                    aria-label={peerMutedLocally ? `Unmute ${peer.name}` : `Mute ${peer.name}`}
                    className="mt-micro rounded p-1 text-white/65 hover:bg-white/10 hover:text-white"
                  >
                    {peerMutedLocally ? (
                      <VolumeX className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
