import React from 'react';
import {
  AlertTriangle,
  Bluetooth,
  Compass,
  MessageSquare,
  Mic,
  Moon,
  Music,
  Navigation,
  PhoneIncoming,
  Search,
  Users,
} from 'lucide-react';
import type {
  AppSettings,
  AutoAnswerSettings,
  ChatMessage,
  GpsState,
  RouteSummary,
  SavedBluetoothDevice,
  TabId,
} from '../types';
import {
  ACCENT_PALETTES,
  applySpeedOffset,
  computeDisplaySpeed,
  convertSpeed,
  speedUnitLabel,
} from '../utils/speed';

interface CockpitHomeProps {
  clockText: string;
  dateText: string;
  gps: GpsState;
  settings: AppSettings;
  activeRoute: RouteSummary | null;
  btDevice: SavedBluetoothDevice | null;
  btConnected: boolean;
  autoAnswer: AutoAnswerSettings;
  roomCode: string;
  onlineCount: number;
  lastMessage: ChatMessage | null;
  voxState: 'off' | 'listening' | 'transmitting';
  ambientPlaying: boolean;
  ambientTitle: string;
  activeTrackTitle?: string | null;
  onNavigate: (tab: TabId) => void;
  onEnterScreenOff: () => void;
  onToggleAmbient: () => void;
  onSimulateCall: () => void;
}

const SPEED_ARC_RADIUS = 84;
const SPEED_ARC_CIRCUMFERENCE = 2 * Math.PI * SPEED_ARC_RADIUS;
const SPEED_ARC_SPAN = 0.72; // ~260 deg sweep like a Ducati/BMW TFT cluster
const SPEED_ARC_LENGTH = SPEED_ARC_CIRCUMFERENCE * SPEED_ARC_SPAN;

