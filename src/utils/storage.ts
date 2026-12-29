import type {
  AppSettings,
  AutoAnswerSettings,
  Contact,
  MusicShortcut,
  RiderProfile,
  SavedBluetoothDevice,
  SavedRoom,
} from '../types';

const KEYS = {
  profile: 'motolink_profile_v1',
  contacts: 'motolink_contacts_v1',
  autoAnswer: 'motolink_auto_answer_v1',
  musicShortcuts: 'motolink_music_shortcuts_v1',
  bluetoothDevice: 'motolink_bt_device_v1',
  autoReadChat: 'motolink_auto_read_chat_v1',
  autoPlayVoice: 'motolink_auto_play_voice_v1',
  voxSensitivity: 'motolink_vox_sensitivity_v1',
  savedRooms: 'motolink_saved_rooms_v2',
  appSettings: 'motolink_settings_v1',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export const DEFAULT_CONTACTS: Contact[] = [
  {id: 'c1', name: 'Istri / Keluarga', phone: '081200001111', label: 'Keluarga', favorite: true},
  {id: 'c2', name: 'Raka (Lead Touring)', phone: '081200002222', label: 'Grup Motor', favorite: true},
  {id: 'c3', name: 'Bengkel Langganan', phone: '081200003333', label: 'Darurat', favorite: false},
];

export const DEFAULT_AUTO_ANSWER: AutoAnswerSettings = {
  enabled: true,
  delaySeconds: 5,
  favoritesOnly: false,
  announceVoice: true,
  autoSpeakerBluetooth: true,
};

export const DEFAULT_MUSIC_SHORTCUTS: MusicShortcut[] = [
  {
    id: 'm1',
    title: 'Night Ride Hits',
    subtitle: 'Playlist YouTube Music · Jalan Malam',
    url: 'https://music.youtube.com/search?q=lagu+santai+malam+berkendara+indonesia',
    image: '/src/assets/images/music_night_ride_1798524237114.jpg',
    platform: 'youtube-music',
  },
  {
    id: 'm2',
    title: 'Sunmori & Touring Pagi',
    subtitle: 'Playlist YouTube · Lagu Semangat',
    url: 'https://www.youtube.com/results?search_query=lagu+touring+motor+pagi+playlist',
    image: '/src/assets/images/music_morning_touring_1798524239076.jpg',
    platform: 'youtube',
  },
  {
    id: 'm3',
    title: 'Kopdar & Akustik Santai',
    subtitle: 'Playlist YouTube Music · Kopi Sore',
    url: 'https://music.youtube.com/search?q=akustik+indonesia+santai',
    image: '/src/assets/images/music_coffee_pitstop_1798524238455.jpg',
    platform: 'youtube-music',
  },
];

const LEGACY_DEFAULT_ROOMS = new Set(['TOURING-01', 'SUNMORI-JKT', 'KOPDAR-BDG']);

export function loadRiderProfile(): RiderProfile {
  const existing = readJson<RiderProfile | null>(KEYS.profile, null);
  const hasV2Rooms = (() => {
    try {
      return localStorage.getItem(KEYS.savedRooms) !== null;
    } catch {
      return false;
    }
  })();

  if (existing && existing.id) {
    if (!hasV2Rooms && LEGACY_DEFAULT_ROOMS.has(existing.lastRoom)) {
      const migrated = {...existing, lastRoom: ''};
      writeJson(KEYS.profile, migrated);
      return migrated;
    }
    return existing;
  }
  const created: RiderProfile = {
    id: `rider_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: 'Rider Moto',
    bike: 'Matic / Sport',
    lastRoom: '',
  };
  writeJson(KEYS.profile, created);
  return created;
}

export function saveRiderProfile(profile: RiderProfile) {
  writeJson(KEYS.profile, profile);
}

/** Unique member ID per browser tab so two tabs on the same device never overwrite each other. */
export function getSessionMemberId(baseId: string): string {
  const key = 'motolink_tab_member_id_v1';
  try {
    const existing = sessionStorage.getItem(key);
    if (existing && existing.length >= 6) return existing;
    const created = `${baseId}_${Math.random().toString(36).slice(2, 6)}`.slice(0, 48);
    sessionStorage.setItem(key, created);
    return created;
  } catch {
    return `${baseId}_${Math.random().toString(36).slice(2, 6)}`.slice(0, 48);
  }
}

export function loadContacts(): Contact[] {
  return readJson<Contact[]>(KEYS.contacts, DEFAULT_CONTACTS);
}

export function saveContacts(contacts: Contact[]) {
  writeJson(KEYS.contacts, contacts);
}

export function loadAutoAnswerSettings(): AutoAnswerSettings {
  return readJson<AutoAnswerSettings>(KEYS.autoAnswer, DEFAULT_AUTO_ANSWER);
}

export function saveAutoAnswerSettings(settings: AutoAnswerSettings) {
  writeJson(KEYS.autoAnswer, settings);
}

export function loadMusicShortcuts(): MusicShortcut[] {
  return readJson<MusicShortcut[]>(KEYS.musicShortcuts, DEFAULT_MUSIC_SHORTCUTS);
}

export function saveMusicShortcuts(shortcuts: MusicShortcut[]) {
  writeJson(KEYS.musicShortcuts, shortcuts);
}

export function loadSavedBluetoothDevice(): SavedBluetoothDevice | null {
  return readJson<SavedBluetoothDevice | null>(KEYS.bluetoothDevice, null);
}

export function saveSavedBluetoothDevice(device: SavedBluetoothDevice | null) {
  writeJson(KEYS.bluetoothDevice, device);
}

export type VoxSensitivity = 'rendah' | 'sedang' | 'tinggi';

export function loadChatPrefs(): {
  autoReadText: boolean;
  autoPlayVoice: boolean;
  voxSensitivity: VoxSensitivity;
} {
  return {
    autoReadText: readJson<boolean>(KEYS.autoReadChat, true),
    autoPlayVoice: readJson<boolean>(KEYS.autoPlayVoice, true),
    voxSensitivity: readJson<VoxSensitivity>(KEYS.voxSensitivity, 'sedang'),
  };
}

export const DEFAULT_ROOMS: SavedRoom[] = [];

export function loadSavedRooms(): SavedRoom[] {
  const list = readJson<SavedRoom[]>(KEYS.savedRooms, DEFAULT_ROOMS);
  if (!Array.isArray(list)) return DEFAULT_ROOMS;
  return list;
}

export function saveSavedRooms(rooms: SavedRoom[]) {
  writeJson(KEYS.savedRooms, rooms);
}

export function saveChatPrefs(prefs: {
  autoReadText: boolean;
  autoPlayVoice: boolean;
  voxSensitivity: VoxSensitivity;
}) {
  writeJson(KEYS.autoReadChat, prefs.autoReadText);
  writeJson(KEYS.autoPlayVoice, prefs.autoPlayVoice);
  writeJson(KEYS.voxSensitivity, prefs.voxSensitivity);
}

export const DEFAULT_SETTINGS: AppSettings = {
  displayTheme: 'dark',
  accentColor: 'amber',
  screenBrightness: 100,
  textScale: 'normal',
  keepScreenAwake: true,
  orientationPref: 'auto',
  screenOffPureBlackDefault: false,
  speedUnit: 'kmh',
  speedoStyle: 'arc',
  maxGaugeSpeed: 160,
  speedAlertEnabled: false,
  speedAlertLimit: 80,
  speedOffsetPercent: 0,
  showGpsCoords: true,
  showHeading: true,
  voiceGuidance: true,
  hapticFeedback: true,
};

export function loadAppSettings(): AppSettings {
  const saved = readJson<Partial<AppSettings> | null>(KEYS.appSettings, null);
  if (!saved || typeof saved !== 'object') return {...DEFAULT_SETTINGS};
  const merged: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...saved,
  };
  // Clamp numeric settings to safe bounds
  merged.screenBrightness = Math.max(40, Math.min(100, Number(merged.screenBrightness) || 100));
  merged.speedAlertLimit = Math.max(30, Math.min(180, Number(merged.speedAlertLimit) || 80));
  merged.speedOffsetPercent = Math.max(-10, Math.min(10, Number(merged.speedOffsetPercent) || 0));
  if (![120, 160, 200, 240].includes(merged.maxGaugeSpeed)) {
    merged.maxGaugeSpeed = 160;
  }
  return merged;
}

export function saveAppSettings(settings: AppSettings) {
  writeJson(KEYS.appSettings, settings);
}
