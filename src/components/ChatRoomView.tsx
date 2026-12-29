import React, {useEffect, useRef, useState} from 'react';
import {
  Check,
  ExternalLink,
  HeadphoneOff,
  Headphones,
  MapPin,
  MessageSquare,
  Mic,
  MicOff,
  Music,
  Navigation,
  Pencil,
  Phone,
  PhoneOff,
  Play,
  Plus,
  Power,
  Send,
  Settings2,
  Share2,
  SlidersHorizontal,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  ChatMessage,
  GpsState,
  RiderProfile,
  RoomMember,
  SavedRoom,
  SharedMusicPayload,
} from '../types';
import type {VoiceAudioMode} from '../hooks/useIntercomRoom';
import {
  copyRoomShareUrl,
  getRoomWhatsappUrl,
  shareRoomLink,
} from '../utils/shareRoom';

interface ChatRoomViewProps {
  profile: RiderProfile;
  memberId: string;
  onUpdateProfile: (next: RiderProfile) => void;
  roomCode: string;
  savedRooms: SavedRoom[];
  onSaveRooms: (next: SavedRoom[]) => void;
  onChangeRoom: (code: string) => void;
  status: 'connecting' | 'connected' | 'offline';
  members: RoomMember[];
  messages: ChatMessage[];
  micError: string | null;
  autoReadText: boolean;
  autoPlayVoice: boolean;
  inVoiceCall: boolean;
  voiceStreamReady: boolean;
  micMuted: boolean;
  deafened: boolean;
  selfSpeaking: boolean;
  voiceConnectedPeers: string[];
  callDurationSec: number;
  audioBlocked: boolean;
  audioMode: VoiceAudioMode;
  micLevel: number;
  remoteAudioActive: boolean;
  txPackets: number;
  rxPackets: number;
  powerOn: boolean;
  onTogglePower: () => void;
  onUnlockAudio: () => void;
  onTestSpeaker: () => void;
  onToggleVoiceCall: () => void;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onToggleAutoRead: () => void;
  onToggleAutoPlayVoice: () => void;
  onSendText: (text: string) => void;
  onSendLocation: (lat: number, lng: number, label: string) => void;
  onOpenLocationOnMap: (lat: number, lng: number, label: string) => void;
  onOpenSharedMusic: (music: SharedMusicPayload) => void;
  gps: GpsState;
}

const QUICK_MESSAGES = [
  'Bensin hampir habis',
  'Istirahat sebentar',
  'Depan macet, pelan',
  'Tunggu di titik kumpul',
  'Lanjut gas!',
];

const AVATAR_TONES = [
  'from-amber-500 to-orange-600',
  'from-sky-500 to-blue-600',
  'from-emerald-500 to-teal-600',
  'from-rose-500 to-pink-600',
  'from-indigo-500 to-slate-600',
];

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'R';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function getToneForId(id: string) {
  let sum = 0;
  for (let i = 0; i < id.length; i++) sum += id.charCodeAt(i);
  return AVATAR_TONES[sum % AVATAR_TONES.length];
}

function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-_]/g, '').slice(0, 24);
}