export const CockpitHome: React.FC<CockpitHomeProps> = ({
  clockText,
  dateText,
  gps,
  settings,
  activeRoute,
  btDevice,
  btConnected,
  autoAnswer,
  roomCode,
  onlineCount,
  lastMessage,
  voxState,
  ambientPlaying,
  ambientTitle,
  activeTrackTitle,
  onNavigate,
  onEnterScreenOff,
  onSimulateCall,
}) => {
  const nextStep = activeRoute?.steps?.[0];
  const accent = ACCENT_PALETTES[settings.accentColor];
  const unitText = speedUnitLabel(settings.speedUnit);

  const calibratedKmh = applySpeedOffset(gps.speedKmh, settings.speedOffsetPercent);
  const displaySpeed = computeDisplaySpeed(
    gps.speedKmh,
    settings.speedUnit,
    settings.speedOffsetPercent
  );
  const displayMax = Math.max(
    1,
    Math.round(convertSpeed(settings.maxGaugeSpeed, settings.speedUnit))
  );
  const clampedSpeed = Math.max(0, Math.min(displayMax, displaySpeed));
  const speedFraction = clampedSpeed / displayMax;
  const activeStrokeLength = SPEED_ARC_LENGTH * speedFraction;
  const isOverLimit =
    settings.speedAlertEnabled && calibratedKmh >= settings.speedAlertLimit;
  const alertDisplayLimit = Math.round(convertSpeed(settings.speedAlertLimit, settings.speedUnit));

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col gap-4 pb-6">
      {/* Primary TFT Cockpit Hero Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Speedometer Hero with Atmospheric Night Road Artwork & Customizable Gauge */}
        <section
          className={`relative lg:col-span-7 rounded-3xl overflow-hidden border surface-card min-h-[268px] flex flex-col justify-between p-5 sm:p-6 transition-colors ${
            isOverLimit ? 'border-rose-500/70' : ''
          }`}
        >
          <img
            src="/src/assets/images/cockpit_night_road_1798531726316.jpg"
            alt="Pemandangan jalan malam dari stang motor touring"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center opacity-65"
          />
          <div
            className="absolute inset-0 bg-gradient-to-r from-black/95 via-black/78 to-black/38"
            aria-hidden="true"
          />
          <div
            className="absolute inset-0 bg-gradient-to-t from-black/92 via-transparent to-black/45"
            aria-hidden="true"
          />

          {/* Top Bar Inside Hero */}
          <div className="relative z-10 flex items-start justify-between gap-3">
            <div>
              <div className="font-telemetry text-3xl sm:text-4xl font-semibold text-white tracking-tight">
                {clockText}
              </div>
              <p className="text-xs text-slate-300/90 mt-1">{dateText}</p>
            </div>
            <button
              type="button"
              onClick={onEnterScreenOff}
              className="min-h-[44px] px-3.5 sm:px-4 rounded-2xl bg-black/55 hover:bg-black/75 backdrop-blur-md border border-white/15 text-accent text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <Moon className="w-4 h-4" />
              <span className="hidden sm:inline">Layar Mati OLED</span>
              <span className="sm:hidden">OLED</span>
            </button>
          </div>

          {/* Center Speedometer Cluster (3 selectable styles) */}
          <div className="relative z-10 flex flex-wrap sm:flex-nowrap items-end justify-between gap-5 mt-4 pt-2">
            {settings.speedoStyle === 'arc' && (
              <div className="flex items-center gap-4 sm:gap-5">
                <div className="relative w-[164px] h-[164px] sm:w-[190px] sm:h-[190px] shrink-0 flex items-center justify-center">
                  <svg
                    viewBox="0 0 200 200"
                    className="w-full h-full"
                    aria-label={`Kecepatan ${displaySpeed} ${unitText}`}
                  >
                    <defs>
                      <linearGradient id="speedArcGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor={isOverLimit ? '#F43F5E' : accent.hex} />
                        <stop offset="65%" stopColor={isOverLimit ? '#FB7185' : accent.softHex} />
                        <stop offset="100%" stopColor={isOverLimit ? '#F59E0B' : accent.gradEnd} />
                      </linearGradient>
                    </defs>
                    <circle
                      cx="100"
                      cy="100"
                      r={SPEED_ARC_RADIUS}
                      fill="none"
                      stroke="rgba(255,255,255,0.12)"
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={`${SPEED_ARC_LENGTH} ${SPEED_ARC_CIRCUMFERENCE}`}
                      transform="rotate(140 100 100)"
                    />
                    <circle
                      cx="100"
                      cy="100"
                      r={SPEED_ARC_RADIUS}
                      fill="none"
                      stroke="url(#speedArcGrad)"
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={`${Math.max(4, activeStrokeLength)} ${SPEED_ARC_CIRCUMFERENCE}`}
                      transform="rotate(140 100 100)"
                      style={{transition: 'stroke-dasharray 220ms cubic-bezier(0.16, 1, 0.3, 1)'}}
                    />
                    <circle
                      cx="100"
                      cy="100"
                      r={68}
                      fill="rgba(7,8,11,0.52)"
                      stroke="rgba(255,255,255,0.06)"
                      strokeWidth="1"
                    />
                  </svg>

                  <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
                    <span
                      className={`font-telemetry text-5xl sm:text-[54px] font-bold leading-none tracking-tighter ${
                        isOverLimit ? 'text-rose-400' : 'text-white'
                      }`}
                    >
                      {displaySpeed}
                    </span>
                    <span
                      className={`font-display text-xs font-medium mt-1 ${
                        isOverLimit ? 'text-rose-300' : 'text-accent'
                      }`}
                    >
                      {unitText}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5 pb-3">
                  <p className="font-display text-sm font-semibold text-white">
                    {gps.hasFix ? 'GPS Siap Touring' : 'Mencari Sinyal GPS'}
                  </p>
                  {settings.showGpsCoords && (
                    <p className="text-xs text-slate-300/90 leading-relaxed max-w-[210px]">
                      {gps.hasFix
                        ? `Akurasi ±${gps.accuracy ?? 0} m · ${gps.lat.toFixed(4)}, ${gps.lng.toFixed(4)}`
                        : gps.error || 'Aktifkan lokasi HP agar speedometer & peta akurat.'}
                    </p>
                  )}
                  {settings.showHeading && gps.heading !== null && (
                    <div className="flex items-center gap-1.5 text-xs text-accent pt-0.5 font-telemetry">
                      <Compass className="w-3.5 h-3.5" />
                      <span>Arah {gps.heading}°</span>
                    </div>
                  )}
                  {isOverLimit && (
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-400 pt-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>Melewati batas {alertDisplayLimit} {unitText}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {settings.speedoStyle === 'digital' && (
              <div className="w-full flex flex-col gap-3 pb-1">
                <div className="flex items-baseline gap-3">
                  <span
                    className={`font-telemetry text-7xl sm:text-8xl font-bold leading-none tracking-tighter ${
                      isOverLimit ? 'text-rose-400' : 'text-white'
                    }`}
                  >
                    {displaySpeed}
                  </span>
                  <div className="flex flex-col gap-1">
                    <span className="font-display text-lg font-semibold text-accent">
                      {unitText}
                    </span>
                    <span className="font-telemetry text-xs text-slate-400">
                      Skala {displayMax}
                    </span>
                  </div>
                </div>
                <div className="w-full h-2.5 rounded-full bg-white/12 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-transform origin-left duration-200"
                    style={{
                      width: '100%',
                      transform: `scaleX(${Math.max(0.02, speedFraction)})`,
                      background: isOverLimit
                        ? '#F43F5E'
                        : `linear-gradient(90deg, ${accent.hex}, ${accent.gradEnd})`,
                    }}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                  <span>{gps.hasFix ? 'GPS Siap' : 'Mencari GPS'}</span>
                  {settings.showGpsCoords && gps.hasFix && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-telemetry">±{gps.accuracy ?? 0} m</span>
                    </>
                  )}
                  {settings.showHeading && gps.heading !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-telemetry text-accent">Arah {gps.heading}°</span>
                    </>
                  )}
                  {isOverLimit && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-rose-400 font-semibold">
                        Batas {alertDisplayLimit} {unitText}
                      </span>
                    </>
                  )}
                </div>
              </div>
            )}

            {settings.speedoStyle === 'compact' && (
              <div className="w-full flex flex-wrap items-center justify-between gap-4 py-3">
                <div className="flex items-baseline gap-2.5">
                  <span
                    className={`font-telemetry text-6xl font-bold leading-none ${
                      isOverLimit ? 'text-rose-400' : 'text-white'
                    }`}
                  >
                    {displaySpeed}
                  </span>
                  <span className="font-display text-base font-semibold text-accent">
                    {unitText}
                  </span>
                </div>
                <div className="flex flex-col items-start sm:items-end gap-1 text-xs text-slate-300">
                  <span className="font-semibold text-white">
                    {gps.hasFix ? 'GPS Siap Touring' : 'Mencari Sinyal GPS'}
                  </span>
                  {settings.showGpsCoords && gps.hasFix && (
                    <span className="font-telemetry text-slate-400">
                      {gps.lat.toFixed(4)}, {gps.lng.toFixed(4)}
                    </span>
                  )}
                  {settings.showHeading && gps.heading !== null && (
                    <span className="font-telemetry text-accent">Arah {gps.heading}°</span>
                  )}
                  {isOverLimit && (
                    <span className="text-rose-400 font-semibold">
                      Melewati {alertDisplayLimit} {unitText}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Active Navigation Card */}
        <section
          onClick={() => onNavigate('maps')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') onNavigate('maps');
          }}
          className="lg:col-span-5 surface-card hover:border-white/20 border rounded-3xl p-5 sm:p-6 flex flex-col justify-between min-h-[268px] cursor-pointer transition-colors text-left"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl surface-elevated text-accent flex items-center justify-center shrink-0">
                <Navigation className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-lg font-semibold text-white truncate">
                  {activeRoute ? activeRoute.destinationName : 'Navigasi Motor'}
                </h2>
                <p className="text-xs text-slate-400">
                  {activeRoute
                    ? `${(activeRoute.distanceMeters / 1000).toFixed(1)} km · ${Math.max(1, Math.round(activeRoute.durationMillis / 60000))} mnt`
                    : 'Cari lokasi bebas, SPBU, atau bengkel'}
                </p>
              </div>
            </div>
          </div>

          <div className="my-5 pt-5 border-t border-white/[0.07]">
            <p className="text-xs text-slate-400 mb-1.5">
              {nextStep ? 'Instruksi berikutnya' : 'Posisi Anda'}
            </p>
            <p className="font-display text-xl font-semibold text-white leading-snug line-clamp-2">
              {nextStep
                ? nextStep.instruction
                : 'Belum ada rute aktif. Ketuk untuk mulai mencari tujuan.'}
            </p>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onNavigate('maps');
            }}
            className="min-h-[50px] w-full rounded-2xl bg-accent font-display font-semibold text-sm flex items-center justify-center gap-2 transition-opacity whitespace-nowrap"
          >
            <Navigation className="w-4 h-4" />
            {activeRoute ? 'Lanjutkan Navigasi' : 'Buka Peta & Cari Tujuan'}
          </button>
        </section>
      </div>

      {/* Primary Riding Modules Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
        {/* Room Obrolan Otomatis (VOX) */}
        <section className="surface-card border hover:border-sky-400/35 rounded-3xl p-5 flex flex-col justify-between gap-4 transition-colors">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-sky-500/15 text-sky-400 flex items-center justify-center shrink-0">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-base font-semibold text-white truncate">
                {roomCode || 'Belum Ada Room'}
              </h3>
              <p className="text-xs text-slate-400 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                {roomCode ? (
                  <>
                    <span>{onlineCount} rider terhubung</span>
                    <span aria-hidden="true">·</span>
                    <span className={voxState !== 'off' ? 'text-emerald-400 font-medium' : ''}>
                      {voxState === 'transmitting'
                        ? 'Bicara'
                        : voxState === 'listening'
                          ? 'Suara Aktif'
                          : 'Siap'}
                    </span>
                  </>
                ) : (
                  <span>Buat room Anda sendiri</span>
                )}
              </p>
            </div>
          </div>

          <div className="text-xs text-slate-300 leading-relaxed min-h-[36px] line-clamp-2">
            {!roomCode ? (
              'Ruang obrolan masih kosong. Buat room baru atau gabung memakai kode teman.'
            ) : lastMessage ? (
              <>
                <span className="font-semibold text-white">{lastMessage.senderName}: </span>
                {lastMessage.kind === 'voice'
                  ? `Pesan suara (${lastMessage.audioDurationSec ?? 1} dtk)`
                  : lastMessage.kind === 'location'
                    ? lastMessage.text || 'Berbagi lokasi'
                    : lastMessage.text}
              </>
            ) : (
              'Ketuk untuk masuk dan mulai obrolan suara dua arah.'
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('chat')}
            className="min-h-[48px] w-full rounded-2xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/25 text-sky-300 font-display font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <Mic className="w-4 h-4" />
            {roomCode ? 'Masuk Intercom' : 'Buat / Gabung Room'}
          </button>
        </section>

        {/* In-App YouTube Music Card */}
        <section className="surface-card border hover:border-rose-400/35 rounded-3xl p-5 flex flex-col justify-between gap-4 transition-colors">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-rose-500/15 text-rose-400 flex items-center justify-center shrink-0">
              <Music className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-base font-semibold text-white truncate">
                Musik YouTube
              </h3>
              <p className="text-xs text-slate-400 truncate">
                {activeTrackTitle
                  ? `Diputar · ${activeTrackTitle}`
                  : ambientPlaying
                    ? `Diputar · ${ambientTitle}`
                    : 'Putar langsung di satu bar bawah'}
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed min-h-[36px]">
            Cari judul lagu dan putar langsung tanpa keluar dari MotoLink atau buka aplikasi lain.
          </p>

          <button
            type="button"
            onClick={() => onNavigate('music')}
            className="min-h-[48px] w-full rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-display font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <Search className="w-4 h-4" />
            Cari & Putar Lagu
          </button>
        </section>

        {/* Bluetooth Headset & Auto-Answer Call */}
        <section className="surface-card border hover:border-emerald-400/35 rounded-3xl p-5 flex flex-col justify-between gap-4 transition-colors">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                btConnected ? 'bg-emerald-500/15 text-emerald-400' : 'surface-elevated text-slate-300'
              }`}
            >
              <Bluetooth className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-base font-semibold text-white truncate">
                {btDevice ? btDevice.name : 'Headset Bluetooth'}
              </h3>
              <p className="text-xs text-slate-400">
                {btConnected ? 'Terhubung' : 'Belum diatur'}
                {btDevice?.batteryLevel != null ? ` · ${btDevice.batteryLevel}%` : ''}
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed min-h-[36px]">
            Angkat otomatis:{' '}
            <span className={autoAnswer.enabled ? 'text-emerald-400 font-medium' : 'text-slate-400'}>
              {autoAnswer.enabled ? `Aktif (${autoAnswer.delaySeconds}d)` : 'Nonaktif'}
            </span>
            {autoAnswer.favoritesOnly ? ' · Favorit saja' : ' · Semua nomor'}
          </p>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onNavigate('bluetooth')}
              className="min-h-[48px] rounded-2xl surface-elevated hover:brightness-110 border text-white text-xs font-semibold transition-all whitespace-nowrap"
            >
              Atur Headset
            </button>
            <button
              type="button"
              onClick={onSimulateCall}
              className="min-h-[48px] rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/20 text-emerald-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <PhoneIncoming className="w-3.5 h-3.5" />
              Uji Telp
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
