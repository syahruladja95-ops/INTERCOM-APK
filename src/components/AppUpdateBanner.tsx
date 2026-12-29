import React from 'react';
import {RefreshCw, X} from 'lucide-react';

interface AppUpdateBannerProps {
  visible: boolean;
  updating: boolean;
  onUpdate: () => void;
  onDismiss: () => void;
}

export const AppUpdateBanner: React.FC<AppUpdateBannerProps> = ({
  visible,
  updating,
  onUpdate,
  onDismiss,
}) => {
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-[calc(0.75rem+env(safe-area-inset-top,0px))] left-1/2 -translate-x-1/2 z-[90] w-[calc(100%-1.5rem)] max-w-md surface-elevated border border-accent/45 rounded-2xl shadow-2xl p-3.5 flex items-center gap-3 backdrop-blur-md"
    >
      <div className="w-10 h-10 rounded-xl bg-accent/15 text-accent flex items-center justify-center shrink-0">
        <RefreshCw className={`w-5 h-5 ${updating ? 'animate-spin' : ''}`} />
      </div>

      <div className="min-w-0 flex-1">
        <p className="font-display text-sm font-semibold text-white leading-tight">
          Pembaruan MotoLink tersedia
        </p>
        <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">
          Versi terbaru siap dipasang agar fitur & suara tetap optimal.
        </p>
      </div>

      <button
        type="button"
        disabled={updating}
        onClick={onUpdate}
        className="min-h-[40px] px-3.5 rounded-xl bg-accent text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-70"
      >
        {updating ? 'Memuat...' : 'Perbarui'}
      </button>

      {!updating && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Tutup pemberitahuan pembaruan"
          className="w-9 h-9 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 flex items-center justify-center shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};
