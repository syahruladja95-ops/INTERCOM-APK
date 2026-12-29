import React, {useEffect, useRef, useState} from 'react';
import {Moon, Sun, Volume2} from 'lucide-react';

import type {SpeedUnit} from '../types';
import {computeDisplaySpeed, speedUnitLabel} from '../utils/speed';

interface ScreenOffOverlayProps {
  open: boolean;
  onClose: () => void;
  clockText: string;
  speedKmh: number;
  speedUnit?: SpeedUnit;
  speedOffsetPercent?: number;
  defaultPureBlack?: boolean;
  musicLabel: string | null;
  roomCode: string;
  onlineCount: number;
  voxState: 'off' | 'listening' | 'transmitting';
}

export const ScreenOffOverlay: React.FC<ScreenOffOverlayProps> = ({
  open,
  onClose,
  clockText,
  speedKmh,
  speedUnit = 'kmh',
  speedOffsetPercent = 0,
  defaultPureBlack = false,
  musicLabel,
  roomCode,
  onlineCount,
  voxState,
}) => {
  const [pureBlack, setPureBlack] = useState(defaultPureBlack);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [holding, setHolding] = useState(false);
  const lastTapRef = useRef<number>(0);
  const holdTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (open) {
      setPureBlack(defaultPureBlack);
    }
  }, [open, defaultPureBlack]);

  useEffect(() => {
    if (!open) return;

    let wakeLock: WakeLockSentinel | null = null;
    const requestLock = async () => {
      try {
        if ('wakeLock' in navigator && navigator.wakeLock) {
          wakeLock = await navigator.wakeLock.request('screen');
          setWakeLockActive(true);
          wakeLock.addEventListener('release', () => {
            setWakeLockActive(false);
          });
        }
      } catch {
        setWakeLockActive(false);
      }
    };

    void requestLock();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && open) {
        void requestLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (wakeLock) {
        void wakeLock.release().catch(() => {});
      }
      if (holdTimerRef.current) {
        window.clearTimeout(holdTimerRef.current);
      }
    };
  }, [open]);

  if (!open) return null;

  const handleTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 340) {
      onClose();
    } else {
      lastTapRef.current = now;
    }
  };

  const handlePointerDown = () => {
    setHolding(true);
    holdTimerRef.current = window.setTimeout(() => {
      setHolding(false);
      onClose();
    }, 1100);
  };

  const cancelHold = () => {
    setHolding(false);
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-black text-white select-none flex flex-col items-center justify-between p-8 touch-none"
      onClick={handleTap}
      onPointerDown={handlePointerDown}
      onPointerUp={cancelHold}
      onPointerLeave={cancelHold}
      onPointerCancel={cancelHold}
      role="dialog"
      aria-label="Mode layar mati OLED"
    >
      <div className="w-full flex items-center justify-between">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setPureBlack((prev) => !prev);
          }}
          className="min-h-[44px] px-4 rounded-xl bg-white/5 text-white/40 hover:text-white/75 text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
        >
          {pureBlack ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          {pureBlack ? 'Tampilkan Jam Redup' : 'Hitam Total'}
        </button>

        <span className="text-xs text-white/25 whitespace-nowrap">
          {wakeLockActive ? 'Layar aktif terjaga' : 'Mode hemat AMOLED'}
        </span>
      </div>

      {!pureBlack ? (
        <div className="flex flex-col items-center text-center gap-4 opacity-35">
          <div className="font-telemetry text-7xl sm:text-8xl font-medium tracking-tight text-white/90">
            {clockText}
          </div>
          <div className="flex items-center gap-3 text-sm font-telemetry text-amber-300/80">
            <span>
              {computeDisplaySpeed(speedKmh, speedUnit, speedOffsetPercent)}{' '}
              {speedUnitLabel(speedUnit)}
            </span>
            {roomCode && (
              <>
                <span aria-hidden="true">·</span>
                <span>{roomCode}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{onlineCount} online</span>
            {voxState !== 'off' && (
              <>
                <span aria-hidden="true">·</span>
                <span className={voxState === 'transmitting' ? 'text-rose-400' : 'text-emerald-400'}>
                  {voxState === 'transmitting' ? 'VOX bicara' : 'VOX siap'}
                </span>
              </>
            )}
          </div>
          {musicLabel && (
            <div className="flex items-center gap-2 text-xs text-white/70 mt-2">
              <Volume2 className="w-4 h-4" />
              <span className="truncate max-w-[260px]">{musicLabel}</span>
            </div>
          )}
        </div>
      ) : (
        <div />
      )}

      <div className="flex flex-col items-center gap-2 text-center">
        <span
          className={`text-xs transition-opacity duration-200 ${
            holding ? 'text-amber-400 opacity-100' : 'text-white/25 opacity-100'
          }`}
        >
          {holding ? 'Terus tahan untuk membuka layar...' : 'Ketuk 2x atau tahan layar untuk keluar'}
        </span>
      </div>
    </div>
  );
};
