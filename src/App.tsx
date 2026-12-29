import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Bluetooth,
  Gauge,
  Map as MapIcon,
  MessageSquare,
  Mic,
  Moon,
  Music,
  Power,
  Settings,
} from 'lucide-react';
import type {
  ActiveMusicTrack,
  AppSettings,
  AutoAnswerSettings,
  Contact,
  IncomingCallState,
  MusicShortcut,
  RiderProfile,
  RouteSummary,
  SavedRoom,
  SharedMusicPayload,
  TabId,
} from './types';
import {useGeolocation} from './hooks/useGeolocation';
import {useBluetoothHeadset} from './hooks/useBluetoothHeadset';
import {useIntercomRoom} from './hooks/useIntercomRoom';
import {useAppUpdate} from './hooks/useAppUpdate';
import {
  DEFAULT_SETTINGS,
  loadAppSettings,
  loadAutoAnswerSettings,
  loadChatPrefs,
  loadContacts,
  loadMusicShortcuts,
  loadRiderProfile,
  loadSavedRooms,
  saveAppSettings,
  saveAutoAnswerSettings,
  saveChatPrefs,
  saveContacts,
  saveMusicShortcuts,
  saveRiderProfile,
  saveSavedRooms,
} from './utils/storage';
import {AmbientRidePlayer, speakIndonesian, startRingtone} from './utils/audio';
import {normalizeRoomCode} from './utils/shareRoom';
import {applySpeedOffset, convertSpeed, triggerHaptic} from './utils/speed';
import {CockpitHome} from './components/CockpitHome';
import {MapsView} from './components/MapsView';
import {ChatRoomView} from './components/ChatRoomView';
import {MusicView} from './components/MusicView';
import {BluetoothCallView} from './components/BluetoothCallView';
import {SettingsView} from './components/SettingsView';
import {ScreenOffOverlay} from './components/ScreenOffOverlay';
import {IncomingCallOverlay} from './components/IncomingCallOverlay';
import {PersistentMusicBar} from './components/PersistentMusicBar';
import {PWAInstallButton} from './components/PWAInstallButton';
import {AppUpdateBanner} from './components/AppUpdateBanner';
import {VoiceCommandModal} from './components/VoiceCommandModal';

const MOBILE_NAV_ITEMS: Array<{id: TabId; label: string; icon: React.ComponentType<{className?: string}>}> = [
  {id: 'home', label: 'Beranda', icon: Gauge},
  {id: 'maps', label: 'Maps', icon: MapIcon},
  {id: 'chat', label: 'Obrolan', icon: MessageSquare},
  {id: 'music', label: 'Musik', icon: Music},
  {id: 'bluetooth', label: 'Headset', icon: Bluetooth},
];

