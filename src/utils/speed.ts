import type {AccentColor, SpeedUnit} from '../types';

const KMH_TO_MPH = 0.621371;

export function applySpeedOffset(speedKmh: number, offsetPercent = 0): number {
  const safe = Number.isFinite(speedKmh) ? Math.max(0, speedKmh) : 0;
  const clampedOffset = Math.max(-10, Math.min(10, offsetPercent));
  const adjusted = safe * (1 + clampedOffset / 100);
  return Math.max(0, adjusted);
}

export function convertSpeed(speedKmh: number, unit: SpeedUnit): number {
  return unit === 'mph' ? speedKmh * KMH_TO_MPH : speedKmh;
}

export function computeDisplaySpeed(
  speedKmh: number,
  unit: SpeedUnit,
  offsetPercent = 0
): number {
  return Math.round(convertSpeed(applySpeedOffset(speedKmh, offsetPercent), unit));
}

export function speedUnitLabel(unit: SpeedUnit): string {
  return unit === 'mph' ? 'mph' : 'km/j';
}

export interface AccentPalette {
  id: AccentColor;
  label: string;
  hex: string;
  softHex: string;
  glow: string;
  gradEnd: string;
}

export const ACCENT_PALETTES: Record<AccentColor, AccentPalette> = {
  amber: {
    id: 'amber',
    label: 'Amber',
    hex: '#F59E0B',
    softHex: '#FBBF24',
    glow: 'rgba(245, 158, 11, 0.28)',
    gradEnd: '#FB7185',
  },
  sky: {
    id: 'sky',
    label: 'Biru Langit',
    hex: '#38BDF8',
    softHex: '#7DD3FC',
    glow: 'rgba(56, 189, 248, 0.28)',
    gradEnd: '#34D399',
  },
  emerald: {
    id: 'emerald',
    label: 'Emerald',
    hex: '#10B981',
    softHex: '#34D399',
    glow: 'rgba(16, 185, 129, 0.28)',
    gradEnd: '#FBBF24',
  },
  rose: {
    id: 'rose',
    label: 'Merah Sport',
    hex: '#F43F5E',
    softHex: '#FB7185',
    glow: 'rgba(244, 63, 94, 0.28)',
    gradEnd: '#F59E0B',
  },
};

export function triggerHaptic(enabled: boolean, ms = 12) {
  if (!enabled) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // Gracefully ignored on iOS Safari and unsupported browsers
  }
}
