import React, {useMemo, useState} from 'react';
import {
  Gauge,
  Monitor,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  User,
  Volume2,
} from 'lucide-react';
import type {UpdateCheckResult} from '../hooks/useAppUpdate';
import type {
  AccentColor,
  AppSettings,
  DisplayTheme,
  OrientationPref,
  RiderProfile,
  SpeedoStyle,
  SpeedUnit,
  TextScale,
} from '../types';
import {
  ACCENT_PALETTES,
  computeDisplaySpeed,
  convertSpeed,
  speedUnitLabel,
  triggerHaptic,
} from '../utils/speed';
import {PWAInstallButton} from './PWAInstallButton';

interface SettingsViewProps {
  settings: AppSettings;
  profile: RiderProfile;
  liveSpeedKmh: number;
  onChangeSettings: (next: AppSettings) => void;
  onResetSettings: () => void;
  onUpdateProfile: (next: RiderProfile) => void;
  onEnterScreenOff: () => void;
  updateAvailable?: boolean;
  updatingApp?: boolean;
  checkingUpdate?: boolean;
  updateCheckResult?: UpdateCheckResult;
  onCheckUpdate?: () => void;
  onApplyUpdate?: () => void;
}

const THEME_OPTIONS: Array<{id: DisplayTheme; label: string; desc: string; swatch: string}> = [
  {id: 'dark', label: 'Gelap', desc: 'Kokpit standar', swatch: 'bg-[#07080B] border-white/25'},
  {id: 'oled', label: 'OLED Hitam', desc: 'Hemat baterai', swatch: 'bg-black border-white/35'},
  {id: 'night', label: 'Malam Redup', desc: 'Anti silau', swatch: 'bg-[#1C0B0E] border-rose-400/40'},
];

const ACCENT_OPTIONS: AccentColor[] = ['amber', 'sky', 'emerald', 'rose'];

const TEXT_SCALES: Array<{id: TextScale; label: string}> = [
  {id: 'small', label: 'Ringkas'},
  {id: 'normal', label: 'Normal'},
  {id: 'large', label: 'Besar'},
];

const ORIENTATION_OPTIONS: Array<{id: OrientationPref; label: string}> = [
  {id: 'auto', label: 'Otomatis'},
  {id: 'portrait', label: 'Potret'},
  {id: 'landscape', label: 'Lanskap'},
];

const SPEED_STYLES: Array<{id: SpeedoStyle; label: string}> = [
  {id: 'arc', label: 'Busur TFT'},
  {id: 'digital', label: 'Digital Besar'},
  {id: 'compact', label: 'Minimal'},
];

const SPEED_UNITS: Array<{id: SpeedUnit; label: string}> = [
  {id: 'kmh', label: 'km/j'},
  {id: 'mph', label: 'mph'},
];

const MAX_SPEEDS: Array<120 | 160 | 200 | 240> = [120, 160, 200, 240];

