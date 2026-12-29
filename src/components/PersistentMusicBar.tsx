import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  Share2,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {ActiveMusicTrack, SharedMusicPayload} from '../types';

interface PersistentMusicBarProps {
  track: ActiveMusicTrack;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onShare: (music: SharedMusicPayload) => void;
}

export const PersistentMusicBar: React.FC<PersistentMusicBarProps> = ({
  track,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onClose,
  onShare,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);

  const sendCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(JSON.stringify({event: 'command', func, args}), 'https://www.youtube.com');
  }, []);

  const handleIframeLoad = useCallback(() => {
    setIsPlaying(true);
    setIsMuted(false);
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    // Register for YouTube IFrame player state updates
    win.postMessage(JSON.stringify({event: 'listening', id: 'motolink-player'}), 'https://www.youtube.com');
  }, []);

  useEffect(() => {
    setIsPlaying(true);
    setIsMuted(false);
  }, [track.videoId]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (
        !event.origin.includes('youtube.com') &&
        !event.origin.includes('youtube-nocookie.com')
      ) {
        return;
      }
      if (typeof event.data !== 'string') return;
      try {
        const payload = JSON.parse(event.data) as {
          event?: string;
          info?: number | {playerState?: number; muted?: boolean};
        };
        const state =
          payload.event === 'onStateChange' && typeof payload.info === 'number'
            ? payload.info
            : payload.event === 'infoDelivery' &&
                payload.info &&
                typeof payload.info === 'object' &&
                typeof payload.info.playerState === 'number'
              ? payload.info.playerState
              : null;

        if (state === 1) {
          setIsPlaying(true);
        } else if (state === 2) {
          setIsPlaying(false);
        } else if (state === 0) {
          setIsPlaying(false);
          if (hasNext) {
            onNext();
          }
        }
      } catch {
        // Ignore unrelated postMessage frames
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [hasNext, onNext]);

  const isPlayingRef = useRef(isPlaying);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  // Register lock-screen, notification-shade & Bluetooth headset controls via Media Session API
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.subtitle || 'YouTube · MotoLink',
        album: 'MotoLink Musik Latar',
        artwork: [
          {
            src: `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg`,
            sizes: '480x360',
            type: 'image/jpeg',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
        ],
      });
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';

      navigator.mediaSession.setActionHandler('play', () => {
        sendCommand('playVideo');
        setIsPlaying(true);
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        sendCommand('pauseVideo');
        setIsPlaying(false);
      });
      navigator.mediaSession.setActionHandler('stop', () => {
        sendCommand('stopVideo');
        setIsPlaying(false);
      });
      navigator.mediaSession.setActionHandler('previoustrack', hasPrev ? () => onPrev() : null);
      navigator.mediaSession.setActionHandler('nexttrack', hasNext ? () => onNext() : null);
    } catch {
      // Media Session not fully supported on this browser
    }
  }, [track.videoId, track.title, track.subtitle, isPlaying, hasPrev, hasNext, onPrev, onNext, sendCommand]);

  // Ask YouTube iframe to stay playing when returning from another app or screen lock
  useEffect(() => {
    const onVisibility = () => {
      if (isPlayingRef.current) {
        sendCommand('playVideo');
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [sendCommand]);

  const togglePlay = () => {
    if (isPlaying) {
      sendCommand('pauseVideo');
      setIsPlaying(false);
    } else {
      sendCommand('playVideo');
      setIsPlaying(true);
    }
  };

  const toggleMute = () => {
    if (isMuted) {
      sendCommand('unMute');
      setIsMuted(false);
    } else {
      sendCommand('mute');
      setIsMuted(true);
    }
  };

  const embedSrc = `https://www.youtube.com/embed/${track.videoId}?autoplay=1&playsinline=1&enablejsapi=1&rel=0&modestbranding=1`;

  return (
    <div className="fixed bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] lg:bottom-0 left-0 lg:left-[96px] right-0 z-30 surface-card backdrop-blur-md border-t shadow-[0_-8px_30px_rgba(0,0,0,0.45)]">
      <div
        className={
          expanded
            ? 'w-full max-w-5xl mx-auto flex flex-col gap-3 p-3 sm:p-4'
            : 'w-full max-w-6xl mx-auto flex items-center gap-2.5 sm:gap-3 px-3 py-2 h-[66px]'
        }
      >
        {/* Single mounted YouTube iframe so playback continues uninterrupted when toggling expand/collapse or changing tabs */}
        <div
          className={
            expanded
              ? 'relative w-full aspect-video max-h-[42vh] rounded-2xl overflow-hidden bg-black border border-white/10'
              : 'relative w-[78px] h-[44px] rounded-xl overflow-hidden bg-black border border-white/10 shrink-0'
          }
        >
          <iframe
            key={track.videoId}
            ref={iframeRef}
            src={embedSrc}
            title={track.title}
            onLoad={handleIframeLoad}
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            className="w-full h-full border-0"
          />
        </div>

        {/* Controls & track info */}
        <div className="flex-1 min-w-0 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="min-w-0 flex-1 text-left focus:outline-none"
            aria-label={expanded ? 'Perkecil pemutar' : 'Perbesar pemutar'}
          >
            <p className="font-display text-xs sm:text-sm font-semibold text-white truncate">
              {track.title}
            </p>
            <p className="text-[11px] text-amber-300/90 truncate">
              {track.subtitle || 'YouTube · Diputar di MotoLink'}
            </p>
          </button>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {hasPrev && (
              <button
                type="button"
                onClick={onPrev}
                aria-label="Lagu sebelumnya"
                className="hidden sm:flex w-10 h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 items-center justify-center transition-colors"
              >
                <SkipBack className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Jeda' : 'Putar'}
              className="w-11 h-11 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0A0B0E] flex items-center justify-center transition-colors"
            >
              {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
            </button>

            {hasNext && (
              <button
                type="button"
                onClick={onNext}
                aria-label="Lagu berikutnya"
                className="w-10 h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 flex items-center justify-center transition-colors"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            )}

            {expanded && (
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Nyalakan suara' : 'Bisukan'}
                className="w-10 h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 flex items-center justify-center transition-colors"
              >
                {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                onShare({
                  title: track.title,
                  subtitle: track.subtitle || 'YouTube',
                  url: track.url || `https://www.youtube.com/watch?v=${track.videoId}`,
                  youtubeId: track.videoId,
                  platform: 'youtube',
                })
              }
              aria-label="Bagikan lagu ke room"
              className="hidden sm:flex w-10 h-10 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 items-center justify-center transition-colors"
            >
              <Share2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-label={expanded ? 'Perkecil video' : 'Tampilkan video'}
              className="w-10 h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 flex items-center justify-center transition-colors"
            >
              {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pemutar musik"
              className="w-10 h-10 rounded-xl bg-white/[0.06] hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
