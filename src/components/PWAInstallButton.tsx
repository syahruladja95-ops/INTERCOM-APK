import React, {useState} from 'react';
import {Download, Share, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({compact = false}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        aria-label="Pasang MotoLink sebagai aplikasi"
        className={
          compact
            ? 'min-h-[38px] px-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors'
            : 'w-full min-h-[48px] px-3 rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-300 text-xs font-semibold flex flex-col items-center justify-center gap-1 transition-colors'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span className={compact ? 'whitespace-nowrap' : 'text-[10px] whitespace-nowrap'}>
          Pasang
        </span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="Cara pasang MotoLink di iPhone"
          className={
            compact
              ? 'min-h-[38px] px-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors'
              : 'w-full min-h-[48px] px-3 rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-300 text-xs font-semibold flex flex-col items-center justify-center gap-1 transition-colors'
          }
        >
          <Download className="w-4 h-4 shrink-0" />
          <span className={compact ? 'whitespace-nowrap' : 'text-[10px] whitespace-nowrap'}>
            Pasang
          </span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-[110] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-3xl bg-[#11141B] border border-white/15 p-5 shadow-2xl text-white">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold">Pasang MotoLink di iPhone</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Tutup panduan"
                  className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-xs text-slate-300 leading-relaxed list-decimal list-inside">
                <li>
                  Ketuk ikon <Share className="inline w-3.5 h-3.5 text-sky-400 mx-0.5" />{' '}
                  <strong className="text-white">Bagikan</strong> di Safari.
                </li>
                <li>
                  Pilih <strong className="text-white">Tambahkan ke Layar Utama</strong> agar
                  MotoLink berjalan seperti aplikasi terpisah.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full min-h-[44px] rounded-2xl bg-amber-500 text-[#07080B] text-xs font-semibold"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