function ToggleRow({
  label,
  desc,
  checked,
  onToggle,
}: {
  label: string;
  desc: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5 border-t border-white/[0.06] first:border-t-0 first:pt-0">
      <div className="min-w-0">
        <p className="text-sm font-medium text-white">{label}</p>
        <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{desc}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onToggle}
        className={`relative w-12 h-7 rounded-full shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
          checked ? 'bg-accent' : 'bg-white/15'
        }`}
      >
        <span
          className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  profile,
  liveSpeedKmh,
  onChangeSettings,
  onResetSettings,
  onUpdateProfile,
  onEnterScreenOff,
  updateAvailable = false,
  updatingApp = false,
  checkingUpdate = false,
  updateCheckResult = 'idle',
  onCheckUpdate,
  onApplyUpdate,
}) => {
  const [nameInput, setNameInput] = useState(profile.name);
  const [bikeInput, setBikeInput] = useState(profile.bike);
  const [profileSaved, setProfileSaved] = useState(false);

  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    triggerHaptic(settings.hapticFeedback, 10);
    onChangeSettings({...settings, [key]: value});
  };

  const accent = ACCENT_PALETTES[settings.accentColor];
  const unitText = speedUnitLabel(settings.speedUnit);
  const previewRawKmh = liveSpeedKmh > 0 ? liveSpeedKmh : 64;
  const previewSpeed = computeDisplaySpeed(
    previewRawKmh,
    settings.speedUnit,
    settings.speedOffsetPercent
  );
  const previewMax = Math.round(convertSpeed(settings.maxGaugeSpeed, settings.speedUnit));
  const alertDisplay = Math.round(convertSpeed(settings.speedAlertLimit, settings.speedUnit));

  const deviceInfo = useMemo(() => {
    if (typeof navigator === 'undefined') {
      return {platform: 'Browser', standalone: false, wakeLock: false, geo: false, vibrate: false};
    }
    const ua = navigator.userAgent.toLowerCase();
    const isIOS = /iphone|ipad|ipod/.test(ua);
    const isAndroid = /android/.test(ua);
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as unknown as {standalone?: boolean}).standalone === true;
    return {
      platform: isIOS ? 'iOS (iPhone/iPad)' : isAndroid ? 'Android' : 'Desktop',
      standalone,
      wakeLock: 'wakeLock' in navigator,
      geo: 'geolocation' in navigator,
      vibrate: typeof navigator.vibrate === 'function',
    };
  }, []);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const nextName = nameInput.trim().slice(0, 32) || 'Rider Moto';
    const nextBike = bikeInput.trim().slice(0, 32) || 'Motor';
    triggerHaptic(settings.hapticFeedback, 16);
    onUpdateProfile({...profile, name: nextName, bike: nextBike});
    setProfileSaved(true);
    window.setTimeout(() => setProfileSaved(false), 1800);
  };

  const handleOrientationChange = (pref: OrientationPref) => {
    update('orientationPref', pref);
    // Attempt screen orientation lock gracefully (supported on Android PWA fullscreen; ignored on iOS Safari)
    try {
      const orient = screen.orientation as ScreenOrientation & {
        lock?: (o: string) => Promise<void>;
        unlock?: () => void;
      };
      if (!orient) return;
      if (pref === 'auto') {
        orient.unlock?.();
      } else if (typeof orient.lock === 'function') {
        void orient.lock(pref).catch(() => {});
      }
    } catch {
      // iOS Safari does not expose screen.orientation.lock
    }
  };

  const arcRadius = 42;
  const arcCirc = 2 * Math.PI * arcRadius;
  const arcLen = arcCirc * 0.72;
  const arcFrac = Math.max(0, Math.min(1, previewSpeed / Math.max(1, previewMax)));

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col gap-5 pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Pengaturan
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Atur tampilan layar, gaya speedometer, kalibrasi GPS, dan kenyamanan Android atau iOS.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic(settings.hapticFeedback, 16);
            onResetSettings();
          }}
          className="min-h-[44px] px-4 rounded-2xl surface-elevated border text-xs font-semibold text-slate-200 hover:text-white flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
        >
          <RotateCcw className="w-4 h-4" />
          Reset Bawaan
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Column 1: Display & Screen */}
        <section className="lg:col-span-6 surface-card border rounded-3xl p-5 sm:p-6 flex flex-col gap-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl surface-elevated flex items-center justify-center text-accent shrink-0">
                <Monitor className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-white">Layar & Tampilan</h2>
                <p className="text-xs text-slate-400">Tema, aksen warna, kecerahan, dan skala teks</p>
              </div>
            </div>
          </div>

          {/* Theme Selector */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-300">Tema Layar</span>
            <div className="grid grid-cols-3 gap-2">
              {THEME_OPTIONS.map((opt) => {
                const active = settings.displayTheme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => update('displayTheme', opt.id)}
                    className={`min-h-[68px] p-3 rounded-2xl border text-left flex flex-col justify-between transition-colors ${
                      active
                        ? 'border-accent surface-elevated'
                        : 'border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.05]'
                    }`}
                  >
                    <span className={`w-5 h-5 rounded-full border ${opt.swatch}`} />
                    <div className="mt-2">
                      <p className="text-xs font-semibold text-white whitespace-nowrap">{opt.label}</p>
                      <p className="text-[11px] text-slate-400 truncate">{opt.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Accent Color */}
          <div className="space-y-2 pt-4 border-t border-white/[0.06]">
            <span className="text-xs font-medium text-slate-300">Warna Aksen</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {ACCENT_OPTIONS.map((id) => {
                const pal = ACCENT_PALETTES[id];
                const active = settings.accentColor === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => update('accentColor', id)}
                    className={`min-h-[44px] px-3 rounded-2xl border flex items-center gap-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                      active
                        ? 'border-white/50 surface-elevated text-white'
                        : 'border-white/[0.08] bg-white/[0.02] text-slate-300 hover:bg-white/[0.05]'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{backgroundColor: pal.hex}}
                    />
                    <span>{pal.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Screen Brightness Dimmer */}
          <div className="space-y-2.5 pt-4 border-t border-white/[0.06]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300">Kecerahan Malam (Dimmer)</span>
              <span className="font-telemetry font-semibold text-accent">
                {settings.screenBrightness}%
              </span>
            </div>
            <input
              type="range"
              min={40}
              max={100}
              step={5}
              value={settings.screenBrightness}
              onChange={(e) => update('screenBrightness', Number(e.target.value))}
              aria-label="Kecerahan layar aplikasi"
              className="w-full cockpit-slider"
            />
            <p className="text-[11px] text-slate-400">
              Mengurangi silau layar di malam hari pada Android maupun iOS tanpa mengubah pengaturan sistem.
            </p>
          </div>

          {/* Text Scale & Orientation */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-white/[0.06]">
            <div className="space-y-2">
              <span className="text-xs font-medium text-slate-300">Ukuran Teks</span>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl surface-elevated">
                {TEXT_SCALES.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => update('textScale', opt.id)}
                    className={`min-h-[40px] rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                      settings.textScale === opt.id
                        ? 'bg-accent'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-medium text-slate-300">Orientasi Layar</span>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl surface-elevated">
                {ORIENTATION_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleOrientationChange(opt.id)}
                    className={`min-h-[40px] rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                      settings.orientationPref === opt.id
                        ? 'bg-accent'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Display toggles */}
          <div className="pt-2 border-t border-white/[0.06]">
            <ToggleRow
              label="Jaga Layar Tetap Menyala"
              desc="Cegah layar HP mati otomatis selama berkendara (Wake Lock)."
              checked={settings.keepScreenAwake}
              onToggle={() => update('keepScreenAwake', !settings.keepScreenAwake)}
            />
            <ToggleRow
              label="Default Hitam Total di Layar Mati"
              desc="Sembunyikan jam redup saat mode Layar Mati OLED diaktifkan."
              checked={settings.screenOffPureBlackDefault}
              onToggle={() => update('screenOffPureBlackDefault', !settings.screenOffPureBlackDefault)}
            />
          </div>

          <button
            type="button"
            onClick={onEnterScreenOff}
            className="min-h-[46px] w-full rounded-2xl surface-elevated border text-xs font-semibold text-accent hover:text-white transition-colors"
          >
            Uji Mode Layar Mati OLED
          </button>
        </section>

        {/* Column 2: Speedometer */}
        <section className="lg:col-span-6 surface-card border rounded-3xl p-5 sm:p-6 flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl surface-elevated flex items-center justify-center text-accent shrink-0">
              <Gauge className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-white">Speedometer</h2>
              <p className="text-xs text-slate-400">Gaya tampilan, satuan, batas peringatan, & kalibrasi</p>
            </div>
          </div>

          {/* Live Speedometer Preview */}
          <div className="rounded-2xl bg-black/35 px-4 py-5 flex items-center justify-between gap-4 border border-white/[0.06]">
            <div className="min-w-0">
              <p className="text-xs text-slate-400">Pratinjau langsung</p>
              <p className="font-display text-sm font-semibold text-white mt-0.5">
                {SPEED_STYLES.find((s) => s.id === settings.speedoStyle)?.label} · Skala {previewMax}{' '}
                {unitText}
              </p>
              {settings.speedOffsetPercent !== 0 && (
                <p className="text-[11px] text-accent font-telemetry mt-1">
                  Kalibrasi {settings.speedOffsetPercent > 0 ? '+' : ''}
                  {settings.speedOffsetPercent}%
                </p>
              )}
            </div>

            {settings.speedoStyle === 'arc' && (
              <div className="relative w-[108px] h-[108px] shrink-0 flex items-center justify-center">
                <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
                  <circle
                    cx="50"
                    cy="50"
                    r={arcRadius}
                    fill="none"
                    stroke="rgba(255,255,255,0.12)"
                    strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={`${arcLen} ${arcCirc}`}
                    transform="rotate(140 50 50)"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r={arcRadius}
                    fill="none"
                    stroke={accent.hex}
                    strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={`${Math.max(3, arcLen * arcFrac)} ${arcCirc}`}
                    transform="rotate(140 50 50)"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-telemetry text-3xl font-bold text-white leading-none">
                    {previewSpeed}
                  </span>
                  <span className="text-[10px] font-medium text-accent mt-1">{unitText}</span>
                </div>
              </div>
            )}

            {settings.speedoStyle === 'digital' && (
              <div className="flex items-baseline gap-1.5 shrink-0">
                <span className="font-telemetry text-5xl font-bold text-white leading-none">
                  {previewSpeed}
                </span>
                <span className="text-xs font-semibold text-accent">{unitText}</span>
              </div>
            )}

            {settings.speedoStyle === 'compact' && (
              <div className="flex items-center gap-3 shrink-0">
                <div className="w-20 h-2.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.round(arcFrac * 100)}%`,
                      backgroundColor: accent.hex,
                    }}
                  />
                </div>
                <span className="font-telemetry text-2xl font-bold text-white leading-none">
                  {previewSpeed}{' '}
                  <span className="text-xs font-normal text-accent">{unitText}</span>
                </span>
              </div>
            )}
          </div>

          {/* Style & Unit */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <span className="text-xs font-medium text-slate-300">Model Speedometer</span>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl surface-elevated">
                {SPEED_STYLES.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => update('speedoStyle', opt.id)}
                    className={`min-h-[42px] px-1.5 rounded-xl text-[11px] font-semibold whitespace-nowrap transition-colors ${
                      settings.speedoStyle === opt.id
                        ? 'bg-accent'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-medium text-slate-300">Satuan Kecepatan</span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl surface-elevated">
                {SPEED_UNITS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => update('speedUnit', opt.id)}
                    className={`min-h-[42px] rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                      settings.speedUnit === opt.id
                        ? 'bg-accent'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Max Scale */}
          <div className="space-y-2 pt-4 border-t border-white/[0.06]">
            <span className="text-xs font-medium text-slate-300">Skala Maksimum Busur</span>
            <div className="grid grid-cols-4 gap-1.5 p-1 rounded-2xl surface-elevated">
              {MAX_SPEEDS.map((val) => {
                const labelVal = Math.round(convertSpeed(val, settings.speedUnit));
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => update('maxGaugeSpeed', val)}
                    className={`min-h-[42px] rounded-xl font-telemetry text-xs font-semibold whitespace-nowrap transition-colors ${
                      settings.maxGaugeSpeed === val
                        ? 'bg-accent'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {labelVal} {unitText}
                  </button>
                );
              })}
            </div>
          </div>

          {/* GPS Calibration Offset */}
          <div className="space-y-2.5 pt-4 border-t border-white/[0.06]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300">Kalibrasi Speedometer GPS</span>
              <span className="font-telemetry font-semibold text-accent">
                {settings.speedOffsetPercent > 0 ? '+' : ''}
                {settings.speedOffsetPercent}%
              </span>
            </div>
            <input
              type="range"
              min={-10}
              max={10}
              step={1}
              value={settings.speedOffsetPercent}
              onChange={(e) => update('speedOffsetPercent', Number(e.target.value))}
              aria-label="Kalibrasi persentase kecepatan GPS"
              className="w-full cockpit-slider"
            />
            <p className="text-[11px] text-slate-400">
              Sesuaikan jika pembacaan GPS berbeda dengan panel spedometer asli motor Anda.
            </p>
          </div>

          {/* Speed Limit Alert */}
          <div className="pt-2 border-t border-white/[0.06]">
            <ToggleRow
              label="Peringatan Batas Kecepatan"
              desc={`Beri tanda merah & suara saat melewati ${alertDisplay} ${unitText}.`}
              checked={settings.speedAlertEnabled}
              onToggle={() => update('speedAlertEnabled', !settings.speedAlertEnabled)}
            />
            {settings.speedAlertEnabled && (
              <div className="pt-1 pb-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Batas kecepatan</span>
                  <span className="font-telemetry font-semibold text-rose-400">
                    {alertDisplay} {unitText}
                  </span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={160}
                  step={5}
                  value={settings.speedAlertLimit}
                  onChange={(e) => update('speedAlertLimit', Number(e.target.value))}
                  aria-label="Batas peringatan kecepatan"
                  className="w-full cockpit-slider"
                />
              </div>
            )}
            <ToggleRow
              label="Tampilkan Koordinat GPS"
              desc="Munculkan latitude & longitude di sebelah speedometer."
              checked={settings.showGpsCoords}
              onToggle={() => update('showGpsCoords', !settings.showGpsCoords)}
            />
            <ToggleRow
              label="Tampilkan Arah Kompas"
              desc="Munculkan derajat arah hadap motor saat bergerak."
              checked={settings.showHeading}
              onToggle={() => update('showHeading', !settings.showHeading)}
            />
          </div>
        </section>

        {/* Row 2: Profile & Other Options */}
        <section className="lg:col-span-6 surface-card border rounded-3xl p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl surface-elevated flex items-center justify-center text-accent shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-white">Profil Pengendara</h2>
              <p className="text-xs text-slate-400">Tampil di ruang obrolan dan peta grup</p>
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-300">Nama Panggilan</span>
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                maxLength={32}
                placeholder="Rider Moto"
                className="min-h-[46px] px-4 rounded-2xl surface-elevated border text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-accent"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-300">Motor</span>
              <input
                type="text"
                value={bikeInput}
                onChange={(e) => setBikeInput(e.target.value)}
                maxLength={32}
                placeholder="PCX / NMAX / CBR"
                className="min-h-[46px] px-4 rounded-2xl surface-elevated border text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-accent"
              />
            </label>
            <button
              type="submit"
              className="sm:col-span-2 min-h-[46px] rounded-2xl bg-accent font-display text-sm font-semibold transition-opacity"
            >
              {profileSaved ? 'Profil Tersimpan' : 'Simpan Profil'}
            </button>
          </form>

          <div className="pt-3 border-t border-white/[0.06]">
            <div className="flex items-center gap-2 mb-3 text-slate-300">
              <SlidersHorizontal className="w-4 h-4 text-accent" />
              <span className="text-xs font-semibold">Pilihan Lainnya</span>
            </div>
            <ToggleRow
              label="Panduan Suara Bahasa Indonesia"
              desc="Bacakan arah navigasi belok-demi-belok dan peringatan kecepatan."
              checked={settings.voiceGuidance}
              onToggle={() => update('voiceGuidance', !settings.voiceGuidance)}
            />
            <ToggleRow
              label="Getar Sentuh (Haptic Android)"
              desc="Getar singkat saat menekan tombol utama di Android yang mendukung."
              checked={settings.hapticFeedback}
              onToggle={() => update('hapticFeedback', !settings.hapticFeedback)}
            />
          </div>
        </section>

        {/* Android & iOS Device Compatibility */}
        <section className="lg:col-span-6 surface-card border rounded-3xl p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl surface-elevated flex items-center justify-center text-accent shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Dukungan Android & iOS
              </h2>
              <p className="text-xs text-slate-400">
                {deviceInfo.platform} · {deviceInfo.standalone ? 'Aplikasi Terinstal' : 'Mode Browser'}
              </p>
            </div>
          </div>

          <div className="divide-y divide-white/[0.06] text-xs">
            <div className="flex items-center justify-between py-2.5 gap-3">
              <span className="text-slate-300">Sensor GPS Speedometer</span>
              <span className={deviceInfo.geo ? 'text-emerald-400 font-semibold' : 'text-rose-400'}>
                {deviceInfo.geo ? 'Didukung' : 'Tidak tersedia'}
              </span>
            </div>
            <div className="flex items-center justify-between py-2.5 gap-3">
              <span className="text-slate-300">Jaga Layar Menyala (Wake Lock)</span>
              <span className={deviceInfo.wakeLock ? 'text-emerald-400 font-semibold' : 'text-amber-300'}>
                {deviceInfo.wakeLock ? 'Didukung' : 'Terbatas'}
              </span>
            </div>
            <div className="flex items-center justify-between py-2.5 gap-3">
              <span className="text-slate-300">Getar Sentuh (Haptic)</span>
              <span className={deviceInfo.vibrate ? 'text-emerald-400 font-semibold' : 'text-slate-400'}>
                {deviceInfo.vibrate ? 'Android siap' : 'Tidak aktif di iOS'}
              </span>
            </div>
          </div>

          <div className="rounded-2xl surface-elevated p-4 space-y-2 text-xs text-slate-300 leading-relaxed">
            <p className="font-semibold text-white flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-accent" />
              Tips Optimal di Android & iPhone
            </p>
            <p>
              <strong>Android:</strong> Pasang MotoLink ke layar utama, atur baterai ke{' '}
              <em>Tidak Dibatasi</em>, dan aktifkan izin Lokasi & Mikrofon agar suara latar stabil.
            </p>
            <p>
              <strong>iOS (iPhone):</strong> Buka lewat Safari lalu pilih{' '}
              <em>Bagikan → Tambahkan ke Layar Utama</em>. Pastikan tombol mute samping tidak aktif
              saat menggunakan panduan suara.
            </p>
          </div>

          <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white">Pembaruan Aplikasi</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {updatingApp
                  ? 'Memasang versi terbaru...'
                  : updateAvailable
                    ? 'Versi terbaru tersedia untuk dipasang.'
                    : checkingUpdate
                      ? 'Memeriksa pembaruan...'
                      : updateCheckResult === 'up-to-date'
                        ? 'Aplikasi sudah versi terbaru.'
                        : updateCheckResult === 'offline'
                          ? 'Sedang offline, tidak bisa memeriksa.'
                          : 'Cek otomatis saat aplikasi dibuka.'}
              </p>
            </div>
            {updateAvailable ? (
              <button
                type="button"
                disabled={updatingApp}
                onClick={onApplyUpdate}
                className="min-h-[42px] px-4 rounded-xl bg-accent text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-70"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${updatingApp ? 'animate-spin' : ''}`} />
                {updatingApp ? 'Memuat...' : 'Perbarui Sekarang'}
              </button>
            ) : (
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={onCheckUpdate}
                className="min-h-[42px] px-4 rounded-xl surface-elevated border text-xs font-semibold text-slate-200 hover:text-white flex items-center gap-1.5 whitespace-nowrap disabled:opacity-70"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
                {checkingUpdate ? 'Memeriksa...' : 'Periksa Update'}
              </button>
            )}
          </div>

          <div className="pt-1">
            <PWAInstallButton />
          </div>
        </section>
      </div>
    </div>
  );
};
