import React, {useState} from 'react';
import {
  Loader2,
  Moon,
  Play,
  Plus,
  Search,
  Share2,
  Trash2,
  Youtube,
} from 'lucide-react';
import type {
  ActiveMusicTrack,
  MusicShortcut,
  SharedMusicPayload,
  YoutubeSearchResult,
} from '../types';
import {extractYoutubeId} from '../utils/audio';

interface MusicViewProps {
  shortcuts: MusicShortcut[];
  onSaveShortcuts: (next: MusicShortcut[]) => void;
  activeTrack: ActiveMusicTrack | null;
  onPlayTrack: (track: ActiveMusicTrack, queue?: ActiveMusicTrack[]) => void;
  onEnterScreenOff: () => void;
  onShareMusic: (music: SharedMusicPayload) => void;
}

const QUICK_MOODS = ['Lagu Indonesia santai', 'Dewa 19', 'Rock 90an Indonesia', 'Lo-fi night ride'];

export const MusicView: React.FC<MusicViewProps> = ({
  shortcuts,
  onSaveShortcuts,
  activeTrack,
  onPlayTrack,
  onEnterScreenOff,
  onShareMusic,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<YoutubeSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [lastSearched, setLastSearched] = useState('');

  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const runSearch = async (rawTerm: string) => {
    const trimmed = rawTerm.trim();
    if (!trimmed) return;

    const directId = extractYoutubeId(trimmed);
    if (directId) {
      onPlayTrack({
        videoId: directId,
        title: 'Video YouTube',
        subtitle: 'Diputar langsung di MotoLink',
        url: `https://www.youtube.com/watch?v=${directId}`,
      });
      setSearchError(null);
      return;
    }

    setSearching(true);
    setSearchError(null);
    setLastSearched(trimmed);
    try {
      const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(trimmed)}`);
      const data = (await res.json()) as {results?: YoutubeSearchResult[]; error?: string};
      if (!res.ok) {
        setResults([]);
        setSearchError(data.error || 'Gagal mencari lagu. Coba tempel link YouTube.');
        return;
      }
      const list = data.results ?? [];
      setResults(list);
      if (list.length === 0) {
        setSearchError('Tidak ada hasil. Coba kata kunci lain atau tempel link YouTube.');
      }
    } catch {
      setResults([]);
      setSearchError('Koneksi bermasalah saat mencari lagu.');
    } finally {
      setSearching(false);
    }
  };

  const handlePlayResult = (item: YoutubeSearchResult) => {
    const queue: ActiveMusicTrack[] = results.map((r) => ({
      videoId: r.videoId,
      title: r.title,
      subtitle: r.channel,
      thumbnail: r.thumbnail,
      url: `https://www.youtube.com/watch?v=${r.videoId}`,
    }));
    onPlayTrack(
      {
        videoId: item.videoId,
        title: item.title,
        subtitle: item.channel,
        thumbnail: item.thumbnail,
        url: `https://www.youtube.com/watch?v=${item.videoId}`,
      },
      queue
    );
  };

  const handleAddShortcut = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = newTitle.trim();
    const cleanUrl = newUrl.trim();
    if (!cleanTitle || !cleanUrl) {
      setFormError('Isi judul dan tautan YouTube.');
      return;
    }
    const safeUrl = cleanUrl.startsWith('http') ? cleanUrl : `https://${cleanUrl}`;
    const ytId = extractYoutubeId(safeUrl);
    const created: MusicShortcut = {
      id: `ms_${Date.now()}`,
      title: cleanTitle.slice(0, 48),
      subtitle: safeUrl.includes('music.youtube') ? 'YouTube Music · Pintasan' : 'YouTube · Pintasan',
      url: safeUrl,
      youtubeId: ytId,
      platform: safeUrl.includes('music.youtube') ? 'youtube-music' : 'youtube',
    };
    onSaveShortcuts([created, ...shortcuts]);
    setNewTitle('');
    setNewUrl('');
    setFormError(null);
    setShowAddForm(false);
  };

  const handleDelete = (id: string) => {
    onSaveShortcuts(shortcuts.filter((s) => s.id !== id));
  };

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col gap-5 pb-6">
      {/* In-App YouTube Search Bar — no switching apps */}
      <section className="bg-[#14171D] border border-white/[0.08] rounded-3xl p-5 sm:p-6 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-semibold text-white tracking-tight">
              Musik YouTube
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Cari lagu dan putar langsung di bar bawah MotoLink tanpa buka aplikasi YouTube.
            </p>
          </div>
          <button
            type="button"
            onClick={onEnterScreenOff}
            className="min-h-[50px] px-5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-[#0A0B0E] font-display font-semibold text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            <Moon className="w-5 h-5" />
            Layar Mati OLED
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch(query);
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <div className="flex-1 flex items-center gap-2 bg-[#1C2029] border border-white/10 focus-within:border-amber-500 rounded-2xl px-4 min-h-[54px]">
            <Search className="w-5 h-5 text-slate-400 shrink-0" />
            <input
              type="search"
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ketik judul lagu, artis, atau tempel link YouTube..."
              className="w-full bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none min-h-[44px]"
            />
          </div>

          <button
            type="submit"
            disabled={searching}
            className="min-h-[54px] px-6 rounded-2xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white font-display font-semibold text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Cari & Putar
          </button>
        </form>

        {/* Quick mood suggestions */}
        <div className="flex flex-wrap gap-2">
          {QUICK_MOODS.map((term) => (
            <button
              key={term}
              type="button"
              onClick={() => {
                setQuery(term);
                void runSearch(term);
              }}
              className="min-h-[38px] px-3.5 rounded-xl bg-[#1C2029] hover:bg-[#252A36] border border-white/[0.06] text-xs text-slate-200 font-medium transition-colors"
            >
              {term}
            </button>
          ))}
        </div>

        {searchError && (
          <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-xl px-4 py-2.5">
            {searchError}
          </p>
        )}
      </section>

      {/* Inline Search Results */}
      {results.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-lg font-semibold text-white">
              Hasil untuk &ldquo;{lastSearched}&rdquo;
            </h3>
            <span className="text-xs text-slate-400">{results.length} lagu</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {results.map((item) => {
              const isCurrent = activeTrack?.videoId === item.videoId;
              return (
                <div
                  key={item.videoId}
                  className={`rounded-2xl border p-3 flex items-center gap-3 transition-colors ${
                    isCurrent
                      ? 'bg-amber-500/10 border-amber-500/50'
                      : 'bg-[#14171D] border-white/[0.08] hover:border-white/20'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handlePlayResult(item)}
                    className="relative w-24 h-14 rounded-xl overflow-hidden bg-black shrink-0 group"
                    aria-label={`Putar ${item.title}`}
                  >
                    <img
                      src={item.thumbnail}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-black/35 group-hover:bg-black/20 flex items-center justify-center transition-colors">
                      <Play className="w-5 h-5 text-white fill-white" />
                    </div>
                  </button>

                  <div className="flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => handlePlayResult(item)}
                      className="text-left w-full"
                    >
                      <h4 className="font-display text-sm font-semibold text-white line-clamp-1">
                        {item.title}
                      </h4>
                      <p className="text-xs text-slate-400 truncate mt-0.5">
                        {item.channel} · {item.duration}
                      </p>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handlePlayResult(item)}
                      className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                        isCurrent
                          ? 'bg-amber-500 text-[#0A0B0E]'
                          : 'bg-[#1C2029] hover:bg-amber-500 hover:text-[#0A0B0E] text-white'
                      }`}
                    >
                      <Play className="w-3.5 h-3.5" />
                      {isCurrent ? 'Aktif' : 'Putar'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onShareMusic({
                          title: item.title,
                          subtitle: item.channel,
                          url: `https://www.youtube.com/watch?v=${item.videoId}`,
                          youtubeId: item.videoId,
                          platform: 'youtube',
                        })
                      }
                      aria-label={`Bagikan ${item.title} ke room`}
                      className="w-[42px] h-[42px] rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 flex items-center justify-center transition-colors"
                    >
                      <Share2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Saved YouTube Shortcuts */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-display text-lg font-semibold text-white">
            Pintasan Favorit
          </h3>
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="min-h-[44px] px-4 rounded-xl bg-[#1C2029] hover:bg-[#252A36] text-amber-400 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Tambah Link
          </button>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleAddShortcut}
            className="bg-[#14171D] border border-white/[0.08] rounded-3xl p-5 flex flex-col gap-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Nama lagu / playlist (mis. Rock 90an)"
                className="min-h-[48px] px-4 rounded-xl bg-[#1C2029] border border-white/10 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
              />
              <input
                type="text"
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="Tempel link video YouTube"
                className="min-h-[48px] px-4 rounded-xl bg-[#1C2029] border border-white/10 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
              />
            </div>
            {formError && <p className="text-xs text-rose-400">{formError}</p>}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="min-h-[44px] px-4 rounded-xl text-xs text-slate-300 hover:text-white"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0A0B0E] text-xs font-semibold"
              >
                Simpan Pintasan
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
          {shortcuts.map((item) => {
            const isCurrent = Boolean(item.youtubeId && activeTrack?.videoId === item.youtubeId);
            return (
              <div
                key={item.id}
                className={`bg-[#14171D] border rounded-3xl overflow-hidden flex flex-col justify-between ${
                  isCurrent ? 'border-amber-500/50' : 'border-white/[0.08]'
                }`}
              >
                <div className="relative h-36 w-full bg-[#1C2029] overflow-hidden">
                  {item.image ? (
                    <img
                      src={item.image}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-[#1C2029] to-[#0A0B0E] flex items-center justify-center">
                      <Youtube className="w-10 h-10 text-rose-500/80" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#14171D] via-[#14171D]/30 to-transparent" />
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    aria-label={`Hapus ${item.title}`}
                    className="absolute top-3 right-3 w-9 h-9 rounded-xl bg-black/55 hover:bg-rose-500/80 text-white/80 hover:text-white flex items-center justify-center transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-5 flex flex-col gap-4 flex-1 justify-between">
                  <div>
                    <h4 className="font-display text-base font-semibold text-white">
                      {item.title}
                    </h4>
                    <p className="text-xs text-slate-400 mt-0.5">{item.subtitle}</p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (item.youtubeId) {
                          onPlayTrack({
                            videoId: item.youtubeId,
                            title: item.title,
                            subtitle: item.subtitle,
                            url: item.url,
                          });
                        } else {
                          setQuery(item.title);
                          void runSearch(item.title);
                        }
                      }}
                      className="flex-1 min-h-[46px] rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0A0B0E] text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {item.youtubeId ? (isCurrent ? 'Sedang Diputar' : 'Putar di Bar') : 'Cari & Putar'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onShareMusic({
                          title: item.title,
                          subtitle: item.subtitle,
                          url: item.url,
                          youtubeId: item.youtubeId,
                          platform: item.platform,
                        })
                      }
                      aria-label={`Bagikan ${item.title} ke room`}
                      className="w-[46px] h-[46px] rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 flex items-center justify-center shrink-0 transition-colors"
                    >
                      <Share2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
