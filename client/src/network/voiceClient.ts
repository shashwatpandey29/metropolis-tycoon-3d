'use client';

import { getSocket } from './socketClient';
import type { VoicePeer } from './types';

const STUN_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

type VoiceListener = (state: VoiceClientSnapshot) => void;

export interface VoiceClientSnapshot {
  joined: boolean;
  muted: boolean;
  pushToTalk: boolean;
  pttActive: boolean;
  localSpeaking: boolean;
  mutedPeerSockets: string[];
  error: string | null;
}

class PeerVoiceManager {
  private joined = false;
  private muted = false;
  private pushToTalk = false;
  private pttActive = false;
  private localSpeaking = false;
  private error: string | null = null;

  private localStream: MediaStream | null = null;
  private pcs = new Map<string, RTCPeerConnection>();
  private audioEls = new Map<string, HTMLAudioElement>();
  private mutedPeers = new Set<string>();
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private vadTimer: number | null = null;
  private listeners = new Set<VoiceListener>();
  private socketBound = false;

  public subscribe(listener: VoiceListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getSnapshot(): VoiceClientSnapshot {
    return {
      joined: this.joined,
      muted: this.muted,
      pushToTalk: this.pushToTalk,
      pttActive: this.pttActive,
      localSpeaking: this.localSpeaking,
      mutedPeerSockets: Array.from(this.mutedPeers),
      error: this.error,
    };
  }

  private notify() {
    const snap = this.getSnapshot();
    for (const l of this.listeners) l(snap);
  }

  private bindSocketHandlers() {
    if (this.socketBound) return;
    this.socketBound = true;
    const socket = getSocket();

    socket.on('VOICE_PEER_JOINED', (peer: VoicePeer) => {
      if (!this.joined || peer.socketId === socket.id) return;
      // Newly joined peer will initiate offers to existing peers; nothing needed here
    });

    socket.on(
      'VOICE_PEER_LEFT',
      ({ socketId, participantId }: { socketId: string; participantId?: string }) => {
        if (socketId) this.closePeer(socketId);
        if (participantId) this.closePeer(participantId);
      }
    );

    socket.on(
      'VOICE_SIGNAL',
      async ({
        fromSocketId,
        signal,
      }: {
        fromSocketId: string;
        signal: { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
      }) => {
        if (!this.joined || !fromSocketId || !signal) return;
        let pc = this.pcs.get(fromSocketId);
        if (!pc) {
          pc = this.createPeerConnection(fromSocketId);
        }
        try {
          if (signal.sdp) {
            await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
            if (signal.sdp.type === 'offer') {
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              socket.emit('VOICE_SIGNAL', {
                targetSocketId: fromSocketId,
                signal: { sdp: pc.localDescription },
              });
            }
          } else if (signal.candidate) {
            await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
          }
        } catch (err) {
          console.warn('[Voice] WebRTC signal warning:', err);
        }
      }
    );
  }

  private createPeerConnection(remoteSocketId: string): RTCPeerConnection {
    const socket = getSocket();
    const pc = new RTCPeerConnection({ iceServers: STUN_SERVERS });
    this.pcs.set(remoteSocketId, pc);

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        socket.emit('VOICE_SIGNAL', {
          targetSocketId: remoteSocketId,
          signal: { candidate: e.candidate.toJSON() },
        });
      }
    };

    pc.ontrack = (e) => {
      const [stream] = e.streams;
      if (!stream) return;
      let audio = this.audioEls.get(remoteSocketId);
      if (!audio) {
        audio = document.createElement('audio');
        audio.autoplay = true;
        audio.setAttribute('playsinline', 'true');
        this.audioEls.set(remoteSocketId, audio);
      }
      audio.srcObject = stream;
      audio.muted = this.mutedPeers.has(remoteSocketId);
      void audio.play().catch(() => {});
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.closePeer(remoteSocketId);
      }
    };

