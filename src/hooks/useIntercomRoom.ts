import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {
  ChatMessage,
  RiderProfile,
  RoomMember,
  SharedMusicPayload,
  SharedRoutePayload,
} from '../types';
import {playHeadsetChime, playPttBeep, speakIndonesian} from '../utils/audio';
import {getSessionMemberId} from '../utils/storage';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    {urls: 'stun:stun.l.google.com:19302'},
    {urls: 'stun:stun1.l.google.com:19302'},
    {urls: 'stun:stun2.l.google.com:19302'},
  ],
  iceCandidatePoolSize: 4,
};

const TARGET_RELAY_SAMPLE_RATE = 16000;
const WEBRTC_GRACE_MS = 800;
const RELAY_ACTIVE_TTL_MS = 3200;
const SPEAKER_BOOST_GAIN = 1.85;
const SILENT_WAV_DATA_URL =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

export type VoiceAudioMode = 'idle' | 'connecting' | 'p2p' | 'relay';

type AudioElWithSink = HTMLAudioElement & {
  playsInline?: boolean;
};

interface AudioCtxWithSink extends AudioContext {
  setSinkId?: (sinkId: string) => Promise<void>;
}

function downsampleToInt16Base64(input: Float32Array, inputSampleRate: number): string {
  const ratio = inputSampleRate / TARGET_RELAY_SAMPLE_RATE;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const buffer = new ArrayBuffer(outLength * 2);
  const view = new DataView(buffer);

  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      count++;
    }
    const sample = count > 0 ? sum / count : input[start] ?? 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function decodeInt16Base64ToFloat32(base64: string): Float32Array | null {
  try {
    const binary = atob(base64);
    const len = binary.length;
    if (len < 2 || len % 2 !== 0) return null;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const view = new DataView(bytes.buffer);
    const out = new Float32Array(len / 2);
    for (let i = 0; i < out.length; i++) {
      out[i] = view.getInt16(i * 2, true) / 0x8000;
    }
    return out;
  } catch {
    return null;
  }
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext ||
    null
  );
}

interface UseIntercomRoomOptions {
  profile: RiderProfile;
  roomCode: string;
  autoReadText: boolean;
  autoPlayVoice: boolean;
  inVoiceCall: boolean;
  powerOn?: boolean;
  audioOutputId?: string | null;
  musicActive?: boolean;
  onVoiceCallActiveChange?: (active: boolean) => void;
  onUnreadMessage?: () => void;
}

