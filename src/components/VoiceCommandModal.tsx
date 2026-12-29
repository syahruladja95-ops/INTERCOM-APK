import React, {useCallback, useEffect, useState} from 'react';
import {
  ExternalLink,
  MessageCircle,
  Mic,
  MicOff,
  Phone,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {ChatMessage, Contact, TabId} from '../types';
import {useVoiceCommands} from '../hooks/useVoiceCommands';
import {parseVoiceCommand} from '../utils/voiceCommands';
import {buildWhatsappChatUrl, openExternalActionUrl} from '../utils/whatsapp';
import {speakIndonesian} from '../utils/audio';

interface PendingAction {
  label: string;
  url: string;
  kind: 'whatsapp' | 'tel';
}

interface VoiceCommandModalProps {
  open: boolean;
  onClose: () => void;
  contacts: Contact[];
  lastMessage: ChatMessage | null;
  voiceFeedbackEnabled: boolean;
  onNavigate: (tab: TabId) => void;
  onEnterScreenOff: () => void;
  onSimulateCall: () => void;
  onPowerOff: () => void;
  onNotify: (msg: string) => void;
}

const EXAMPLE_COMMANDS = [
  'Buka WhatsApp',
  'Kirim WhatsApp ke Raka halo',
  'Buat chat baru WhatsApp',
  'Buka Maps',
  'Baca pesan terakhir',
  'Layar mati',
];

export const VoiceCommandModal: React.FC<VoiceCommandModalProps> = ({
  open,
  onClose,
  contacts,
  lastMessage,
  voiceFeedbackEnabled,
  onNavigate,
  onEnterScreenOff,
  onSimulateCall,
  onPowerOff,
  onNotify,
}) => {
  const [feedback, setFeedback] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [manualText, setManualText] = useState('');

  // Quick WhatsApp composer state
  const [waPhone, setWaPhone] = useState(contacts[0]?.phone ?? '');
  const [waMessage, setWaMessage] = useState('');

  const speak = useCallback(
    (msg: string) => {
      if (voiceFeedbackEnabled) {
        speakIndonesian(msg, true);
      }
    },
    [voiceFeedbackEnabled]
  );

  const executeCommand = useCallback(
    (text: string) => {
      const cmd = parseVoiceCommand(text, contacts);
      setPendingAction(null);

      switch (cmd.type) {
        case 'open_whatsapp': {
          const url = 'https://api.whatsapp.com/send';
          setFeedback('Membuka WhatsApp. Jika tidak berpindah otomatis, ketuk tombol di bawah.');
          setPendingAction({label: 'Buka WhatsApp Sekarang', url, kind: 'whatsapp'});
          speak('Membuka WhatsApp.');
          openExternalActionUrl(url);
          break;
        }
        case 'new_whatsapp_chat': {
          const url = buildWhatsappChatUrl(cmd.phone, cmd.message);
          if (cmd.phone) setWaPhone(cmd.phone);
          if (cmd.message) setWaMessage(cmd.message);
          const targetName = cmd.contact?.name || cmd.phone || 'kontak baru';
          const summary = cmd.message
            ? `Chat WhatsApp ke ${targetName}: "${cmd.message}" siap dikirim.`
            : `Membuka chat WhatsApp baru ke ${targetName}.`;
          setFeedback(summary);
          setPendingAction({
            label: `Buka Chat WA (${targetName})`,
            url,
            kind: 'whatsapp',
          });
          speak(
            cmd.phone
              ? `Membuka chat WhatsApp ke ${cmd.contact?.name || 'nomor tujuan'}.`
              : 'Membuka layar chat baru WhatsApp.'
          );
          openExternalActionUrl(url);
          break;
        }
        case 'dial_phone': {
          const url = `tel:${cmd.phone}`;
          const target = cmd.contact?.name || cmd.phone;
          setFeedback(`Menyiapkan panggilan telepon ke ${target}.`);
          setPendingAction({label: `Telepon ${target}`, url, kind: 'tel'});
          speak(`Menyiapkan panggilan ke ${target}.`);
          openExternalActionUrl(url);
          break;
        }
        case 'open_tab': {
          onNavigate(cmd.tab);
          onNotify(`Membuka ${cmd.label}`);
          speak(`Membuka ${cmd.label}.`);
          onClose();
          break;
        }
        case 'navigate_query': {
          onNavigate('maps');
          onNotify(`Buka Maps untuk mencari: ${cmd.query}`);
          speak(`Membuka Maps untuk tujuan ${cmd.query}.`);
          onClose();
          break;
        }
        case 'screen_off': {
          speak('Mengaktifkan mode layar mati.');
          onEnterScreenOff();
          onClose();
          break;
        }
        case 'read_last_message': {
          if (!lastMessage) {
            const msg = 'Belum ada pesan terbaru di room obrolan MotoLink.';
            setFeedback(msg);
            speak(msg);
          } else {
            const body =
              lastMessage.kind === 'voice'
                ? `pesan suara berdurasi ${lastMessage.audioDurationSec ?? 1} detik`
                : lastMessage.text || 'berbagi lokasi atau rute';
            const spoken = `Pesan terakhir dari ${lastMessage.senderName}: ${body}`;
            setFeedback(spoken);
            speak(spoken);
          }
          break;
        }
        case 'simulate_call': {
          onSimulateCall();
          onClose();
          break;
        }
        case 'power_off': {
          speak('Mematikan aplikasi MotoLink.');
          onPowerOff();
          onClose();
          break;
        }
        case 'answer_whatsapp_info': {
          const msg =
            'Android dan iOS membatasi aplikasi web agar tidak bisa mengangkat panggilan WhatsApp langsung. Gunakan "Hey Google, angkat telepon" atau tombol headset Bluetooth Anda.';
          setFeedback(msg);
          speak('Browser tidak bisa mengangkat panggilan WhatsApp langsung. Gunakan Google Assistant atau tombol headset.');
          break;
        }
        case 'notification_info': {
          const msg =
            'Browser/PWA tidak diizinkan membaca notifikasi aplikasi lain seperti WhatsApp. Gunakan "Hey Google, baca notifikasi" (Android) atau Siri (iPhone). Di MotoLink, ucapkan "Baca pesan terakhir" untuk membaca pesan room.';
          setFeedback(msg);
          speak('Untuk notifikasi WhatsApp, gunakan Google Assistant atau Siri. Ucapkan baca pesan terakhir untuk membaca pesan MotoLink.');
          break;
        }
        default: {
          setFeedback(
            `Perintah "${cmd.raw}" belum dikenali. Coba "Buka WhatsApp", "Kirim WhatsApp ke Raka halo", atau "Buka Maps".`
          );
          break;
        }
      }
    },
    [contacts, lastMessage, onClose, onEnterScreenOff, onNavigate, onNotify, onPowerOff, onSimulateCall, speak]
  );

  const voice = useVoiceCommands(executeCommand);

  useEffect(() => {
    if (!open) {
      voice.stopListening();
      setFeedback(null);
      setPendingAction(null);
      voice.clearError();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualText.trim()) return;
    executeCommand(manualText.trim());
    setManualText('');
  };

  const handleOpenQuickWa = (e: React.FormEvent) => {
    e.preventDefault();
    const url = buildWhatsappChatUrl(waPhone, waMessage);
    setPendingAction({
      label: 'Buka Chat WhatsApp',
      url,
      kind: 'whatsapp',
    });
    setFeedback('Membuka WhatsApp dengan pesan Anda.');
    openExternalActionUrl(url);
  };

  return (
    <div
      className="fixed inset-0 z-[85] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-label="Perintah Suara & WhatsApp"
    >
      <div
        className="w-full sm:max-w-lg max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl surface-card border p-5 sm:p-6 pb-safe text-white shadow-2xl flex flex-col gap-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              Perintah Suara & WhatsApp
            </h2>
            <p className="text-xs text-slate-400">
              Ucapkan perintah dalam Bahasa Indonesia
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup perintah suara"
            className="w-10 h-10 rounded-xl surface-elevated border text-slate-300 hover:text-white flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Big Mic Trigger */}
        <div className="flex flex-col items-center gap-3 py-3">
          <button
            type="button"
            onClick={() => (voice.listening ? voice.stopListening() : voice.startListening())}
            aria-label={voice.listening ? 'Berhenti mendengarkan' : 'Mulai perintah suara'}
            className={`w-24 h-24 rounded-full flex items-center justify-center transition-all active:scale-95 border-2 ${
              voice.listening
                ? 'bg-rose-500 border-rose-300 text-white shadow-[0_0_40px_rgba(244,63,94,0.45)]'
                : 'bg-accent border-white/20 shadow-accent'
            }`}
          >
            {voice.listening ? <MicOff className="w-10 h-10" /> : <Mic className="w-10 h-10" />}
          </button>

          <p className="text-xs font-medium text-slate-200 text-center min-h-[18px]">
            {voice.listening
              ? voice.transcript || 'Mendengarkan... silakan bicara'
              : voice.supported
                ? 'Ketuk mikrofon lalu ucapkan perintah'
                : 'Gunakan kolom ketik di bawah atau tombol cepat'}
          </p>
        </div>

        {/* Error / Feedback */}
        {voice.error && (
          <div className="rounded-2xl bg-rose-500/15 border border-rose-400/35 px-4 py-3 text-xs text-rose-200 leading-relaxed">
            {voice.error}
          </div>
        )}

        {feedback && (
          <div className="rounded-2xl surface-elevated border border-white/10 px-4 py-3 text-xs text-slate-200 leading-relaxed flex flex-col gap-2.5">
            <p>{feedback}</p>
            {pendingAction && (
              <a
                href={pendingAction.url}
                target={pendingAction.kind === 'tel' ? undefined : '_blank'}
                rel={pendingAction.kind === 'tel' ? undefined : 'noopener noreferrer'}
                className="min-h-[44px] w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#05140E] font-display text-xs font-bold flex items-center justify-center gap-2 transition-colors"
              >
                {pendingAction.kind === 'tel' ? (
                  <Phone className="w-4 h-4" />
                ) : (
                  <ExternalLink className="w-4 h-4" />
                )}
                {pendingAction.label}
              </a>
            )}
          </div>
        )}

        {/* Quick Command Buttons */}
        <div className="space-y-2">
          <span className="text-xs font-medium text-slate-400">Contoh perintah cepat</span>
          <div className="flex flex-wrap gap-1.5">
            {EXAMPLE_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                onClick={() => executeCommand(cmd)}
                className="min-h-[38px] px-3 rounded-xl surface-elevated border text-xs font-medium text-slate-200 hover:text-white hover:border-white/25 transition-colors whitespace-nowrap"
              >
                {cmd}
              </button>
            ))}
          </div>
        </div>

        {/* Manual Command Input */}
        <form onSubmit={handleManualSubmit} className="flex gap-2">
          <input
            type="text"
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            placeholder="Ketik perintah, mis. kirim WA ke Raka..."
            className="flex-1 min-h-[44px] px-4 rounded-2xl surface-elevated border text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-accent"
          />
          <button
            type="submit"
            className="min-h-[44px] px-4 rounded-2xl bg-accent text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Jalankan
          </button>
        </form>

        {/* Direct WhatsApp New Chat Composer */}
        <form
          onSubmit={handleOpenQuickWa}
          className="pt-4 border-t border-white/[0.08] space-y-2.5"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <MessageCircle className="w-4 h-4 text-emerald-400" />
            <span>Buat Chat WhatsApp Baru</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <select
              aria-label="Pilih kontak tersimpan"
              value={contacts.some((c) => c.phone === waPhone) ? waPhone : ''}
              onChange={(e) => {
                if (e.target.value) setWaPhone(e.target.value);
              }}
              className="min-h-[44px] px-3 rounded-xl surface-elevated border text-xs text-white focus:outline-none focus:border-accent"
            >
              <option value="">Pilih kontak...</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.phone}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              type="tel"
              value={waPhone}
              onChange={(e) => setWaPhone(e.target.value)}
              placeholder="Atau nomor 0812..."
              className="min-h-[44px] px-3 rounded-xl surface-elevated border text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-accent"
            />
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={waMessage}
              onChange={(e) => setWaMessage(e.target.value)}
              placeholder="Tulis isi pesan WhatsApp..."
              className="flex-1 min-h-[44px] px-3 rounded-xl surface-elevated border text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-accent"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Chat WA
            </button>
          </div>
        </form>

        {/* Honest Platform Security Limitation */}
        <div className="rounded-2xl bg-amber-500/10 border border-amber-400/25 p-3.5 text-xs text-slate-300 leading-relaxed flex gap-2.5">
          <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-amber-300">
              Batas Keamanan Android & iOS
            </p>
            <p>
              Sebagai aplikasi web/PWA, MotoLink <strong>tidak dapat</strong> membaca notifikasi
              aplikasi lain atau mengangkat panggilan WhatsApp secara langsung. Untuk itu, gunakan{' '}
              <strong>Google Assistant</strong> (<em>"Hey Google, baca notifikasi"</em> /{' '}
              <em>"angkat telepon"</em>) di Android atau <strong>Siri</strong> di iPhone.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