    return pc;
  }

  private closePeer(remoteSocketId: string) {
    const pc = this.pcs.get(remoteSocketId);
    if (pc) {
      pc.close();
      this.pcs.delete(remoteSocketId);
    }
    const audio = this.audioEls.get(remoteSocketId);
    if (audio) {
      audio.srcObject = null;
      this.audioEls.delete(remoteSocketId);
    }
  }

  private syncTrackEnabled() {
    const active = this.joined && !this.muted && (!this.pushToTalk || this.pttActive);
    if (this.localStream) {
      for (const t of this.localStream.getAudioTracks()) {
        t.enabled = active;
      }
    }
    getSocket().emit('VOICE_STATE', {
      muted: !active,
      speaking: active && this.localSpeaking,
    });
    this.notify();
  }

  public async join(): Promise<boolean> {
    if (this.joined) return true;
    this.error = null;
    this.bindSocketHandlers();

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.error = 'Microphone API unavailable in this browser.';
      this.notify();
      return false;
    }

    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
    } catch {
      this.error = 'Mic permission denied. Allow microphone access to talk.';
      this.notify();
      return false;
    }

    this.joined = true;
    this.muted = false;
    this.startVadMonitor();
    this.syncTrackEnabled();

    const socket = getSocket();
    socket.emit('VOICE_JOIN', async (res?: { ok: boolean; peers?: VoicePeer[] }) => {
      if (!res?.ok) {
        this.leave();
        return;
      }
      for (const peer of res.peers ?? []) {
        if (peer.socketId === socket.id) continue;
        const pc = this.createPeerConnection(peer.socketId);
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          socket.emit('VOICE_SIGNAL', {
            targetSocketId: peer.socketId,
            signal: { sdp: pc.localDescription },
          });
        } catch (err) {
          console.warn('[Voice] Offer creation error:', err);
        }
      }
    });

    this.notify();
    return true;
  }

  /**
   * Silently re-registers our new socketId in the room's voice roster after a
   * Vercel Hobby 300s WebSocket reconnect — existing P2P audio tracks stay live!
   */
  public handleSocketReconnect() {
    if (!this.joined) return;
    const socket = getSocket();
    if (!socket.connected) return;
    socket.emit(
      'VOICE_JOIN',
      { silentRefresh: true },
      async (res?: { ok: boolean; peers?: VoicePeer[] }) => {
        if (!res?.ok) return;
        this.syncTrackEnabled();
        for (const peer of res.peers ?? []) {
          if (peer.socketId === socket.id) continue;
          const existing = this.pcs.get(peer.socketId);
          if (existing && existing.connectionState !== 'failed' && existing.connectionState !== 'closed') {
            continue;
          }
          const pc = this.createPeerConnection(peer.socketId);
          try {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            socket.emit('VOICE_SIGNAL', {
              targetSocketId: peer.socketId,
              signal: { sdp: pc.localDescription },
            });
          } catch (err) {
            console.warn('[Voice] Reconnect offer warning:', err);
          }
        }
      }
    );
  }

  public leave() {
    if (!this.joined && !this.localStream) return;
    getSocket().emit('VOICE_LEAVE');
    this.joined = false;
    this.localSpeaking = false;
    this.pttActive = false;

    if (this.vadTimer !== null) {
      window.clearInterval(this.vadTimer);
      this.vadTimer = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
      this.analyser = null;
    }
    if (this.localStream) {
      for (const t of this.localStream.getTracks()) t.stop();
      this.localStream = null;
    }
    for (const sockId of Array.from(this.pcs.keys())) {
      this.closePeer(sockId);
    }
    this.notify();
  }

  public toggleMute() {
    this.muted = !this.muted;
    this.syncTrackEnabled();
  }

  public togglePushToTalk() {
    this.pushToTalk = !this.pushToTalk;
    this.pttActive = false;
    this.syncTrackEnabled();
  }

  public setPttActive(active: boolean) {
    if (!this.pushToTalk || !this.joined) return;
    if (this.pttActive === active) return;
    this.pttActive = active;
    this.syncTrackEnabled();
  }

  public toggleMutePeer(remoteSocketId: string) {
    if (this.mutedPeers.has(remoteSocketId)) {
      this.mutedPeers.delete(remoteSocketId);
    } else {
      this.mutedPeers.add(remoteSocketId);
    }
    const audio = this.audioEls.get(remoteSocketId);
    if (audio) audio.muted = this.mutedPeers.has(remoteSocketId);
    this.notify();
  }

  private startVadMonitor() {
    if (!this.localStream || typeof window === 'undefined') return;
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.audioCtx = new Ctx();
      const src = this.audioCtx.createMediaStreamSource(this.localStream);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 256;
      src.connect(this.analyser);

      const bins = new Uint8Array(this.analyser.frequencyBinCount);
      this.vadTimer = window.setInterval(() => {
        if (!this.analyser || !this.joined) return;
        const canTransmit = !this.muted && (!this.pushToTalk || this.pttActive);
        if (!canTransmit) {
          if (this.localSpeaking) {
            this.localSpeaking = false;
            getSocket().emit('VOICE_STATE', { muted: true, speaking: false });
            this.notify();
          }
          return;
        }
        this.analyser.getByteFrequencyData(bins);
        let sum = 0;
        for (let i = 0; i < bins.length; i++) sum += bins[i];
        const avg = sum / bins.length;
        const speakingNow = avg > 18;
        if (speakingNow !== this.localSpeaking) {
          this.localSpeaking = speakingNow;
          getSocket().emit('VOICE_STATE', { muted: false, speaking: speakingNow });
          this.notify();
        }
      }, 140);
    } catch {
      // VAD is optional; audio call still works
    }
  }
}

export const voiceClient = new PeerVoiceManager();
