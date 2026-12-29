export type TabId = 'home' | 'maps' | 'chat' | 'music' | 'bluetooth' | 'settings';

export type DisplayTheme = 'dark' | 'oled' | 'night';
export type AccentColor = 'amber' | 'sky' | 'emerald' | 'rose';
export type TextScale = 'small' | 'normal' | 'large';
export type SpeedUnit = 'kmh' | 'mph';
export type SpeedoStyle = 'arc' | 'digital' | 'compact';
export type OrientationPref = 'auto' | 'portrait' | 'landscape';

export interface AppSettings {
  // Layar & tampilan
  displayTheme: DisplayTheme;
  accentColor: AccentColor;
  screenBrightness: number; // 40..100
  textScale: TextScale;
  keepScreenAwake: boolean;
  orientationPref: OrientationPref;
  screenOffPureBlackDefault: boolean;
  // Speedometer
  speedUnit: SpeedUnit;
  speedoStyle: SpeedoStyle;
  maxGaugeSpeed: 120 | 160 | 200 | 240;
  speedAlertEnabled: boolean;
  speedAlertLimit: number; // km/j threshold
  speedOffsetPercent: number; // -10..10 GPS calibration
  showGpsCoords: boolean;
  showHeading: boolean;
  // Pilihan lain
  voiceGuidance: boolean;
  hapticFeedback: boolean;
}

export interface RiderProfile {
  id: string;
  name: string;
  bike: string;
  lastRoom: string;
}

export interface SavedRoom {
  code: string;
  label: string;
}

export interface Contact {
  id: string;
  name: string;
  phone: string;
  label: string;
  favorite: boolean;
}

export interface AutoAnswerSettings {
  enabled: boolean;
  delaySeconds: 3 | 5 | 10;
  favoritesOnly: boolean;
  announceVoice: boolean;
  autoSpeakerBluetooth: boolean;
}

export interface IncomingCallState {
  id: string;
  name: string;
  phone: string;
  label: string;
  isFavorite: boolean;
  status: 'ringing' | 'active';
  countdown: number;
  elapsedSeconds: number;
  muted: boolean;
  autoAnswered: boolean;
}

export interface MusicShortcut {
  id: string;
  title: string;
  subtitle: string;
  url: string;
  youtubeId?: string;
  image?: string;
  platform: 'youtube-music' | 'youtube';
}

export interface ActiveMusicTrack {
  videoId: string;
  title: string;
  subtitle: string;
  thumbnail?: string;
  url?: string;
}

export interface YoutubeSearchResult {
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  thumbnail: string;
}

export interface RiderLiveLocation {
  lat: number;
  lng: number;
  speedKmh?: number;
  heading?: number | null;
  updatedAt: number;
}

export interface RoomMember {
  id: string;
  name: string;
  bike: string;
  speaking: boolean;
  inVoiceCall?: boolean;
  muted?: boolean;
  joinedAt: number;
  location?: RiderLiveLocation;
}

export interface SharedRoutePayload {
  destinationName: string;
  lat: number;
  lng: number;
  distanceMeters: number;
  durationMillis: number;
  travelMode: 'TWO_WHEELER' | 'DRIVING';
}

export interface SharedMusicPayload {
  title: string;
  subtitle: string;
  url?: string;
  youtubeId?: string;
  platform: 'youtube-music' | 'youtube' | 'ambient';
  ambientPresetIndex?: number;
}

export interface ChatMessage {
  id: string;
  room: string;
  senderId: string;
  senderName: string;
  senderBike?: string;
  kind: 'text' | 'voice' | 'location' | 'route' | 'music' | 'system';
  text?: string;
  audioDataUrl?: string;
  audioDurationSec?: number;
  location?: {lat: number; lng: number; label?: string};
  route?: SharedRoutePayload;
  music?: SharedMusicPayload;
  timestamp: number;
}

export interface RouteStep {
  instruction: string;
  distanceMeters: number;
  maneuver?: string;
  endLat?: number;
  endLng?: number;
}

export interface RouteSummary {
  destinationName: string;
  destinationCoords: {lat: number; lng: number};
  distanceMeters: number;
  durationMillis: number;
  travelMode: 'TWO_WHEELER' | 'DRIVING';
  steps: RouteStep[];
}

export interface SavedBluetoothDevice {
  id: string;
  name: string;
  lastConnectedAt: number;
  batteryLevel: number | null;
}

export interface GpsState {
  lat: number;
  lng: number;
  speedKmh: number;
  heading: number | null;
  accuracy: number | null;
  hasFix: boolean;
  error: string | null;
  tracking: boolean;
}
