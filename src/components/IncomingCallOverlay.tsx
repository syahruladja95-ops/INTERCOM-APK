import React from 'react';
import {Mic, MicOff, Phone, PhoneOff, Bluetooth} from 'lucide-react';
import type {IncomingCallState} from '../types';

interface IncomingCallOverlayProps {
  call: IncomingCallState | null;
  bluetoothLabel: string;
  onAnswer: () => void;
  onEnd: () => void;
  onToggleMute: () => void;
}

function formatDuration(totalSec: number) {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const IncomingCallOverlay: React.FC<IncomingCallOverlayProps> = ({
  call,
  bluetoothLabel,
  onAnswer,
  onEnd,
  onToggleMute,
}) => {
  if (!call) return null;

  const isRinging = call.status === 'ringing';

  return (
    <div
      className="fixed inset-0 z-[90] bg-[#0A0B0E]/96 backdrop-blur-md flex flex-col items-center justify-between p-6 sm:p-10"
      role="dialog"
      aria-live="assertive"
      aria-label="Panggilan telepon"
    >
      <div className="w-full max-w-md flex items-center justify-between text-xs text-slate-400">
        <span className="flex items-center gap-2">
          <Bluetooth className="w-4 h-4 text-amber-400" />
          <span className="truncate max-w-[200px]">{bluetoothLabel}</span>
        </span>
        <span className="font-telemetry">
          {isRinging ? 'Panggilan masuk' : formatDuration(call.elapsedSeconds)}
        </span>
      </div>

      <div className="flex flex-col items-center text-center gap-3 my-auto">
        <div className="w-24 h-24 rounded-full bg-[#1C2029] border border-white/10 flex items-center justify-center mb-2">
          <Phone className={`w-10 h-10 ${isRinging ? 'text-emerald-400' : 'text-amber-400'}`} />
        </div>

        <h2 className="font-display text-3xl sm:text-4xl font-semibold text-white tracking-tight">
          {call.name}
        </h2>
        <div className="flex items-center gap-2 text-sm text-slate-400 font-telemetry">
          <span>{call.phone}</span>
          <span aria-hidden="true">·</span>
          <span className="font-sans">{call.label}</span>
        </div>

        {isRinging && call.countdown > 0 && (
          <div className="mt-6 flex flex-col items-center gap-2">
            <div className="font-telemetry text-5xl font-bold text-amber-400">
              {call.countdown}
            </div>
            <p className="text-sm text-slate-300">
              Diangkat otomatis ke headset dalam {call.countdown} detik
            </p>
          </div>
        )}

        {!isRinging && (
          <p className="mt-4 text-sm text-emerald-400">
            {call.autoAnswered ? 'Terhubung otomatis · Audio helm aktif' : 'Terhubung · Audio helm aktif'}
          </p>
        )}
      </div>

      <div className="w-full max-w-md flex flex-col gap-4 pb-safe">
        {!isRinging && (
          <button
            type="button"
            onClick={onToggleMute}
            className={`w-full min-h-[60px] rounded-2xl border flex items-center justify-center gap-3 text-base font-medium transition-colors ${
              call.muted
                ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                : 'bg-[#1C2029] border-white/10 text-white hover:bg-[#252A36]'
            }`}
          >
            {call.muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            {call.muted ? 'Mikrofon Dibisukan' : 'Bisukan Mikrofon'}
          </button>
        )}

        <div className={`grid ${isRinging ? 'grid-cols-2' : 'grid-cols-1'} gap-4`}>
          {isRinging && (
            <button
              type="button"
              onClick={onAnswer}
              className="min-h-[72px] rounded-2xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-[#052E16] font-display font-semibold text-lg flex items-center justify-center gap-3 transition-all"
            >
              <Phone className="w-6 h-6" />
              Angkat
            </button>
          )}
          <button
            type="button"
            onClick={onEnd}
            className="min-h-[72px] rounded-2xl bg-rose-500 hover:bg-rose-400 active:scale-[0.98] text-white font-display font-semibold text-lg flex items-center justify-center gap-3 transition-all"
          >
            <PhoneOff className="w-6 h-6" />
            {isRinging ? 'Tolak' : 'Akhiri Panggilan'}
          </button>
        </div>
      </div>
    </div>
  );
};