const DESKTOP_NAV_ITEMS: Array<{id: TabId; label: string; icon: React.ComponentType<{className?: string}>}> = [
  ...MOBILE_NAV_ITEMS,
  {id: 'settings', label: 'Setelan', icon: Settings},
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [screenOff, setScreenOff] = useState(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(() => loadAppSettings());
  const [powerOn, setPowerOn] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('motolink_power_on_v1');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const [now, setNow] = useState(() => new Date());
  const [profile, setProfile] = useState<RiderProfile>(() => loadRiderProfile());
  const [contacts, setContacts] = useState<Contact[]>(() => loadContacts());
  const [autoAnswer, setAutoAnswer] = useState<AutoAnswerSettings>(() =>
    loadAutoAnswerSettings()
  );
  const [musicShortcuts, setMusicShortcuts] = useState<MusicShortcut[]>(() =>
    loadMusicShortcuts()
  );
  const [chatPrefs, setChatPrefs] = useState(() => loadChatPrefs());
  const [savedRooms, setSavedRooms] = useState<SavedRoom[]>(() => loadSavedRooms());
  const [inVoiceCall, setInVoiceCall] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const [activeRoute, setActiveRoute] = useState<RouteSummary | null>(null);
  const [externalDestination, setExternalDestination] = useState<{
    lat: number;
    lng: number;
    name: string;
  } | null>(null);
  const [activeTrack, setActiveTrack] = useState<ActiveMusicTrack | null>(null);
  const [musicQueue, setMusicQueue] = useState<ActiveMusicTrack[]>([]);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const lastLocBroadcastRef = useRef<number>(0);
  const lastSpeedAlertRef = useRef<number>(0);

  // Ambient screen-off audio player
  const ambientRef = useRef<AmbientRidePlayer | null>(null);
  if (!ambientRef.current) {
    ambientRef.current = new AmbientRidePlayer();
  }
  const [ambientPlaying, setAmbientPlaying] = useState(false);
  const [ambientPresetIndex, setAmbientPresetIndex] = useState(0);
  const [ambientVolume, setAmbientVolume] = useState(0.65);

  // Incoming call simulation state
  const [callState, setCallState] = useState<IncomingCallState | null>(null);
  const stopRingRef = useRef<(() => void) | null>(null);

  const gps = useGeolocation(powerOn);
  const bt = useBluetoothHeadset();
  const appUpdate = useAppUpdate();

  // Sync display theme, accent color, and text scale cleanly to root element
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = settings.displayTheme;
    root.dataset.accent = settings.accentColor;
    root.style.fontSize =
      settings.textScale === 'small'
        ? '14.5px'
        : settings.textScale === 'large'
          ? '17.25px'
          : '16px';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        settings.displayTheme === 'oled'
          ? '#000000'
          : settings.displayTheme === 'night'
            ? '#0A0506'
            : '#07080B'
      );
    }
  }, [settings.displayTheme, settings.accentColor, settings.textScale]);

  const handleUnread = useCallback(() => {
    setUnreadCount((c) => (activeTab === 'chat' ? 0 : c + 1));
  }, [activeTab]);

  const intercom = useIntercomRoom({
    profile,
    roomCode: profile.lastRoom,
    autoReadText: chatPrefs.autoReadText,
    autoPlayVoice: chatPrefs.autoPlayVoice,
    inVoiceCall,
    powerOn,
    audioOutputId: bt.audioOutputId,
    musicActive: Boolean(activeTrack),
    onVoiceCallActiveChange: setInVoiceCall,
    onUnreadMessage: handleUnread,
  });

  const handleChangeSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    saveAppSettings(next);
  }, []);

  const handleResetSettings = useCallback(() => {
    const defaults = {...DEFAULT_SETTINGS};
    setSettings(defaults);
    saveAppSettings(defaults);
    setShareToast('Pengaturan dikembalikan ke bawaan');
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setShareToast(null), 2400);
  }, []);

  const handleTogglePower = useCallback(() => {
    triggerHaptic(settings.hapticFeedback, 20);
    setPowerOn((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('motolink_power_on_v1', String(next));
      } catch {
        // ignore storage errors
      }
      if (!next) {
        setInVoiceCall(false);
        setActiveTrack(null);
        setScreenOff(false);
        ambientRef.current?.stop();
        setAmbientPlaying(false);
        stopRingRef.current?.();
        stopRingRef.current = null;
        setCallState(null);
      } else {
        void intercom.unlockAudio();
      }
      return next;
    });
  }, [intercom, settings.hapticFeedback]);

  // Keep Screen Wake Lock alive while Power ON & (keepScreenAwake OR active voice call)
  const shouldKeepAwake = powerOn && (settings.keepScreenAwake || inVoiceCall);
  useEffect(() => {
    if (!shouldKeepAwake) return;
    let wakeLock: WakeLockSentinel | null = null;
    const requestLock = async () => {
      try {
        if ('wakeLock' in navigator && navigator.wakeLock) {
          wakeLock = await navigator.wakeLock.request('screen');
        }
      } catch {
        // Ignore unsupported or denied wake lock (e.g. older iOS Safari / low power mode)
      }
    };
    void requestLock();
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && shouldKeepAwake) {
        void requestLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (wakeLock) void wakeLock.release().catch(() => {});
    };
  }, [shouldKeepAwake]);

  // Speed limit alert (spoken warning with 30s cooldown)
  useEffect(() => {
    if (!powerOn || !settings.speedAlertEnabled || !gps.hasFix) return;
    const adjustedKmh = applySpeedOffset(gps.speedKmh, settings.speedOffsetPercent);
    if (adjustedKmh < settings.speedAlertLimit) return;
    const nowMs = Date.now();
    if (nowMs - lastSpeedAlertRef.current < 30000) return;
    lastSpeedAlertRef.current = nowMs;
    if (settings.voiceGuidance) {
      const limitShown = Math.round(convertSpeed(settings.speedAlertLimit, settings.speedUnit));
      const unitWord = settings.speedUnit === 'mph' ? 'mil per jam' : 'kilometer per jam';
      speakIndonesian(`Peringatan, kecepatan melewati batas ${limitShown} ${unitWord}.`, false);
    }
    triggerHaptic(settings.hapticFeedback, 80);
  }, [
    powerOn,
    settings.speedAlertEnabled,
    settings.speedAlertLimit,
    settings.speedOffsetPercent,
    settings.speedUnit,
    settings.voiceGuidance,
    settings.hapticFeedback,
    gps.hasFix,
    gps.speedKmh,
  ]);

  // Live clock
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Google Maps quota listener
  useEffect(() => {
    const handler = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Clear unread when opening Obrolan
  useEffect(() => {
    if (activeTab === 'chat') {
      setUnreadCount(0);
    }
  }, [activeTab]);

  // Auto-join room when opened via shared ?room=KODE link
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const rawRoom = params.get('room');
    if (!rawRoom) return;
    const code = normalizeRoomCode(rawRoom);
    if (!code) return;

    setProfile((prev) => {
      const updated = {...prev, lastRoom: code};
      saveRiderProfile(updated);
      return updated;
    });
    setSavedRooms((prev) => {
      if (prev.some((r) => r.code === code)) return prev;
      const next = [...prev, {code, label: code}];
      saveSavedRooms(next);
      return next;
    });
    setActiveTab('chat');
    setShareToast(`Bergabung ke room ${code} dari tautan`);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setShareToast(null), 3200);

    params.delete('room');
    const cleanSearch = params.toString();
    const cleanUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', cleanUrl);
  }, []);

  // Clean up ambient audio, ringtone, and toast timer on unmount
  useEffect(() => {
    return () => {
      ambientRef.current?.stop();
      stopRingRef.current?.();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Broadcast live GPS position to active room every ~4s
  useEffect(() => {
    if (intercom.status !== 'connected') return;
    if (!gps.hasFix) return;
    const nowMs = Date.now();
    if (nowMs - lastLocBroadcastRef.current < 4000) return;
    lastLocBroadcastRef.current = nowMs;
    intercom.sendLocationUpdate(gps.lat, gps.lng, gps.speedKmh, gps.heading);
  }, [gps.hasFix, gps.lat, gps.lng, gps.speedKmh, gps.heading, intercom.status, intercom.sendLocationUpdate]);

  // Media Session controls for ambient audio only when neither YouTube music nor live call owns lock-screen controls
  useEffect(() => {
    if (activeTrack || inVoiceCall) return;
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler('play', () => {
        ambientRef.current?.start(ambientPresetIndex);
        ambientRef.current?.setVolume(ambientVolume);
        setAmbientPlaying(true);
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        ambientRef.current?.stop();
        setAmbientPlaying(false);
      });
      navigator.mediaSession.setActionHandler('nexttrack', () => {
        const nextIdx = (ambientPresetIndex + 1) % (ambientRef.current?.presets.length ?? 3);
        setAmbientPresetIndex(nextIdx);
        ambientRef.current?.start(nextIdx);
        ambientRef.current?.setVolume(ambientVolume);
        setAmbientPlaying(true);
      });
    } catch {
      // Action handlers not supported on all browsers
    }
  }, [activeTrack, inVoiceCall, ambientPresetIndex, ambientVolume]);

  // Incoming call countdown and active timer
  useEffect(() => {
    if (!callState) return;
    if (callState.status === 'ringing') {
      if (callState.countdown <= 0) return;
      const t = window.setTimeout(() => {
        setCallState((prev) => {
          if (!prev || prev.status !== 'ringing') return prev;
          const nextCount = prev.countdown - 1;
          if (nextCount <= 0) {
            stopRingRef.current?.();
            stopRingRef.current = null;
            if (autoAnswer.announceVoice && settings.voiceGuidance) {
              speakIndonesian(`Panggilan dari ${prev.name} telah diangkat otomatis.`);
            }
            return {...prev, status: 'active', countdown: 0, autoAnswered: true};
          }
          return {...prev, countdown: nextCount};
        });
      }, 1000);
      return () => window.clearTimeout(t);
    }

    const t = window.setInterval(() => {
      setCallState((prev) =>
        prev && prev.status === 'active'
          ? {...prev, elapsedSeconds: prev.elapsedSeconds + 1}
          : prev
      );
    }, 1000);
    return () => window.clearInterval(t);
  }, [callState, autoAnswer.announceVoice, settings.voiceGuidance]);

  const handleSelectTab = (id: TabId) => {
    triggerHaptic(settings.hapticFeedback, 8);
    if (id === 'chat') void intercom.unlockAudio();
    setActiveTab(id);
  };

  const handleUpdateProfile = (next: RiderProfile) => {
    setProfile(next);
    saveRiderProfile(next);
  };

  const handleChangeRoom = (code: string) => {
    const updated = {...profile, lastRoom: code};
    setProfile(updated);
    saveRiderProfile(updated);
    if (!code) {
      setInVoiceCall(false);
    }
  };

  const handleSaveRooms = (next: SavedRoom[]) => {
    setSavedRooms(next);
    saveSavedRooms(next);
  };

  const handleSaveContacts = (next: Contact[]) => {
    setContacts(next);
    saveContacts(next);
  };

  const handleSaveAutoAnswer = (next: AutoAnswerSettings) => {
    setAutoAnswer(next);
    saveAutoAnswerSettings(next);
  };

  const handleSaveMusicShortcuts = (next: MusicShortcut[]) => {
    setMusicShortcuts(next);
    saveMusicShortcuts(next);
  };

  const handleToggleChatPref = (key: 'autoReadText' | 'autoPlayVoice') => {
    setChatPrefs((prev) => {
      const next = {...prev, [key]: !prev[key]};
      saveChatPrefs(next);
      return next;
    });
  };

  const handleStartAmbient = (index: number) => {
    setAmbientPresetIndex(index);
    ambientRef.current?.start(index);
    ambientRef.current?.setVolume(ambientVolume);
    setAmbientPlaying(true);
  };

  const handleStopAmbient = () => {
    ambientRef.current?.stop();
    setAmbientPlaying(false);
  };

  const handleToggleAmbient = () => {
    if (ambientPlaying) {
      handleStopAmbient();
    } else {
      handleStartAmbient(ambientPresetIndex);
    }
  };

  const handleSimulateCall = (targetContact?: Contact) => {
    const caller =
      targetContact ||
      contacts.find((c) => c.favorite) ||
      contacts[0] || {
        id: 'sim',
        name: 'Raka (Lead Touring)',
        phone: '081200002222',
        label: 'Grup Motor',
        favorite: true,
      };

    const shouldAutoAnswer =
      autoAnswer.enabled && (!autoAnswer.favoritesOnly || caller.favorite);

    stopRingRef.current?.();
    stopRingRef.current = startRingtone();

    if (autoAnswer.announceVoice && settings.voiceGuidance) {
      speakIndonesian(
        shouldAutoAnswer
          ? `Panggilan masuk dari ${caller.name}. Akan diangkat otomatis dalam ${autoAnswer.delaySeconds} detik.`
          : `Panggilan masuk dari ${caller.name}.`
      );
    }

    setCallState({
      id: `call_${Date.now()}`,
      name: caller.name,
      phone: caller.phone,
      label: caller.label,
      isFavorite: caller.favorite,
      status: 'ringing',
      countdown: shouldAutoAnswer ? autoAnswer.delaySeconds : 0,
      elapsedSeconds: 0,
      muted: false,
      autoAnswered: false,
    });
  };

  const handleAnswerCall = () => {
    stopRingRef.current?.();
    stopRingRef.current = null;
    setCallState((prev) =>
      prev ? {...prev, status: 'active', countdown: 0, autoAnswered: false} : null
    );
  };

  const handleEndCall = () => {
    stopRingRef.current?.();
    stopRingRef.current = null;
    setCallState(null);
  };

  const showToast = (msg: string) => {
    setShareToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setShareToast(null), 2600);
  };

  const handleOpenLocationOnMap = (lat: number, lng: number, label: string) => {
    setExternalDestination({lat, lng, name: label});
    setActiveTab('maps');
  };

  const handleShareRoute = (route: RouteSummary) => {
    intercom.sendRouteShare({
      destinationName: route.destinationName,
      lat: route.destinationCoords.lat,
      lng: route.destinationCoords.lng,
      distanceMeters: route.distanceMeters,
      durationMillis: route.durationMillis,
      travelMode: route.travelMode,
    });
    showToast(`Rute ke ${route.destinationName} dibagikan ke ${profile.lastRoom || 'room'}`);
  };

  const handleShareMusic = (music: SharedMusicPayload) => {
    intercom.sendMusicShare(music);
    showToast(`Musik "${music.title}" dibagikan ke ${profile.lastRoom || 'room'}`);
  };

  const handlePlayTrack = useCallback((track: ActiveMusicTrack, queue?: ActiveMusicTrack[]) => {
    setActiveTrack(track);
    if (queue && queue.length > 0) {
      setMusicQueue(queue);
    } else {
      setMusicQueue((prev) => (prev.some((item) => item.videoId === track.videoId) ? prev : [track]));
    }
  }, []);

  const currentTrackIndex = activeTrack
    ? musicQueue.findIndex((t) => t.videoId === activeTrack.videoId)
    : -1;
  const hasPrevTrack = currentTrackIndex > 0;
  const hasNextTrack = currentTrackIndex >= 0 && currentTrackIndex < musicQueue.length - 1;

  const handlePrevTrack = useCallback(() => {
    if (currentTrackIndex > 0) {
      setActiveTrack(musicQueue[currentTrackIndex - 1]);
    }
  }, [currentTrackIndex, musicQueue]);

  const handleNextTrack = useCallback(() => {
    if (currentTrackIndex >= 0 && currentTrackIndex < musicQueue.length - 1) {
      setActiveTrack(musicQueue[currentTrackIndex + 1]);
    }
  }, [currentTrackIndex, musicQueue]);

  const handleOpenSharedMusic = (music: SharedMusicPayload) => {
    if (music.platform === 'ambient' && typeof music.ambientPresetIndex === 'number') {
      handleStartAmbient(music.ambientPresetIndex);
      setActiveTab('music');
      return;
    }
    if (music.youtubeId) {
      handlePlayTrack({
        videoId: music.youtubeId,
        title: music.title,
        subtitle: music.subtitle || 'Dibagikan di room',
        url: music.url || `https://www.youtube.com/watch?v=${music.youtubeId}`,
      });
      showToast(`Memutar "${music.title}" di bar bawah`);
      return;
    }
    if (music.url) {
      window.open(music.url, '_blank', 'noopener,noreferrer');
    }
  };

  const clockText = now.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const dateText = now.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  const currentAmbientPreset = ambientRef.current.presets[ambientPresetIndex];
  const lastMessage =
    intercom.messages.length > 0 ? intercom.messages[intercom.messages.length - 1] : null;
  const dimmerOpacity = Math.max(0, Math.min(0.65, ((100 - settings.screenBrightness) / 100) * 0.85));

  if (!powerOn) {
    return (
      <div className="min-h-[100dvh] w-full bg-[#050608] text-[#F5F7FA] flex flex-col items-center justify-center p-6 pt-safe pb-safe text-center select-none">
        <div className="max-w-sm w-full flex flex-col items-center gap-6">
          <div className="font-display text-2xl font-bold tracking-tight text-slate-300">
            MotoLink
          </div>

          <button
            type="button"
            onClick={handleTogglePower}
            aria-label="Nyalakan MotoLink"
            className="w-32 h-32 rounded-full bg-[#11141B] hover:bg-[#191E29] border-2 border-emerald-500/50 hover:border-emerald-400 text-emerald-400 shadow-[0_0_50px_rgba(16,185,129,0.22)] flex flex-col items-center justify-center gap-2 transition-all active:scale-95"
          >
            <Power className="w-11 h-11" />
            <span className="font-display text-xs font-bold tracking-wide">POWER ON</span>
          </button>

          <div className="space-y-1.5">
            <h1 className="font-display text-lg font-semibold text-white">Aplikasi Nonaktif (OFF)</h1>
            <p className="text-xs text-slate-400 leading-relaxed">
              GPS, panggilan suara, mikrofon, dan musik sudah dimatikan sepenuhnya agar hemat baterai. Ketuk tombol di atas untuk menyalakan kembali.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] w-full text-[#F5F7FA] flex flex-col lg:flex-row">
      {/* Top Quota Warning Banner (only shown if Maps quota/auth failure triggers) */}
      {quotaExceeded && (
        <div className="fixed top-0 left-0 right-0 z-50 bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Desktop / Landscape Android Auto Left Navigation Rail */}
      <aside className="hidden lg:flex flex-col items-center justify-between w-[96px] shrink-0 surface-card backdrop-blur-md border-r py-4 px-2 sticky top-0 h-[100dvh] overflow-y-auto">
        <div className="flex flex-col items-center gap-1 shrink-0">
          <div className="font-display text-sm font-bold tracking-tight text-accent whitespace-nowrap">
            MotoLink
          </div>
          <span className="font-telemetry text-xs text-slate-400">{clockText}</span>
        </div>

        <nav className="flex flex-col gap-1.5 w-full my-3" aria-label="Navigasi utama">
          {DESKTOP_NAV_ITEMS.map(({id, label, icon: Icon}) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectTab(id)}
                className={`relative w-full min-h-[54px] rounded-2xl flex flex-col items-center justify-center gap-1 transition-all ${
                  active
                    ? 'bg-accent shadow-accent'
                    : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] font-semibold whitespace-nowrap">{label}</span>
                {id === 'chat' && unreadCount > 0 && !active && (
                  <span className="absolute top-1.5 right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="w-full flex flex-col gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setVoiceModalOpen(true)}
            aria-label="Perintah suara dan WhatsApp"
            className="w-full min-h-[46px] rounded-2xl surface-elevated border text-accent hover:brightness-110 flex flex-col items-center justify-center gap-0.5 transition-all"
          >
            <Mic className="w-4 h-4" />
            <span className="text-[10px] font-semibold whitespace-nowrap">Suara</span>
          </button>
          <PWAInstallButton />
          <button
            type="button"
            onClick={handleTogglePower}
            aria-label="Matikan MotoLink"
            className="w-full min-h-[44px] rounded-2xl bg-emerald-500/15 hover:bg-rose-500/20 border border-emerald-400/35 hover:border-rose-400/40 text-emerald-300 hover:text-rose-300 flex flex-col items-center justify-center gap-0.5 transition-colors"
          >
            <Power className="w-4 h-4" />
            <span className="text-[10px] font-semibold whitespace-nowrap">Power ON</span>
          </button>
          <button
            type="button"
            onClick={() => setScreenOff(true)}
            aria-label="Aktifkan mode layar mati OLED"
            className="w-full min-h-[48px] rounded-2xl surface-elevated border text-accent flex flex-col items-center justify-center gap-0.5 transition-colors hover:brightness-110"
          >
            <Moon className="w-4 h-4" />
            <span className="text-[10px] font-semibold whitespace-nowrap">OLED</span>
          </button>
        </div>
      </aside>

      {/* Mobile Compact Top Header (iOS notch safe-area aware; hidden on Obrolan so live call fills 100% screen) */}
      {activeTab !== 'chat' && (
        <header className="lg:hidden sticky top-0 z-30 pt-[env(safe-area-inset-top,0px)] px-safe surface-card backdrop-blur-md border-b">
          <div className="h-14 px-3 flex items-center justify-between gap-2">
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
              MotoLink
            </span>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setVoiceModalOpen(true)}
                aria-label="Perintah suara dan WhatsApp"
                className="min-h-[38px] min-w-[38px] rounded-xl surface-elevated border text-accent flex items-center justify-center"
              >
                <Mic className="w-4 h-4" />
              </button>
              <PWAInstallButton compact />
              <button
                type="button"
                onClick={handleTogglePower}
                aria-label="Matikan MotoLink"
                className="min-h-[38px] px-2 rounded-xl bg-emerald-500/15 hover:bg-rose-500/20 border border-emerald-400/35 text-emerald-300 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
              >
                <Power className="w-3.5 h-3.5" />
                ON
              </button>
              <button
                type="button"
                onClick={() => setScreenOff(true)}
                aria-label="Mode layar mati"
                className="min-h-[38px] min-w-[38px] rounded-xl surface-elevated border text-accent flex items-center justify-center"
              >
                <Moon className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleSelectTab('settings')}
                aria-label="Buka Pengaturan"
                className={`min-h-[38px] min-w-[38px] rounded-xl border flex items-center justify-center transition-colors ${
                  activeTab === 'settings'
                    ? 'bg-accent border-transparent'
                    : 'surface-elevated text-slate-200 hover:text-white'
                }`}
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Main Content Area */}
      <main
        className={
          activeTab === 'chat'
            ? `flex-1 min-w-0 overflow-hidden p-0 pt-[env(safe-area-inset-top,0px)] ${
                activeTrack
                  ? 'h-[calc(100dvh-4rem-66px-env(safe-area-inset-bottom,0px))] lg:h-[calc(100dvh-66px)]'
                  : 'h-[calc(100dvh-4rem-env(safe-area-inset-bottom,0px))] lg:h-[100dvh]'
              }`
            : `flex-1 min-w-0 px-safe p-3 sm:p-5 lg:p-6 overflow-y-auto ${
                activeTrack
                  ? 'pb-[calc(10.5rem+env(safe-area-inset-bottom,0px))] lg:pb-24'
                  : 'pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] lg:pb-6'
              }`
        }
      >
        {activeTab === 'home' && (
          <CockpitHome
            clockText={clockText}
            dateText={dateText}
            gps={gps}
            settings={settings}
            activeRoute={activeRoute}
            btDevice={bt.device}
            btConnected={bt.connected}
            autoAnswer={autoAnswer}
            roomCode={profile.lastRoom}
            onlineCount={intercom.members.length}
            lastMessage={lastMessage}
            voxState={inVoiceCall ? (intercom.selfSpeaking ? 'transmitting' : 'listening') : 'off'}
            ambientPlaying={ambientPlaying}
            ambientTitle={currentAmbientPreset.title}
            activeTrackTitle={activeTrack?.title ?? null}
            onNavigate={handleSelectTab}
            onEnterScreenOff={() => setScreenOff(true)}
            onToggleAmbient={handleToggleAmbient}
            onSimulateCall={() => handleSimulateCall()}
          />
        )}

        {activeTab === 'maps' && (
          <MapsView
            gps={gps}
            activeRoute={activeRoute}
            onRouteChange={setActiveRoute}
            roomMembers={intercom.members}
            currentMemberId={intercom.memberId}
            onShareRoute={handleShareRoute}
            externalDestination={externalDestination}
            onConsumeExternalDestination={() => setExternalDestination(null)}
            speedUnit={settings.speedUnit}
            speedOffsetPercent={settings.speedOffsetPercent}
            defaultVoiceGuidance={settings.voiceGuidance}
          />
        )}

        {activeTab === 'chat' && (
          <ChatRoomView
            profile={profile}
            memberId={intercom.memberId}
            onUpdateProfile={handleUpdateProfile}
            roomCode={profile.lastRoom}
            savedRooms={savedRooms}
            onSaveRooms={handleSaveRooms}
            onChangeRoom={handleChangeRoom}
            status={intercom.status}
            members={intercom.members}
            messages={intercom.messages}
            micError={intercom.micError}
            autoReadText={chatPrefs.autoReadText}
            autoPlayVoice={chatPrefs.autoPlayVoice}
            inVoiceCall={inVoiceCall}
            voiceStreamReady={intercom.voiceStreamReady}
            micMuted={intercom.micMuted}
            deafened={intercom.deafened}
            selfSpeaking={intercom.selfSpeaking}
            voiceConnectedPeers={intercom.voiceConnectedPeers}
            callDurationSec={intercom.callDurationSec}
            audioBlocked={intercom.audioBlocked}
            audioMode={intercom.audioMode}
            micLevel={intercom.micLevel}
            remoteAudioActive={intercom.remoteAudioActive}
            txPackets={intercom.txPackets}
            rxPackets={intercom.rxPackets}
            powerOn={powerOn}
            onTogglePower={handleTogglePower}
            onUnlockAudio={() => void intercom.unlockAudio()}
            onTestSpeaker={() => void intercom.testSpeaker()}
            onToggleVoiceCall={() => {
              void intercom.unlockAudio();
              setInVoiceCall((v) => !v);
            }}
            onToggleMute={intercom.toggleMute}
            onToggleDeafen={intercom.toggleDeafen}
            onToggleAutoRead={() => handleToggleChatPref('autoReadText')}
            onToggleAutoPlayVoice={() => handleToggleChatPref('autoPlayVoice')}
            onSendText={intercom.sendText}
            onSendLocation={intercom.sendLocation}
            onOpenLocationOnMap={handleOpenLocationOnMap}
            onOpenSharedMusic={handleOpenSharedMusic}
            gps={gps}
          />
        )}

        {activeTab === 'music' && (
          <MusicView
            shortcuts={musicShortcuts}
            onSaveShortcuts={handleSaveMusicShortcuts}
            activeTrack={activeTrack}
            onPlayTrack={handlePlayTrack}
            onEnterScreenOff={() => setScreenOff(true)}
            onShareMusic={handleShareMusic}
          />
        )}

        {activeTab === 'bluetooth' && (
          <BluetoothCallView
            device={bt.device}
            connected={bt.connected}
            connecting={bt.connecting}
            audioOutputLabel={bt.audioOutputLabel}
            phoneBattery={bt.phoneBattery}
            btError={bt.error}
            webBluetoothSupported={bt.webBluetoothSupported}
            onConnectBluetooth={() => void bt.connectBluetooth()}
            onSelectAudioOutput={() => void bt.selectAudioOutput()}
            onMarkManualPaired={bt.markManualPaired}
            onDisconnectBluetooth={bt.disconnect}
            autoAnswer={autoAnswer}
            onChangeAutoAnswer={handleSaveAutoAnswer}
            contacts={contacts}
            onChangeContacts={handleSaveContacts}
            onSimulateCall={handleSimulateCall}
            roomCode={profile.lastRoom}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            settings={settings}
            profile={profile}
            liveSpeedKmh={gps.speedKmh}
            onChangeSettings={handleChangeSettings}
            onResetSettings={handleResetSettings}
            onUpdateProfile={handleUpdateProfile}
            onEnterScreenOff={() => setScreenOff(true)}
            updateAvailable={appUpdate.updateAvailable}
            updatingApp={appUpdate.updating}
            checkingUpdate={appUpdate.checking}
            updateCheckResult={appUpdate.lastCheckResult}
            onCheckUpdate={() => void appUpdate.checkForUpdate()}
            onApplyUpdate={() => void appUpdate.applyUpdate()}
          />
        )}
      </main>

      {/* Mobile Bottom Thumb-Zone Navigation Dock (64px + iPhone Home Indicator safe-area) */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 pb-[env(safe-area-inset-bottom,0px)] px-safe surface-card backdrop-blur-md border-t"
        aria-label="Navigasi bawah"
      >
        <div className="h-16 grid grid-cols-5 items-center px-1">
          {MOBILE_NAV_ITEMS.map(({id, label, icon: Icon}) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectTab(id)}
                className={`relative h-full min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-accent' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium whitespace-nowrap">{label}</span>
                {id === 'chat' && unreadCount > 0 && !active && (
                  <span className="absolute top-1.5 right-3 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Persistent In-App YouTube Music Bar */}
      {activeTrack && (
        <PersistentMusicBar
          track={activeTrack}
          hasPrev={hasPrevTrack}
          hasNext={hasNextTrack}
          onPrev={handlePrevTrack}
          onNext={handleNextTrack}
          onClose={() => setActiveTrack(null)}
          onShare={handleShareMusic}
        />
      )}

      {/* True OLED Black Screen-Off Mode Overlay */}
      <ScreenOffOverlay
        open={screenOff}
        onClose={() => setScreenOff(false)}
        clockText={clockText}
        speedKmh={gps.speedKmh}
        speedUnit={settings.speedUnit}
        speedOffsetPercent={settings.speedOffsetPercent}
        defaultPureBlack={settings.screenOffPureBlackDefault}
        musicLabel={activeTrack ? activeTrack.title : ambientPlaying ? currentAmbientPreset.title : null}
        roomCode={profile.lastRoom}
        onlineCount={intercom.members.length}
        voxState={inVoiceCall ? (intercom.selfSpeaking ? 'transmitting' : 'listening') : 'off'}
      />

      {/* Glove-Friendly Incoming & Auto-Answer Call Overlay */}
      <IncomingCallOverlay
        call={callState}
        bluetoothLabel={bt.device?.name || 'Headset Bluetooth'}
        onAnswer={handleAnswerCall}
        onEnd={handleEndCall}
        onToggleMute={() =>
          setCallState((prev) => (prev ? {...prev, muted: !prev.muted} : null))
        }
      />

      {/* Non-blocking Night Dimmer Overlay (safe on iOS Safari & Android Chrome) */}
      {dimmerOpacity > 0 && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[95] bg-black pointer-events-none transition-opacity duration-150"
          style={{opacity: dimmerOpacity}}
        />
      )}

      {/* Voice Commands & WhatsApp Action Modal */}
      <VoiceCommandModal
        open={voiceModalOpen}
        onClose={() => setVoiceModalOpen(false)}
        contacts={contacts}
        lastMessage={lastMessage}
        voiceFeedbackEnabled={settings.voiceGuidance}
        onNavigate={handleSelectTab}
        onEnterScreenOff={() => setScreenOff(true)}
        onSimulateCall={() => handleSimulateCall()}
        onPowerOff={() => {
          if (powerOn) handleTogglePower();
        }}
        onNotify={showToast}
      />

      {/* Update Available Notification Banner */}
      <AppUpdateBanner
        visible={appUpdate.showBanner}
        updating={appUpdate.updating}
        onUpdate={() => void appUpdate.applyUpdate()}
        onDismiss={appUpdate.dismissBanner}
      />

      {/* Lightweight Share Confirmation Toast */}
      {shareToast && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-[98] surface-elevated border border-accent/40 text-accent text-xs font-semibold px-5 py-3 rounded-2xl shadow-2xl whitespace-nowrap max-w-[92vw] truncate ${
            activeTrack
              ? 'bottom-[calc(9.25rem+env(safe-area-inset-bottom,0px))] lg:bottom-20'
              : 'bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] lg:bottom-6'
          }`}
        >
          {shareToast}
        </div>
      )}
    </div>
  );
}