function formatTime(ts: number) {
  return new Date(ts).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDuration(totalSec: number) {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const ChatRoomView: React.FC<ChatRoomViewProps> = ({
  profile,
  memberId,
  onUpdateProfile,
  roomCode,
  savedRooms,
  onSaveRooms,
  onChangeRoom,
  status,
  members,
  messages,
  micError,
  autoReadText,
  autoPlayVoice,
  inVoiceCall,
  voiceStreamReady,
  micMuted,
  deafened,
  selfSpeaking,
  voiceConnectedPeers,
  callDurationSec,
  audioBlocked,
  audioMode,
  micLevel,
  remoteAudioActive,
  txPackets,
  rxPackets,
  powerOn,
  onTogglePower,
  onUnlockAudio,
  onTestSpeaker,
  onToggleVoiceCall,
  onToggleMute,
  onToggleDeafen,
  onToggleAutoRead,
  onToggleAutoPlayVoice,
  onSendText,
  onSendLocation,
  onOpenLocationOnMap,
  onOpenSharedMusic,
  gps,
}) => {
  const [draft, setDraft] = useState('');
  const [mobilePanel, setMobilePanel] = useState<'voice' | 'chat'>('voice');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showProfileEdit, setShowProfileEdit] = useState(false);
  const [nameInput, setNameInput] = useState(profile.name);
  const [bikeInput, setBikeInput] = useState(profile.bike);

  // Room CRUD state
  const [manageRooms, setManageRooms] = useState(false);
  const [newRoomCode, setNewRoomCode] = useState('');
  const [newRoomLabel, setNewRoomLabel] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [editingRoomCode, setEditingRoomCode] = useState<string | null>(null);
  const [editCodeInput, setEditCodeInput] = useState('');
  const [editLabelInput, setEditLabelInput] = useState('');
  const [roomError, setRoomError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const whatsappUrl = getRoomWhatsappUrl(roomCode);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({behavior: 'smooth'});
  }, [messages.length, mobilePanel]);

  const handleShareLink = async () => {
    const result = await shareRoomLink(roomCode);
    if (result === 'copied') {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleCopyOnly = async () => {
    await copyRoomShareUrl(roomCode);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleSubmitText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    onSendText(draft);
    setDraft('');
  };

  const handleAddRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const rawLabel = newRoomLabel.trim().slice(0, 32);
    const derived = normalizeRoomCode(newRoomCode || rawLabel);
    const cleaned =
      derived || `ROOM-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const label = rawLabel || cleaned;
    if (savedRooms.some((r) => r.code === cleaned)) {
      setRoomError(`Kode room ${cleaned} sudah ada.`);
      return;
    }
    onSaveRooms([...savedRooms, {code: cleaned, label}]);
    onUnlockAudio();
    onChangeRoom(cleaned);
    setNewRoomCode('');
    setNewRoomLabel('');
    setRoomError(null);
    setDrawerOpen(false);
  };

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeRoomCode(joinCodeInput);
    if (!cleaned) {
      setRoomError('Masukkan kode room yang ingin dimasuki.');
      return;
    }
    if (!savedRooms.some((r) => r.code === cleaned)) {
      onSaveRooms([...savedRooms, {code: cleaned, label: cleaned}]);
    }
    onUnlockAudio();
    onChangeRoom(cleaned);
    setJoinCodeInput('');
    setRoomError(null);
    setDrawerOpen(false);
  };

  const startEditRoom = (room: SavedRoom) => {
    setEditingRoomCode(room.code);
    setEditCodeInput(room.code);
    setEditLabelInput(room.label);
    setRoomError(null);
  };

  const handleSaveEditRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRoomCode) return;
    const cleaned = normalizeRoomCode(editCodeInput);
    if (!cleaned) {
      setRoomError('Kode room tidak boleh kosong.');
      return;
    }
    if (savedRooms.some((r) => r.code === cleaned && r.code !== editingRoomCode)) {
      setRoomError(`Kode room ${cleaned} sudah dipakai.`);
      return;
    }
    const label = editLabelInput.trim().slice(0, 32) || cleaned;
    onSaveRooms(savedRooms.map((r) => (r.code === editingRoomCode ? {code: cleaned, label} : r)));
    if (roomCode === editingRoomCode && cleaned !== editingRoomCode) {
      onChangeRoom(cleaned);
    }
    setEditingRoomCode(null);
    setRoomError(null);
  };

  const handleDeleteRoom = (targetCode: string) => {
    const next = savedRooms.filter((r) => r.code !== targetCode);
    onSaveRooms(next);
    if (editingRoomCode === targetCode) setEditingRoomCode(null);
    if (roomCode === targetCode) {
      onChangeRoom(next[0]?.code ?? '');
    }
    setRoomError(null);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateProfile({
      ...profile,
      name: nameInput.trim() || 'Rider Moto',
      bike: bikeInput.trim() || 'Motor',
    });
    setShowProfileEdit(false);
  };

  const activeRoomObj = savedRooms.find((r) => r.code === roomCode);
  const activeRoomTitle = activeRoomObj ? activeRoomObj.label : roomCode || 'Belum Ada Room';
  const activeVoiceMembers = members.filter((m) => (m.id === memberId ? inVoiceCall : Boolean(m.inVoiceCall)));

  // Drawer / Sidebar Panel (no raw link URL text cluttering the bar!)
  const panelContent = (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-display text-base font-semibold text-white truncate">
            {activeRoomTitle}
          </h2>
          <p className="text-xs text-slate-400 font-telemetry truncate">
            {roomCode} · {members.length} rider
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowProfileEdit((v) => !v)}
            aria-label="Atur nama pengendara"
            className="w-10 h-10 rounded-xl bg-[#1A1F29] hover:bg-[#242A36] text-slate-300 hover:text-white flex items-center justify-center"
          >
            <Settings2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Tutup pengaturan"
            className="lg:hidden w-10 h-10 rounded-xl bg-[#1A1F29] hover:bg-[#242A36] text-slate-200 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Clean Share Actions (no raw URL box) */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => void handleCopyOnly()}
          className="min-h-[42px] px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Share2 className="w-3.5 h-3.5" />}
          {copiedLink ? 'Tersalin!' : 'Salin Undangan'}
        </button>
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[42px] px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          Kirim WA
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      {showProfileEdit && (
        <form onSubmit={handleSaveProfile} className="flex flex-col gap-2 pt-2 border-t border-white/[0.06]">
          <input
            type="text"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Nama panggilan rider"
            className="min-h-[42px] px-3 rounded-xl bg-[#1A1F29] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-500"
          />
          <input
            type="text"
            value={bikeInput}
            onChange={(e) => setBikeInput(e.target.value)}
            placeholder="Tipe motor (mis. NMAX, Vario)"
            className="min-h-[42px] px-3 rounded-xl bg-[#1A1F29] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-500"
          />
          <button
            type="submit"
            className="min-h-[42px] rounded-xl bg-amber-500 text-[#07080B] text-xs font-semibold"
          >
            Simpan Profil
          </button>
        </form>
      )}

      {/* Room CRUD List */}
      <div className="flex flex-col gap-2 pt-2 border-t border-white/[0.06]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-slate-400">Channel room</span>
          <button
            type="button"
            onClick={() => {
              setManageRooms((v) => !v);
              setEditingRoomCode(null);
              setRoomError(null);
            }}
            className="text-xs font-semibold text-amber-400 hover:text-amber-300"
          >
            {manageRooms ? 'Selesai' : 'Edit / Hapus'}
          </button>
        </div>

        {!manageRooms ? (
          <div className="flex flex-col gap-1.5">
            {savedRooms.map((room) => (
              <button
                key={room.code}
                type="button"
                onClick={() => {
                  onChangeRoom(room.code);
                  setDrawerOpen(false);
                }}
                className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold flex items-center justify-between transition-colors ${
                  roomCode === room.code
                    ? 'bg-amber-500 text-[#07080B]'
                    : 'bg-[#1A1F29] text-slate-200 hover:bg-[#242A36]'
                }`}
              >
                <span className="truncate">{room.label}</span>
                <span className="font-telemetry text-[11px] opacity-75">{room.code}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {savedRooms.map((room) => (
              <div key={room.code} className="p-2.5 rounded-xl bg-[#1A1F29] border border-white/[0.06]">
                {editingRoomCode === room.code ? (
                  <form onSubmit={handleSaveEditRoom} className="flex flex-col gap-2">
                    <input
                      type="text"
                      value={editLabelInput}
                      onChange={(e) => setEditLabelInput(e.target.value)}
                      placeholder="Nama room"
                      className="min-h-[38px] px-3 rounded-lg bg-[#0D1016] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-500"
                    />
                    <input
                      type="text"
                      value={editCodeInput}
                      onChange={(e) => setEditCodeInput(e.target.value)}
                      placeholder="Kode room"
                      className="min-h-[38px] px-3 rounded-lg bg-[#0D1016] border border-white/10 text-xs text-white uppercase font-telemetry focus:outline-none focus:border-amber-500"
                    />
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingRoomCode(null);
                          setRoomError(null);
                        }}
                        className="min-h-[34px] px-3 rounded-lg text-xs text-slate-300"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        className="min-h-[34px] px-3 rounded-lg bg-amber-500 text-[#07080B] text-xs font-semibold"
                      >
                        Simpan
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onChangeRoom(room.code);
                        setDrawerOpen(false);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="text-xs font-semibold text-white truncate">{room.label}</div>
                      <div className="text-[11px] font-telemetry text-slate-400 truncate">
                        {room.code}
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditRoom(room)}
                        aria-label={`Edit room ${room.label}`}
                        className="w-9 h-9 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRoom(room.code)}
                        aria-label={`Hapus room ${room.label}`}
                        className="w-9 h-9 rounded-lg bg-white/5 hover:bg-rose-500/20 text-slate-300 hover:text-rose-400 flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleAddRoom} className="flex flex-col gap-2 pt-2 border-t border-white/[0.06]">
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="text"
              value={newRoomLabel}
              onChange={(e) => setNewRoomLabel(e.target.value)}
              placeholder="Nama room"
              className="min-h-[40px] px-3 rounded-xl bg-[#1A1F29] border border-white/10 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
            />
            <input
              type="text"
              value={newRoomCode}
              onChange={(e) => setNewRoomCode(e.target.value)}
              placeholder="Kode room"
              className="min-h-[40px] px-3 rounded-xl bg-[#1A1F29] border border-white/10 text-xs text-white placeholder:text-slate-400 uppercase font-telemetry focus:outline-none focus:border-amber-500"
            />
          </div>
          {roomError && <p className="text-[11px] text-rose-400">{roomError}</p>}
          <button
            type="submit"
            className="min-h-[40px] rounded-xl bg-[#1A1F29] hover:bg-[#242A36] border border-white/10 text-xs font-semibold text-amber-400 flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Room
          </button>
        </form>
      </div>

      {/* Audio Preferences */}
      <div className="flex flex-col gap-2 pt-2 border-t border-white/[0.06]">
        <button
          type="button"
          onClick={onToggleAutoRead}
          className="min-h-[42px] px-3 rounded-xl bg-[#1A1F29] hover:bg-[#242A36] flex items-center justify-between text-xs text-slate-200"
        >
          <span className="flex items-center gap-2">
            {autoReadText ? (
              <Volume2 className="w-4 h-4 text-emerald-400" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-400" />
            )}
            Bacakan pesan teks
          </span>
          <span className={autoReadText ? 'text-emerald-400 font-semibold' : 'text-slate-400'}>
            {autoReadText ? 'Aktif' : 'Mati'}
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleAutoPlayVoice}
          className="min-h-[42px] px-3 rounded-xl bg-[#1A1F29] hover:bg-[#242A36] flex items-center justify-between text-xs text-slate-200"
        >
          <span className="flex items-center gap-2">
            <Mic className={`w-4 h-4 ${autoPlayVoice ? 'text-emerald-400' : 'text-slate-400'}`} />
            Putar pesan suara lama
          </span>
          <span className={autoPlayVoice ? 'text-emerald-400 font-semibold' : 'text-slate-400'}>
            {autoPlayVoice ? 'Aktif' : 'Mati'}
          </span>
        </button>
      </div>
    </div>
  );

  // Full-Screen Voice Stage (WhatsApp / Discord style)
  const voiceStage = (
    <div className="flex-1 min-h-0 flex flex-col items-center justify-center p-4 sm:p-6 overflow-y-auto bg-[radial-gradient(circle_at_50%_30%,rgba(16,185,129,0.09),transparent_62%)]">
      <div className="w-full max-w-2xl flex flex-col items-center gap-6">
        {/* Status Line */}
        <div className="text-center">
          <p className="font-display text-lg sm:text-xl font-semibold text-white">
            {inVoiceCall
              ? voiceStreamReady
                ? voiceConnectedPeers.length > 0
                  ? `Terhubung dengan ${voiceConnectedPeers.length} rider`
                  : 'Menunggu rider lain bergabung...'
                : 'Menyambungkan mikrofon...'
              : 'Panggilan Suara Berhenti'}
          </p>
          <p className="text-xs text-slate-400 mt-1 font-telemetry">
            {inVoiceCall
              ? `${formatDuration(callDurationSec)} · ${activeVoiceMembers.length} di saluran suara · ${
                  audioMode === 'p2p'
                    ? 'HD langsung (P2P)'
                    : audioMode === 'relay'
                      ? 'Suara langsung (Relay)'
                      : audioMode === 'connecting'
                        ? 'Menyambungkan suara...'
                        : 'Siap bicara'
                }`
              : 'Ketuk tombol telepon hijau untuk langsung ngobrol dua arah'}
          </p>
        </div>

        {audioBlocked && inVoiceCall && (
          <button
            type="button"
            onClick={onUnlockAudio}
            className="min-h-[48px] px-5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-[#07080B] text-sm font-display font-bold flex items-center gap-2 shadow-lg animate-pulse"
          >
            <Volume2 className="w-5 h-5" />
            Ketuk untuk Aktifkan Suara Masuk
          </button>
        )}

        {micError && (
          <div className="w-full max-w-md p-3 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200 text-center">
            {micError}
          </div>
        )}

        {/* Quick Speaker Test + Live Mic Diagnostic */}
        <div className="w-full max-w-sm flex flex-col items-center gap-2.5">
          <button
            type="button"
            onClick={onTestSpeaker}
            className="min-h-[40px] px-4 rounded-xl bg-[#151A23] hover:bg-[#1E2532] border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-2 transition-colors"
          >
            <Volume2 className="w-4 h-4 text-emerald-400" />
            Tes Speaker / Headset
          </button>

          {inVoiceCall && (
            <div className="w-full rounded-2xl bg-[#11141B]/90 border border-white/[0.08] px-3.5 py-2.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-300 flex items-center gap-1.5">
                  {micMuted ? (
                    <MicOff className="w-3.5 h-3.5 text-rose-400" />
                  ) : (
                    <Mic className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  {micMuted ? 'Mikrofon bisu' : `Level mic ${micLevel}%`}
                </span>
                <span className={remoteAudioActive ? 'text-emerald-400 font-medium' : 'text-slate-400'}>
                  {remoteAudioActive ? 'Suara masuk aktif' : 'Belum ada suara masuk'}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-400 transition-all duration-100"
                  style={{width: `${micMuted ? 0 : micLevel}%`}}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] font-telemetry text-slate-400">
                <span>Kirim {txPackets}</span>
                <span>Terima {rxPackets}</span>
              </div>
            </div>
          )}
        </div>

        {/* Rider Live Avatar Grid */}
        <div className="w-full grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 justify-items-center">
          {members.map((m) => {
            const isSelf = m.id === memberId;
            const isSpeaking = isSelf ? selfSpeaking && inVoiceCall && !micMuted : Boolean(m.speaking);
            const isInVoice = isSelf ? inVoiceCall : Boolean(m.inVoiceCall);
            const isMuted = isSelf ? micMuted : Boolean(m.muted);
            const tone = getToneForId(m.id);

            return (
              <div
                key={m.id}
                className={`w-full max-w-[180px] rounded-3xl p-4 flex flex-col items-center gap-2.5 border transition-all duration-150 ${
                  isSpeaking
                    ? 'bg-emerald-500/12 border-emerald-400/70 shadow-[0_0_28px_rgba(16,185,129,0.28)]'
                    : 'bg-[#11141B]/90 border-white/[0.08]'
                }`}
              >
                <div
                  className={`relative w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-gradient-to-br ${tone} flex items-center justify-center font-display text-xl sm:text-2xl font-bold text-white transition-transform duration-150 ${
                    isSpeaking ? 'scale-105 ring-4 ring-emerald-400/65' : ''
                  } ${!isInVoice ? 'opacity-50' : ''}`}
                >
                  {getInitials(m.name)}
                  {isInVoice && isMuted && (
                    <span className="absolute -bottom-0.5 -right-0.5 w-7 h-7 rounded-full bg-rose-500 border-2 border-[#11141B] flex items-center justify-center">
                      <MicOff className="w-3.5 h-3.5 text-white" />
                    </span>
                  )}
                </div>

                <div className="text-center min-w-0 w-full">
                  <p className="font-display text-sm font-semibold text-white truncate">
                    {m.name} {isSelf ? '(Anda)' : ''}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">{m.bike}</p>
                  <p
                    className={`text-[11px] font-medium mt-0.5 ${
                      isSpeaking
                        ? 'text-emerald-300'
                        : isInVoice
                          ? isMuted
                            ? 'text-rose-300'
                            : 'text-slate-300'
                          : 'text-slate-500'
                    }`}
                  >
                    {isSpeaking
                      ? 'Sedang bicara'
                      : isInVoice
                        ? isMuted
                          ? 'Mic bisu'
                          : 'Online suara'
                        : 'Teks saja'}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );

  // Full-Height Chat Feed & Text Input
  const chatPanel = (
    <div className="flex-1 min-h-0 flex flex-col bg-[#07080B]">
      <div className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-4 py-4 flex flex-col gap-3">
        {messages.length === 0 && (
          <div className="m-auto text-center max-w-xs py-8">
            <p className="font-display text-sm font-semibold text-white">
              Belum ada pesan teks
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Panggilan suara berjalan otomatis di latar belakang sambil mengirim pesan atau lokasi.
            </p>
          </div>
        )}

        {messages.map((msg) => {
          const isSelf = msg.senderId === memberId;
          return (
            <div
              key={msg.id}
              className={`flex flex-col max-w-[85%] ${isSelf ? 'self-end items-end' : 'self-start items-start'}`}
            >
              <div className="text-[11px] text-slate-400 mb-1 flex items-center gap-1.5">
                <span className="font-medium text-slate-300">{msg.senderName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-telemetry">{formatTime(msg.timestamp)}</span>
              </div>

              <div
                className={`rounded-2xl px-3.5 py-2.5 text-sm ${
                  isSelf
                    ? 'bg-amber-500 text-[#07080B]'
                    : 'bg-[#151A23] text-slate-100 border border-white/[0.08]'
                }`}
              >
                {msg.kind === 'text' && <p className="leading-relaxed break-words">{msg.text}</p>}

                {msg.kind === 'voice' && msg.audioDataUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      const audio = new Audio(msg.audioDataUrl);
                      void audio.play();
                    }}
                    className="flex items-center gap-2.5 min-w-[140px] text-left font-medium"
                  >
                    <Play className="w-4 h-4 shrink-0" />
                    <span>Rekaman</span>
                    <span className="font-telemetry text-xs opacity-75 ml-auto">
                      {msg.audioDurationSec ?? 1}d
                    </span>
                  </button>
                )}

                {msg.kind === 'location' && msg.location && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenLocationOnMap(
                        msg.location!.lat,
                        msg.location!.lng,
                        `${msg.senderName} (${msg.location!.label || 'Pin'})`
                      )
                    }
                    className="flex items-center gap-2 text-left underline font-medium"
                  >
                    <MapPin className="w-4 h-4 shrink-0" />
                    <span>
                      Lokasi {msg.location.lat.toFixed(4)}, {msg.location.lng.toFixed(4)}
                    </span>
                  </button>
                )}

                {msg.kind === 'route' && msg.route && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenLocationOnMap(msg.route!.lat, msg.route!.lng, msg.route!.destinationName)
                    }
                    className="flex flex-col gap-1 text-left min-w-[190px]"
                  >
                    <div className="flex items-center gap-2 font-semibold">
                      <Navigation className="w-4 h-4 shrink-0" />
                      <span>Rute ke {msg.route.destinationName}</span>
                    </div>
                    <div className="text-xs opacity-80 font-telemetry">
                      {(msg.route.distanceMeters / 1000).toFixed(1)} km ·{' '}
                      {Math.max(1, Math.round(msg.route.durationMillis / 60000))} mnt
                    </div>
                  </button>
                )}

                {msg.kind === 'music' && msg.music && (
                  <div className="flex flex-col gap-2 min-w-[190px]">
                    <div className="flex items-center gap-2 font-semibold">
                      <Music className="w-4 h-4 shrink-0" />
                      <span className="truncate">{msg.music.title}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenSharedMusic(msg.music!)}
                        className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                          isSelf ? 'bg-[#07080B] text-amber-400' : 'bg-amber-500 text-[#07080B]'
                        }`}
                      >
                        <Play className="w-3.5 h-3.5" />
                        Putar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
        <div ref={scrollEndRef} />
      </div>

      {/* Quick Presets */}
      <div className="shrink-0 px-3 py-2 border-t border-white/[0.06] bg-[#0B0E14] flex items-center gap-1.5 overflow-x-auto">
        <button
          type="button"
          onClick={() => onSendLocation(gps.lat, gps.lng, 'Posisi terkini')}
          className="min-h-[34px] px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
        >
          <MapPin className="w-3.5 h-3.5" />
          Lokasi
        </button>
        {QUICK_MESSAGES.map((text) => (
          <button
            key={text}
            type="button"
            onClick={() => onSendText(text)}
            className="min-h-[34px] px-3 rounded-xl bg-[#1A1F29] hover:bg-[#242A36] text-slate-200 text-xs font-medium whitespace-nowrap shrink-0"
          >
            {text}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmitText} className="shrink-0 p-2.5 border-t border-white/[0.08] bg-[#0D1016] flex items-center gap-2">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Ketik pesan..."
          className="flex-1 min-w-0 min-h-[46px] px-4 rounded-2xl bg-[#1A1F29] border border-white/10 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
        />
        <button
          type="submit"
          aria-label="Kirim pesan"
          className="w-[46px] h-[46px] rounded-2xl bg-amber-500 hover:bg-amber-400 text-[#07080B] flex items-center justify-center shrink-0"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );

  if (!roomCode) {
    return (
      <div className="w-full h-full flex items-center justify-center p-4 sm:p-6 bg-[#07080B] overflow-y-auto">
        <div className="w-full max-w-md flex flex-col gap-5">
          <div className="text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/15 border border-amber-400/30 text-amber-400 flex items-center justify-center mb-3">
              <Users className="w-7 h-7" />
            </div>
            <h1 className="font-display text-xl font-bold text-white">Ruang Obrolan Kosong</h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1.5 leading-relaxed">
              Buat room touring Anda sendiri atau masukkan kode room dari teman untuk langsung ngobrol suara dua arah.
            </p>
          </div>

          <form
            onSubmit={handleAddRoom}
            className="rounded-3xl bg-[#11141B] border border-white/10 p-5 flex flex-col gap-3 shadow-xl"
          >
            <h2 className="font-display text-sm font-semibold text-white">Buat Room Baru</h2>
            <input
              type="text"
              value={newRoomLabel}
              onChange={(e) => setNewRoomLabel(e.target.value)}
              placeholder="Nama room (mis. Sunmori Pagi)"
              className="min-h-[46px] px-4 rounded-2xl bg-[#1A1F29] border border-white/10 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
            />
            <input
              type="text"
              value={newRoomCode}
              onChange={(e) => setNewRoomCode(e.target.value)}
              placeholder="Kode room opsional (mis. GAS-01)"
              className="min-h-[46px] px-4 rounded-2xl bg-[#1A1F29] border border-white/10 text-sm text-white placeholder:text-slate-400 uppercase font-telemetry focus:outline-none focus:border-amber-500"
            />
            <button
              type="submit"
              className="min-h-[48px] rounded-2xl bg-amber-500 hover:bg-amber-400 text-[#07080B] text-sm font-display font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Buat Room Sekarang
            </button>
          </form>

          <form
            onSubmit={handleJoinByCode}
            className="rounded-3xl bg-[#11141B] border border-white/10 p-5 flex flex-col gap-3"
          >
            <h2 className="font-display text-sm font-semibold text-white">Gabung dengan Kode Room</h2>
            <div className="flex gap-2">
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value)}
                placeholder="Ketik kode room..."
                className="flex-1 min-w-0 min-h-[46px] px-4 rounded-2xl bg-[#1A1F29] border border-white/10 text-sm text-white placeholder:text-slate-400 uppercase font-telemetry focus:outline-none focus:border-sky-400"
              />
              <button
                type="submit"
                className="min-h-[46px] px-5 rounded-2xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/30 text-sky-300 text-xs font-semibold whitespace-nowrap"
              >
                Gabung
              </button>
            </div>
            {roomError && <p className="text-xs text-rose-400">{roomError}</p>}
          </form>

          {savedRooms.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className="text-xs text-slate-400 px-1">Room tersimpan Anda</span>
              <div className="flex flex-col gap-1.5">
                {savedRooms.map((room) => (
                  <button
                    key={room.code}
                    type="button"
                    onClick={() => {
                      onUnlockAudio();
                      onChangeRoom(room.code);
                    }}
                    className="min-h-[46px] px-4 rounded-2xl bg-[#141923] hover:bg-[#1C2230] border border-white/10 flex items-center justify-between text-xs font-semibold text-white"
                  >
                    <span className="truncate">{room.label}</span>
                    <span className="font-telemetry text-amber-400">{room.code}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full flex bg-[#07080B] overflow-hidden">
      {/* Desktop Room List Sidebar */}
      <aside className="hidden lg:block w-[290px] xl:w-[310px] h-full shrink-0 bg-[#0D1016] border-r border-white/[0.08] p-4 overflow-y-auto">
        {panelContent}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="flex-1 bg-black/65 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="w-[84vw] max-w-[320px] h-full bg-[#0D1016] border-l border-white/10 p-4 overflow-y-auto shadow-2xl">
            {panelContent}
          </aside>
        </div>
      )}

      {/* Main Full-Screen Call & Chat Column */}
      <section className="flex-1 min-w-0 min-h-0 flex flex-col">
        {/* Clean Minimal Top Bar (Zero raw URL links!) */}
        <header className="shrink-0 h-[56px] px-3 sm:px-5 bg-[#0D1016]/95 border-b border-white/[0.08] flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2.5">
            <div className="min-w-0">
              <h1 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                {activeRoomTitle}
              </h1>
              <p className="text-[11px] text-slate-400 truncate flex items-center gap-1.5">
                <Users className="w-3 h-3 shrink-0" />
                <span>
                  {status === 'connected'
                    ? `${members.length} rider · ${inVoiceCall ? 'Suara aktif' : 'Siap gabung'}`
                    : status === 'connecting'
                      ? 'Menghubungkan...'
                      : 'Menyambung ulang...'}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onTogglePower}
              aria-label={powerOn ? 'Matikan aplikasi MotoLink' : 'Nyalakan aplikasi MotoLink'}
              className={`min-h-[38px] px-2.5 rounded-xl text-xs font-semibold flex items-center gap-1 whitespace-nowrap ${
                powerOn
                  ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-300'
                  : 'bg-rose-500/20 border border-rose-400/40 text-rose-300'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{powerOn ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleShareLink()}
              aria-label="Bagikan room"
              className="min-h-[38px] px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Share2 className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{copiedLink ? 'Disalin' : 'Bagikan'}</span>
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Pengaturan room"
              className="lg:hidden min-h-[38px] px-3 rounded-xl bg-[#1A1F29] hover:bg-[#242A36] border border-white/10 text-slate-200 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
              Room
            </button>
          </div>
        </header>

        {/* Body: Desktop split (Voice Stage + Text Chat), Mobile full-screen tab switch */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <div
            className={`flex-1 min-w-0 min-h-0 flex flex-col ${
              mobilePanel === 'voice' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {voiceStage}
          </div>

          <div
            className={`min-h-0 flex flex-col lg:w-[340px] xl:w-[380px] lg:shrink-0 lg:border-l lg:border-white/[0.08] ${
              mobilePanel === 'chat' ? 'flex flex-1 min-w-0' : 'hidden lg:flex'
            }`}
          >
            {chatPanel}
          </div>
        </div>

        {/* WhatsApp / Discord Style Bottom Call Control Bar */}
        <footer className="shrink-0 h-[76px] px-4 bg-[#0B0D12] border-t border-white/[0.08] flex items-center justify-center gap-3 sm:gap-4">
          <button
            type="button"
            onClick={onToggleMute}
            disabled={!inVoiceCall}
            aria-label={micMuted ? 'Nyalakan mikrofon' : 'Bisukan mikrofon'}
            className={`w-14 h-14 rounded-full flex items-center justify-center transition-colors disabled:opacity-40 ${
              micMuted
                ? 'bg-white text-[#07080B]'
                : 'bg-[#1D2330] hover:bg-[#283041] text-white border border-white/10'
            }`}
          >
            {micMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
          </button>

          <button
            type="button"
            onClick={onToggleDeafen}
            disabled={!inVoiceCall}
            aria-label={deafened ? 'Nyalakan suara masuk' : 'Matikan suara masuk'}
            className={`w-14 h-14 rounded-full flex items-center justify-center transition-colors disabled:opacity-40 ${
              deafened
                ? 'bg-amber-500 text-[#07080B]'
                : 'bg-[#1D2330] hover:bg-[#283041] text-white border border-white/10'
            }`}
          >
            {deafened ? <HeadphoneOff className="w-6 h-6" /> : <Headphones className="w-6 h-6" />}
          </button>

          <button
            type="button"
            onClick={() => setMobilePanel((v) => (v === 'voice' ? 'chat' : 'voice'))}
            aria-label={mobilePanel === 'voice' ? 'Buka pesan teks' : 'Kembali ke layar suara'}
            className={`lg:hidden w-14 h-14 rounded-full flex items-center justify-center transition-colors ${
              mobilePanel === 'chat'
                ? 'bg-amber-500 text-[#07080B]'
                : 'bg-[#1D2330] hover:bg-[#283041] text-white border border-white/10'
            }`}
          >
            <MessageSquare className="w-6 h-6" />
          </button>

          <button
            type="button"
            onClick={onToggleVoiceCall}
            aria-label={inVoiceCall ? 'Keluar dari panggilan suara' : 'Gabung panggilan suara'}
            className={`w-16 h-14 rounded-full flex items-center justify-center transition-colors shadow-lg ${
              inVoiceCall
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-emerald-500 hover:bg-emerald-400 text-[#052E16]'
            }`}
          >
            {inVoiceCall ? <PhoneOff className="w-6 h-6" /> : <Phone className="w-6 h-6" />}
          </button>
        </footer>
      </section>
    </div>
  );
};