export function useIntercomRoom({
  profile,
  roomCode,
  autoReadText,
  autoPlayVoice,
  inVoiceCall,
  powerOn = true,
  audioOutputId = null,
  musicActive = false,
  onVoiceCallActiveChange,
  onUnreadMessage,
}: UseIntercomRoomOptions) {
  // Unique per-tab ID so opening two tabs on the same browser never collides
  const memberId = useMemo(() => getSessionMemberId(profile.id), [profile.id]);

  const [status, setStatus] = useState<'connecting' | 'connected' | 'offline'>('connecting');
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [micError, setMicError] = useState<string | null>(null);

  // Full-duplex live call state (WhatsApp / Discord style)
  const [micMuted, setMicMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [selfSpeaking, setSelfSpeaking] = useState(false);
  const [voiceConnectedPeers, setVoiceConnectedPeers] = useState<string[]>([]);
  const [callDurationSec, setCallDurationSec] = useState(0);
  const [voiceStreamReady, setVoiceStreamReady] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [audioMode, setAudioMode] = useState<VoiceAudioMode>('idle');
  const [micLevel, setMicLevel] = useState(0);
  const [remoteAudioActive, setRemoteAudioActive] = useState(false);
  const [txPackets, setTxPackets] = useState(0);
  const [rxPackets, setRxPackets] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const remoteAudiosRef = useRef<Map<string, AudioElWithSink>>(new Map());
  const peerJoinedVoiceAtRef = useRef<Map<string, number>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const relayHeardAtRef = useRef<Map<string, number>>(new Map());
  const nextPlayTimeRef = useRef<Map<string, number>>(new Map());
  const iceRestartedRef = useRef<Set<string>>(new Set());
  const lastRtcBytesRef = useRef<Map<string, number>>(new Map());
  const webrtcAudioFlowingRef = useRef<Set<string>>(new Set());
  const keepAliveAudioRef = useRef<HTMLAudioElement | null>(null);
  const txCountRef = useRef(0);
  const rxCountRef = useRef(0);
  const lastPacketUiUpdateRef = useRef(0);

  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const captureSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const zeroGainRef = useRef<GainNode | null>(null);
  const playbackGainRef = useRef<GainNode | null>(null);
  const playbackCompressorRef = useRef<DynamicsCompressorNode | null>(null);
  const playbackCtxRef = useRef<AudioCtxWithSink | null>(null);

  const selfSpeakingRef = useRef(false);
  const lastMicMeterUpdateRef = useRef(0);
  const membersRef = useRef<RoomMember[]>([]);
  const micMutedRef = useRef(micMuted);
  const deafenedRef = useRef(deafened);
  const inVoiceCallRef = useRef(inVoiceCall);
  const powerOnRef = useRef(powerOn);
  const memberIdRef = useRef(memberId);
  const audioOutputIdRef = useRef<string | null>(audioOutputId);
  const relaySendActiveRef = useRef(false);
  const relaySentAtRef = useRef(0);

  useEffect(() => {
    powerOnRef.current = powerOn;
  }, [powerOn]);

  useEffect(() => {
    membersRef.current = members;
  }, [members]);

  useEffect(() => {
    micMutedRef.current = micMuted;
  }, [micMuted]);

  useEffect(() => {
    deafenedRef.current = deafened;
    remoteAudiosRef.current.forEach((audioEl) => {
      audioEl.muted = deafened;
    });
    if (playbackGainRef.current && playbackCtxRef.current) {
      playbackGainRef.current.gain.setTargetAtTime(
        deafened ? 0 : SPEAKER_BOOST_GAIN,
        playbackCtxRef.current.currentTime,
        0.02
      );
    }
  }, [deafened]);

  useEffect(() => {
    inVoiceCallRef.current = inVoiceCall;
  }, [inVoiceCall]);

  useEffect(() => {
    memberIdRef.current = memberId;
  }, [memberId]);

  useEffect(() => {
    audioOutputIdRef.current = audioOutputId;
    if (!audioOutputId) return;
    remoteAudiosRef.current.forEach((el) => {
      if (typeof el.setSinkId === 'function') {
        void el.setSinkId(audioOutputId).catch(() => {});
      }
    });
    if (playbackCtxRef.current && typeof playbackCtxRef.current.setSinkId === 'function') {
      void playbackCtxRef.current.setSinkId(audioOutputId).catch(() => {});
    }
  }, [audioOutputId]);

  const prefsRef = useRef({
    autoReadText,
    autoPlayVoice,
    onUnreadMessage,
    onVoiceCallActiveChange,
  });
  useEffect(() => {
    prefsRef.current = {
      autoReadText,
      autoPlayVoice,
      onUnreadMessage,
      onVoiceCallActiveChange,
    };
  });

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const ensurePlaybackCtx = useCallback((): AudioCtxWithSink | null => {
    if (playbackCtxRef.current && playbackCtxRef.current.state !== 'closed') {
      return playbackCtxRef.current;
    }
    const Ctx = getAudioContextCtor();
    if (!Ctx) return null;
    const ctx = new Ctx() as AudioCtxWithSink;
    const gain = ctx.createGain();
    gain.gain.value = deafenedRef.current ? 0 : SPEAKER_BOOST_GAIN;

    // Dynamics compressor keeps boosted loudspeaker voice loud without clipping distortion
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-16, ctx.currentTime);
    compressor.knee.setValueAtTime(18, ctx.currentTime);
    compressor.ratio.setValueAtTime(6, ctx.currentTime);
    compressor.attack.setValueAtTime(0.005, ctx.currentTime);
    compressor.release.setValueAtTime(0.12, ctx.currentTime);

    gain.connect(compressor);
    compressor.connect(ctx.destination);
    playbackCtxRef.current = ctx;
    playbackGainRef.current = gain;
    playbackCompressorRef.current = compressor;
    if (audioOutputIdRef.current && typeof ctx.setSinkId === 'function') {
      void ctx.setSinkId(audioOutputIdRef.current).catch(() => {});
    }
    return ctx;
  }, []);

  const isWebRtcConnected = useCallback((peerId: string): boolean => {
    const pc = peersRef.current.get(peerId);
    if (!pc) return false;
    return (
      pc.connectionState === 'connected' ||
      pc.iceConnectionState === 'connected' ||
      pc.iceConnectionState === 'completed'
    );
  }, []);

  const isWebRtcAudioFlowing = useCallback(
    (peerId: string): boolean => {
      if (!isWebRtcConnected(peerId)) return false;
      const existingAudio = remoteAudiosRef.current.get(peerId);
      if (!existingAudio || existingAudio.paused) return false;
      return webrtcAudioFlowingRef.current.has(peerId);
    },
    [isWebRtcConnected]
  );

  const updateConnectionSummary = useCallback(() => {
    const now = Date.now();
    const p2pPeers: string[] = [];
    peersRef.current.forEach((_, peerId) => {
      if (isWebRtcAudioFlowing(peerId)) {
        p2pPeers.push(peerId);
      }
    });

    const relayPeers: string[] = [];
    relayHeardAtRef.current.forEach((ts, peerId) => {
      if (now - ts < RELAY_ACTIVE_TTL_MS && !p2pPeers.includes(peerId)) {
        relayPeers.push(peerId);
      }
    });

    const combined = Array.from(new Set([...p2pPeers, ...relayPeers]));
    setVoiceConnectedPeers(combined);
    setRemoteAudioActive(relayPeers.length > 0 || p2pPeers.length > 0);

    if (!inVoiceCallRef.current) {
      setAudioMode('idle');
      return;
    }

    const remoteInVoiceCount = membersRef.current.filter(
      (m) => m.id !== memberIdRef.current && Boolean(m.inVoiceCall)
    ).length;

    if (p2pPeers.length > 0) {
      setAudioMode('p2p');
    } else if (relayPeers.length > 0 || (relaySendActiveRef.current && now - relaySentAtRef.current < RELAY_ACTIVE_TTL_MS)) {
      setAudioMode('relay');
    } else if (remoteInVoiceCount > 0) {
      setAudioMode('connecting');
    } else {
      setAudioMode('idle');
    }
  }, [isWebRtcAudioFlowing]);

  const unlockAudio = useCallback(async () => {
    let stillBlocked = false;

    const ctx = ensurePlaybackCtx();
    if (ctx && ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        stillBlocked = true;
      }
    }
    if (ctx && ctx.state !== 'running') {
      stillBlocked = true;
    }

    const entries = Array.from(remoteAudiosRef.current.values());
    for (const audioEl of entries) {
      audioEl.muted = deafenedRef.current;
      audioEl.volume = 1;
      if (audioEl.paused && audioEl.srcObject) {
        try {
          await audioEl.play();
        } catch {
          stillBlocked = true;
        }
      }
    }

    setAudioBlocked(stillBlocked);
    return !stillBlocked;
  }, [ensurePlaybackCtx]);

  // Automatically unlock audio output on the very first user tap/click/key anywhere
  useEffect(() => {
    if (!inVoiceCall) {
      setAudioBlocked(false);
      return;
    }
    const handleGesture = () => {
      void unlockAudio();
    };
    window.addEventListener('pointerdown', handleGesture, {passive: true});
    window.addEventListener('touchstart', handleGesture, {passive: true});
    window.addEventListener('keydown', handleGesture, {passive: true});
    return () => {
      window.removeEventListener('pointerdown', handleGesture);
      window.removeEventListener('touchstart', handleGesture);
      window.removeEventListener('keydown', handleGesture);
    };
  }, [inVoiceCall, unlockAudio]);

  // Verify real WebRTC inbound audio bytes every 1.2s so dead NAT pairs over 500+ km never mute relay fallback
  useEffect(() => {
    if (!inVoiceCall || !powerOn) {
      webrtcAudioFlowingRef.current.clear();
      lastRtcBytesRef.current.clear();
      return;
    }
    const id = window.setInterval(() => {
      peersRef.current.forEach((pc, peerId) => {
        if (!isWebRtcConnected(peerId)) {
          webrtcAudioFlowingRef.current.delete(peerId);
          return;
        }
        void pc
          .getStats()
          .then((report) => {
            let totalBytes = 0;
            report.forEach((stat) => {
              if (stat.type === 'inbound-rtp' && stat.kind === 'audio') {
                totalBytes += Number((stat as {bytesReceived?: number}).bytesReceived ?? 0);
              }
            });
            const prev = lastRtcBytesRef.current.get(peerId) ?? 0;
            lastRtcBytesRef.current.set(peerId, totalBytes);
            if (totalBytes > prev) {
              webrtcAudioFlowingRef.current.add(peerId);
            } else {
              webrtcAudioFlowingRef.current.delete(peerId);
            }
          })
          .catch(() => {
            webrtcAudioFlowingRef.current.delete(peerId);
          });
      });
      updateConnectionSummary();
    }, 1200);
    return () => window.clearInterval(id);
  }, [inVoiceCall, powerOn, isWebRtcConnected, updateConnectionSummary]);

  // Silent background audio loop keeps Android/iOS audio session alive while Power ON & in voice call
  useEffect(() => {
    if (!inVoiceCall || !powerOn) {
      if (keepAliveAudioRef.current) {
        keepAliveAudioRef.current.pause();
        keepAliveAudioRef.current.src = '';
        keepAliveAudioRef.current.remove();
        keepAliveAudioRef.current = null;
      }
      return;
    }
    if (!keepAliveAudioRef.current) {
      const el = document.createElement('audio');
      el.src = SILENT_WAV_DATA_URL;
      el.loop = true;
      el.volume = 0.01;
      el.setAttribute('playsinline', 'true');
      el.style.position = 'fixed';
      el.style.width = '1px';
      el.style.height = '1px';
      el.style.opacity = '0';
      el.style.pointerEvents = 'none';
      el.style.left = '-9999px';
      document.body.appendChild(el);
      keepAliveAudioRef.current = el;
    }
    void keepAliveAudioRef.current.play().catch(() => {});
    return () => {
      if (keepAliveAudioRef.current) {
        keepAliveAudioRef.current.pause();
      }
    };
  }, [inVoiceCall, powerOn]);

  // Keep live voice audio alive when switching apps or locking the phone screen
  useEffect(() => {
    if (!inVoiceCall) return;
    const keepAlive = () => {
      if (playbackCtxRef.current?.state === 'suspended') {
        void playbackCtxRef.current.resume().catch(() => {});
      }
      remoteAudiosRef.current.forEach((audioEl) => {
        if (audioEl.paused && audioEl.srcObject) {
          void audioEl.play().catch(() => {});
        }
      });
    };
    document.addEventListener('visibilitychange', keepAlive);
    window.addEventListener('pageshow', keepAlive);
    return () => {
      document.removeEventListener('visibilitychange', keepAlive);
      window.removeEventListener('pageshow', keepAlive);
    };
  }, [inVoiceCall]);

  // Show active call notification on lock screen & allow headset button mute toggle (when music bar is closed)
  useEffect(() => {
    if (!inVoiceCall || musicActive) return;
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `Obrolan Suara · ${roomCode}`,
        artist: micMuted ? 'Mikrofon dibisukan' : 'Saluran dua arah aktif',
        album: 'MotoLink Interkom',
        artwork: [
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
        ],
      });
      navigator.mediaSession.playbackState = 'playing';
      navigator.mediaSession.setActionHandler('pause', () => {
        localStreamRef.current?.getAudioTracks().forEach((t) => {
          t.enabled = false;
        });
        setMicMuted(true);
        sendWs({type: 'voice_state', inVoiceCall: true, muted: true});
      });
      navigator.mediaSession.setActionHandler('play', () => {
        localStreamRef.current?.getAudioTracks().forEach((t) => {
          t.enabled = true;
        });
        setMicMuted(false);
        sendWs({type: 'voice_state', inVoiceCall: true, muted: false});
      });
    } catch {
      // Ignore unsupported Media Session browsers
    }
  }, [inVoiceCall, musicActive, roomCode, micMuted, sendWs]);

  const closePeer = useCallback(
    (peerId: string) => {
      const pc = peersRef.current.get(peerId);
      if (pc) {
        try {
          pc.ontrack = null;
          pc.onicecandidate = null;
          pc.onconnectionstatechange = null;
          pc.oniceconnectionstatechange = null;
          pc.close();
        } catch {
          // ignore
        }
        peersRef.current.delete(peerId);
      }
      const audioEl = remoteAudiosRef.current.get(peerId);
      if (audioEl) {
        audioEl.srcObject = null;
        audioEl.remove();
        remoteAudiosRef.current.delete(peerId);
      }
      pendingIceRef.current.delete(peerId);
      peerJoinedVoiceAtRef.current.delete(peerId);
      relayHeardAtRef.current.delete(peerId);
      nextPlayTimeRef.current.delete(peerId);
      iceRestartedRef.current.delete(peerId);
      updateConnectionSummary();
    },
    [updateConnectionSummary]
  );

  const closeAllPeers = useCallback(() => {
    Array.from(peersRef.current.keys()).forEach((peerId) => closePeer(peerId));
    peerJoinedVoiceAtRef.current.clear();
    relayHeardAtRef.current.clear();
    nextPlayTimeRef.current.clear();
  }, [closePeer]);

  const attachRemoteStream = useCallback(
    (peerId: string, stream: MediaStream) => {
      let audioEl = remoteAudiosRef.current.get(peerId);
      if (!audioEl) {
        audioEl = document.createElement('audio') as AudioElWithSink;
        audioEl.autoplay = true;
        audioEl.setAttribute('playsinline', 'true');
        audioEl.setAttribute('webkit-playsinline', 'true');
        audioEl.volume = 1;
        audioEl.muted = deafenedRef.current;
        // Keep rendered (not display:none) so iOS/Android always output audio
        audioEl.style.position = 'fixed';
        audioEl.style.width = '1px';
        audioEl.style.height = '1px';
        audioEl.style.opacity = '0';
        audioEl.style.pointerEvents = 'none';
        audioEl.style.left = '-9999px';
        document.body.appendChild(audioEl);
        remoteAudiosRef.current.set(peerId, audioEl);
      }

      if (audioOutputIdRef.current && typeof audioEl.setSinkId === 'function') {
        void audioEl.setSinkId(audioOutputIdRef.current).catch(() => {});
      }

      audioEl.muted = deafenedRef.current;
      audioEl.volume = 1;
      if (audioEl.srcObject !== stream) {
        audioEl.srcObject = stream;
      }

      void audioEl
        .play()
        .then(() => {
          setAudioBlocked(false);
        })
        .catch(() => {
          setAudioBlocked(true);
        });
    },
    []
  );

  const ensureLocalTracksOnPeer = useCallback((pc: RTCPeerConnection) => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const senders = pc.getSenders();
    stream.getTracks().forEach((track) => {
      const hasTrack = senders.some((s) => s.track && s.track.id === track.id);
      if (!hasTrack) {
        pc.addTrack(track, stream);
      }
    });
  }, []);

  const getOrCreatePeer = useCallback(
    (peerId: string): RTCPeerConnection => {
      const existing = peersRef.current.get(peerId);
      if (existing) {
        ensureLocalTracksOnPeer(existing);
        return existing;
      }

      const pc = new RTCPeerConnection(RTC_CONFIG);
      ensureLocalTracksOnPeer(pc);

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendWs({
            type: 'rtc_ice',
            to: peerId,
            candidate: ev.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (ev) => {
        const stream = ev.streams && ev.streams[0] ? ev.streams[0] : new MediaStream([ev.track]);
        attachRemoteStream(peerId, stream);
      };

      const onStateChange = () => {
        if (pc.connectionState === 'failed' || pc.iceConnectionState === 'failed') {
          if (memberIdRef.current > peerId && !iceRestartedRef.current.has(peerId)) {
            iceRestartedRef.current.add(peerId);
            void pc
              .createOffer({iceRestart: true, offerToReceiveAudio: true})
              .then((offer) => pc.setLocalDescription(offer))
              .then(() => {
                sendWs({type: 'rtc_offer', to: peerId, sdp: pc.localDescription});
              })
              .catch(() => {});
          }
        } else if (
          pc.connectionState === 'connected' ||
          pc.iceConnectionState === 'connected' ||
          pc.iceConnectionState === 'completed'
        ) {
          iceRestartedRef.current.delete(peerId);
        }
        updateConnectionSummary();
      };

      pc.onconnectionstatechange = onStateChange;
      pc.oniceconnectionstatechange = onStateChange;

      peersRef.current.set(peerId, pc);
      return pc;
    },
    [attachRemoteStream, ensureLocalTracksOnPeer, sendWs, updateConnectionSummary]
  );

  const flushPendingIce = useCallback(async (peerId: string, pc: RTCPeerConnection) => {
    const queue = pendingIceRef.current.get(peerId);
    if (!queue || queue.length === 0) return;
    pendingIceRef.current.delete(peerId);
    for (const candidate of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale ICE
      }
    }
  }, []);

  const sendOfferToPeer = useCallback(
    async (peerId: string) => {
      if (!inVoiceCallRef.current || !localStreamRef.current) return;
      const pc = getOrCreatePeer(peerId);
      if (pc.signalingState !== 'stable') return;
      try {
        const offer = await pc.createOffer({offerToReceiveAudio: true});
        await pc.setLocalDescription(offer);
        sendWs({type: 'rtc_offer', to: peerId, sdp: pc.localDescription});
      } catch {
        // Will rely on WS live relay fallback if negotiation fails
      }
    },
    [getOrCreatePeer, sendWs]
  );

  const syncPeersWithMembers = useCallback(
    async (memberList: RoomMember[]) => {
      const myId = memberIdRef.current;
      const activeRemoteIds = new Set(
        memberList
          .filter((m) => m.id !== myId && Boolean(m.inVoiceCall))
          .map((m) => m.id)
      );

      // Clean up peers who left voice
      Array.from(peersRef.current.keys()).forEach((peerId) => {
        if (!activeRemoteIds.has(peerId)) {
          closePeer(peerId);
        }
      });

      const now = Date.now();
      activeRemoteIds.forEach((peerId) => {
        if (!peerJoinedVoiceAtRef.current.has(peerId)) {
          peerJoinedVoiceAtRef.current.set(peerId, now);
        }
      });
      Array.from(peerJoinedVoiceAtRef.current.keys()).forEach((peerId) => {
        if (!activeRemoteIds.has(peerId)) {
          peerJoinedVoiceAtRef.current.delete(peerId);
        }
      });

      if (!inVoiceCallRef.current || !localStreamRef.current) {
        updateConnectionSummary();
        return;
      }

      // Establish connections with active voice peers (prevent late-mic deadlock!)
      for (const peerId of activeRemoteIds) {
        const alreadyExists = peersRef.current.has(peerId);
        if (alreadyExists) continue;
        getOrCreatePeer(peerId);
        if (myId > peerId) {
          void sendOfferToPeer(peerId);
        } else {
          // Ask the higher-ID peer to send an offer (in case an earlier offer arrived while mic was pending)
          sendWs({type: 'rtc_request_offer', to: peerId});
        }
      }

      updateConnectionSummary();
    },
    [closePeer, getOrCreatePeer, sendOfferToPeer, sendWs, updateConnectionSummary]
  );

  const playIncomingRelayPcm = useCallback(
    (peerId: string, pcmBase64: string, sampleRate: number) => {
      if (!powerOnRef.current || !inVoiceCallRef.current || deafenedRef.current) return;

      // Only suppress relay when REAL WebRTC audio bytes are actively arriving & playing
      if (isWebRtcAudioFlowing(peerId)) {
        return;
      }

      const samples = decodeInt16Base64ToFloat32(pcmBase64);
      if (!samples || samples.length === 0) return;

      const ctx = ensurePlaybackCtx();
      const gain = playbackGainRef.current;
      if (!ctx || !gain) return;

      const nowMs = Date.now();
      relayHeardAtRef.current.set(peerId, nowMs);
      rxCountRef.current += 1;
      if (nowMs - lastPacketUiUpdateRef.current > 400) {
        lastPacketUiUpdateRef.current = nowMs;
        setRxPackets(rxCountRef.current);
        setTxPackets(txCountRef.current);
      }

      if (ctx.state === 'suspended') {
        setAudioBlocked(true);
        void ctx
          .resume()
          .then(() => setAudioBlocked(ctx.state !== 'running'))
          .catch(() => setAudioBlocked(true));
        return;
      }

      try {
        const buffer = ctx.createBuffer(1, samples.length, sampleRate);
        buffer.getChannelData(0).set(samples);

        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(gain);

        const now = ctx.currentTime;
        const scheduled = nextPlayTimeRef.current.get(peerId) ?? 0;
        let startAt = scheduled;
        if (startAt < now + 0.01 || startAt > now + 0.45) {
          startAt = now + 0.06;
        }
        src.start(startAt);
        nextPlayTimeRef.current.set(peerId, startAt + buffer.duration);
      } catch {
        // Ignore transient decode/schedule errors
      }
    },
    [ensurePlaybackCtx, isWebRtcAudioFlowing]
  );

  const handleRtcSignal = useCallback(
    async (data: {
      type: string;
      from?: string;
      sdp?: RTCSessionDescriptionInit;
      candidate?: RTCIceCandidateInit;
    }) => {
      const peerId = data.from;
      if (!peerId || !inVoiceCallRef.current || !localStreamRef.current) return;

      if (data.type === 'rtc_request_offer') {
        if (memberIdRef.current > peerId) {
          void sendOfferToPeer(peerId);
        }
        return;
      }

      if (data.type === 'rtc_offer' && data.sdp) {
        try {
          const pc = getOrCreatePeer(peerId);
          // Handle glare cleanly (lower ID is polite peer)
          if (pc.signalingState !== 'stable') {
            if (memberIdRef.current > peerId) return;
            await pc.setLocalDescription({type: 'rollback'});
          }
          await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
          await flushPendingIce(peerId, pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendWs({type: 'rtc_answer', to: peerId, sdp: pc.localDescription});
        } catch {
          // Relay fallback keeps audio working even if SDP glare fails
        }
        return;
      }

      if (data.type === 'rtc_answer' && data.sdp) {
        const pc = peersRef.current.get(peerId);
        if (!pc) return;
        try {
          if (pc.signalingState === 'have-local-offer') {
            await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
            await flushPendingIce(peerId, pc);
          }
        } catch {
          // ignore race
        }
        return;
      }

      if (data.type === 'rtc_ice' && data.candidate) {
        const pc = peersRef.current.get(peerId);
        if (pc && pc.remoteDescription) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
          } catch {
            // ignore stale candidate
          }
        } else {
          const q = pendingIceRef.current.get(peerId) ?? [];
          q.push(data.candidate);
          pendingIceRef.current.set(peerId, q.slice(-40));
        }
      }
    },
    [flushPendingIce, getOrCreatePeer, sendOfferToPeer, sendWs]
  );

  // WebSocket Room Connection (only connect when Power ON AND user created/selected a room!)
  useEffect(() => {
    if (!powerOn || !roomCode) {
      closeAllPeers();
      setMembers([]);
      setMessages([]);
      setStatus('offline');
      return;
    }

    let closedByEffect = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;

    const connect = () => {
      if (closedByEffect) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      setStatus('connecting');

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (closedByEffect) {
          ws.close();
          return;
        }
        ws.send(
          JSON.stringify({
            type: 'join',
            room: roomCode,
            memberId,
            name: profile.name,
            bike: profile.bike,
          })
        );
        if (pingTimer) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({type: 'ping'}));
          }
        }, 15000);
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(String(event.data)) as {
            type: string;
            members?: RoomMember[];
            history?: ChatMessage[];
            message?: ChatMessage;
            from?: string;
            sdp?: RTCSessionDescriptionInit;
            candidate?: RTCIceCandidateInit;
            pcm?: string;
            sampleRate?: number;
          };

          if (data.type === 'pong') return;

          if (data.type === 'joined') {
            setStatus('connected');
            const list = data.members ?? [];
            setMembers(list);
            setMessages(data.history ?? []);
            // Always re-sync voice_state right after server confirms join (fixes 4G/5G reconnect race)
            if (inVoiceCallRef.current && localStreamRef.current && ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: 'voice_state',
                  inVoiceCall: true,
                  muted: micMutedRef.current,
                })
              );
            }
            void syncPeersWithMembers(list);
          } else if (data.type === 'presence') {
            const list = data.members ?? [];
            setMembers(list);
            void syncPeersWithMembers(list);
          } else if (data.type === 'live_audio' && data.from && data.pcm) {
            playIncomingRelayPcm(data.from, data.pcm, Number(data.sampleRate ?? TARGET_RELAY_SAMPLE_RATE));
          } else if (
            data.type === 'rtc_request_offer' ||
            data.type === 'rtc_offer' ||
            data.type === 'rtc_answer' ||
            data.type === 'rtc_ice'
          ) {
            void handleRtcSignal(data);
          } else if (data.type === 'message' && data.message) {
            const msg = data.message;
            setMessages((prev) => [...prev.slice(-79), msg]);

            if (msg.senderId !== memberIdRef.current) {
              prefsRef.current.onUnreadMessage?.();
              if (msg.kind === 'text' && msg.text && prefsRef.current.autoReadText) {
                speakIndonesian(`${msg.senderName}: ${msg.text}`, false);
              } else if (msg.kind === 'location' && prefsRef.current.autoReadText) {
                speakIndonesian(`${msg.senderName} membagikan lokasi terkini.`, false);
              } else if (msg.kind === 'route' && msg.route && prefsRef.current.autoReadText) {
                speakIndonesian(
                  `${msg.senderName} membagikan rute ke ${msg.route.destinationName}.`,
                  false
                );
              } else if (msg.kind === 'music' && msg.music && prefsRef.current.autoReadText) {
                speakIndonesian(
                  `${msg.senderName} membagikan musik ${msg.music.title}.`,
                  false
                );
              } else if (msg.kind === 'voice' && msg.audioDataUrl && prefsRef.current.autoPlayVoice) {
                const audio = new Audio(msg.audioDataUrl);
                void audio.play().catch(() => {});
              }
            }
          }
        } catch {
          // Ignore malformed WS packets
        }
      };

      ws.onclose = () => {
        if (pingTimer) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!closedByEffect) {
          setStatus('offline');
          closeAllPeers();
          reconnectTimer = window.setTimeout(connect, 2200);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      closedByEffect = true;
      if (pingTimer) window.clearInterval(pingTimer);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      closeAllPeers();
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [
    powerOn,
    roomCode,
    memberId,
    profile.name,
    profile.bike,
    closeAllPeers,
    handleRtcSignal,
    playIncomingRelayPcm,
    syncPeersWithMembers,
  ]);

  // Live Full-Duplex Audio Capture (WebRTC Primary + Automatic WS PCM Relay Fallback)
  useEffect(() => {
    if (!inVoiceCall || !powerOn) {
      closeAllPeers();
      if (processorRef.current) {
        processorRef.current.onaudioprocess = null;
        try {
          processorRef.current.disconnect();
        } catch {
          // ignore
        }
        processorRef.current = null;
      }
      if (captureSourceRef.current) {
        try {
          captureSourceRef.current.disconnect();
        } catch {
          // ignore
        }
        captureSourceRef.current = null;
      }
      if (zeroGainRef.current) {
        try {
          zeroGainRef.current.disconnect();
        } catch {
          // ignore
        }
        zeroGainRef.current = null;
      }
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
      relaySendActiveRef.current = false;
      setVoiceStreamReady(false);
      setSelfSpeaking(false);
      setMicLevel(0);
      setRemoteAudioActive(false);
      selfSpeakingRef.current = false;
      setCallDurationSec(0);
      setAudioMode('idle');
      sendWs({type: 'voice_state', inVoiceCall: false, muted: false});
      return;
    }

    let cancelled = false;
    const callStartedAt = Date.now();
    const timerId = window.setInterval(() => {
      setCallDurationSec(Math.floor((Date.now() - callStartedAt) / 1000));
    }, 1000);

    const startLiveVoice = async () => {
      setMicError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setMicError('Browser ini tidak mendukung akses mikrofon untuk panggilan suara.');
        return;
      }

      // Prime shared playback/capture AudioContext immediately
      const sharedCtx = ensurePlaybackCtx();
      if (sharedCtx && sharedCtx.state === 'suspended') {
        void sharedCtx
          .resume()
          .then(() => setAudioBlocked(sharedCtx.state !== 'running'))
          .catch(() => setAudioBlocked(true));
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        // Sync mute state immediately
        stream.getAudioTracks().forEach((t) => {
          t.enabled = !micMutedRef.current;
        });

        localStreamRef.current = stream;
        setVoiceStreamReady(true);
        playPttBeep('start');
        sendWs({
          type: 'voice_state',
          inVoiceCall: true,
          muted: micMutedRef.current,
        });
        void syncPeersWithMembers(membersRef.current);

        // Reuse the SAME single user-gesture-unlocked AudioContext for mic capture + relay
        const ctx = ensurePlaybackCtx();
        if (ctx) {
          if (ctx.state === 'suspended') {
            await ctx.resume().catch(() => {});
          }
          setAudioBlocked(ctx.state !== 'running');

          const src = ctx.createMediaStreamSource(stream);
          captureSourceRef.current = src;

          // Use 2048 buffer (~42ms @ 48kHz) for smooth low-latency relay chunks
          const processor = ctx.createScriptProcessor(2048, 1, 1);
          processorRef.current = processor;

          // Connect to a zero-gain sink so onaudioprocess fires WITHOUT playing mic back locally
          const zeroGain = ctx.createGain();
          zeroGain.gain.value = 0;
          zeroGainRef.current = zeroGain;

          let lastVoiceMs = 0;

          processor.onaudioprocess = (ev) => {
            if (cancelled) return;
            const input = ev.inputBuffer.getChannelData(0);

            // Speaking ring detection + live visual mic meter
            let sum = 0;
            for (let i = 0; i < input.length; i++) {
              sum += input[i] * input[i];
            }
            const rms = Math.sqrt(sum / input.length);
            const now = Date.now();
            if (now - lastMicMeterUpdateRef.current >= 90) {
              lastMicMeterUpdateRef.current = now;
              setMicLevel(micMutedRef.current ? 0 : Math.min(100, Math.round(rms * 420)));
            }
            if (!micMutedRef.current && rms > 0.025) {
              lastVoiceMs = now;
            }
            const speakingNow = !micMutedRef.current && now - lastVoiceMs < 350;
            if (speakingNow !== selfSpeakingRef.current) {
              selfSpeakingRef.current = speakingNow;
              setSelfSpeaking(speakingNow);
              sendWs({type: 'speaking', speaking: speakingNow});
            }

            // Decide if automatic WebSocket PCM relay fallback is needed
            const myId = memberIdRef.current;
            const remoteVoiceMembers = membersRef.current.filter(
              (m) => m.id !== myId && Boolean(m.inVoiceCall)
            );
            const needsRelay = remoteVoiceMembers.some((m) => {
              if (isWebRtcAudioFlowing(m.id)) {
                return false;
              }
              const joinedAt = peerJoinedVoiceAtRef.current.get(m.id) ?? now;
              return now - joinedAt >= WEBRTC_GRACE_MS;
            });

            relaySendActiveRef.current = needsRelay;
            if (
              needsRelay &&
              !micMutedRef.current &&
              wsRef.current?.readyState === WebSocket.OPEN
            ) {
              const pcm = downsampleToInt16Base64(input, ctx.sampleRate);
              wsRef.current.send(
                JSON.stringify({
                  type: 'live_audio',
                  sampleRate: TARGET_RELAY_SAMPLE_RATE,
                  pcm,
                })
              );
              relaySentAtRef.current = now;
              txCountRef.current += 1;
              if (now - lastPacketUiUpdateRef.current > 400) {
                lastPacketUiUpdateRef.current = now;
                setTxPackets(txCountRef.current);
                setRxPackets(rxCountRef.current);
              }
            }
          };

          src.connect(processor);
          processor.connect(zeroGain);
          zeroGain.connect(ctx.destination);
        }
      } catch {
        setMicError(
          'Izinkan akses mikrofon agar bisa langsung ngobrol dua arah seperti telepon WhatsApp/Discord.'
        );
        prefsRef.current.onVoiceCallActiveChange?.(false);
      }
    };

    void startLiveVoice();

    return () => {
      cancelled = true;
      window.clearInterval(timerId);
    };
  }, [
    inVoiceCall,
    powerOn,
    closeAllPeers,
    ensurePlaybackCtx,
    isWebRtcAudioFlowing,
    sendWs,
    syncPeersWithMembers,
  ]);

  const toggleMute = useCallback(() => {
    void unlockAudio();
    setMicMuted((prev) => {
      const next = !prev;
      localStreamRef.current?.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
      if (next && selfSpeakingRef.current) {
        selfSpeakingRef.current = false;
        setSelfSpeaking(false);
      }
      sendWs({type: 'voice_state', inVoiceCall: inVoiceCallRef.current, muted: next});
      return next;
    });
  }, [sendWs, unlockAudio]);

  const toggleDeafen = useCallback(() => {
    void unlockAudio();
    setDeafened((prev) => !prev);
  }, [unlockAudio]);

  const testSpeaker = useCallback(async () => {
    await unlockAudio();
    // Play a crisp test tone straight through the boosted live-voice AudioContext path
    const ctx = ensurePlaybackCtx();
    const gain = playbackGainRef.current;
    if (ctx && gain && ctx.state === 'running') {
      const now = ctx.currentTime;
      [659.25, 987.77].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.14);
        env.gain.setValueAtTime(0.001, now + i * 0.14);
        env.gain.exponentialRampToValueAtTime(0.28, now + i * 0.14 + 0.02);
        env.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.22);
        osc.connect(env);
        env.connect(gain);
        osc.start(now + i * 0.14);
        osc.stop(now + i * 0.14 + 0.24);
      });
    } else {
      playHeadsetChime();
    }
    speakIndonesian('Tes suara MotoLink berhasil. Speaker aktif dan siap untuk obrolan dua arah.');
  }, [ensurePlaybackCtx, unlockAudio]);

  const sendText = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      sendWs({type: 'text', text: clean});
    },
    [sendWs]
  );

  const sendLocation = useCallback(
    (lat: number, lng: number, label: string) => {
      sendWs({type: 'location', location: {lat, lng, label}});
    },
    [sendWs]
  );

  const sendLocationUpdate = useCallback(
    (lat: number, lng: number, speedKmh: number, heading: number | null) => {
      sendWs({type: 'location_update', location: {lat, lng, speedKmh, heading}});
    },
    [sendWs]
  );

  const sendRouteShare = useCallback(
    (route: SharedRoutePayload) => {
      sendWs({type: 'route', route});
    },
    [sendWs]
  );

  const sendMusicShare = useCallback(
    (music: SharedMusicPayload) => {
      sendWs({type: 'music', music});
    },
    [sendWs]
  );

  return {
    memberId,
    status,
    members,
    messages,
    micError,
    voiceStreamReady,
    micMuted,
    deafened,
    selfSpeaking,
    voiceConnectedPeers,
    callDurationSec,
    audioBlocked,
    audioMode,
    micLevel,
    remoteAudioActive,
    txPackets,
    rxPackets,
    unlockAudio,
    testSpeaker,
    toggleMute,
    toggleDeafen,
    sendText,
    sendLocation,
    sendLocationUpdate,
    sendRouteShare,
    sendMusicShare,
  };
}
