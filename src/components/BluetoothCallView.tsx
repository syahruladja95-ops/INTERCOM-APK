import React, {useCallback, useEffect, useState} from 'react';
import {
  Bluetooth,
  Check,
  Copy,
  ExternalLink,
  Headphones,
  Mic,
  Phone,
  PhoneIncoming,
  Plus,
  RefreshCw,
  Share2,
  Star,
  Trash2,
  Volume2,
  Wifi,
} from 'lucide-react';
import type {AutoAnswerSettings, Contact, SavedBluetoothDevice} from '../types';
import {playHeadsetChime, speakIndonesian} from '../utils/audio';
import {
  copyRoomShareUrl,
  getRoomWhatsappUrl,
  shareRoomLink,
} from '../utils/shareRoom';

interface BluetoothCallViewProps {
  device: SavedBluetoothDevice | null;
  connected: boolean;
  connecting: boolean;
  audioOutputLabel: string;
  phoneBattery: number | null;
  btError: string | null;
  webBluetoothSupported: boolean;
  onConnectBluetooth: () => void;
  onSelectAudioOutput: () => void;
  onMarkManualPaired: (name: string) => void;
  onDisconnectBluetooth: () => void;
  autoAnswer: AutoAnswerSettings;
  onChangeAutoAnswer: (next: AutoAnswerSettings) => void;
  contacts: Contact[];
  onChangeContacts: (next: Contact[]) => void;
  onSimulateCall: (contact?: Contact) => void;
  roomCode: string;
}

export const BluetoothCallView: React.FC<BluetoothCallViewProps> = ({
  device,
  connected,
  connecting,
  audioOutputLabel,
  phoneBattery,
  btError,
  webBluetoothSupported,
  onConnectBluetooth,
  onSelectAudioOutput,
  onMarkManualPaired,
  onDisconnectBluetooth,
  autoAnswer,
  onChangeAutoAnswer,
  contacts,
  onChangeContacts,
  onSimulateCall,
  roomCode,
}) => {
  const [manualName, setManualName] = useState('');
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newLabel, setNewLabel] = useState('Teman Touring');
  const [showAddContact, setShowAddContact] = useState(false);

  // Dual Audio Check state
  const [checkingDevices, setCheckingDevices] = useState(false);
  const [audioOutputs, setAudioOutputs] = useState<Array<{id: string; label: string}>>([]);
  const [audioInputs, setAudioInputs] = useState<Array<{id: string; label: string}>>([]);
  const [hasCheckedDevices, setHasCheckedDevices] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Google Assistant checklist state persisted locally
  const [assistantChecks, setAssistantChecks] = useState<{
    voiceMatch: boolean;
    spokenNotif: boolean;
    appAccess: boolean;
  }>(() => {
    try {
      const raw = localStorage.getItem('motolink_assistant_checklist_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<{
          voiceMatch: boolean;
          spokenNotif: boolean;
          appAccess: boolean;
        }>;
        return {
          voiceMatch: Boolean(parsed.voiceMatch),
          spokenNotif: Boolean(parsed.spokenNotif),
          appAccess: Boolean(parsed.appAccess),
        };
      }
    } catch {
      // ignore storage errors
    }
    return {voiceMatch: false, spokenNotif: false, appAccess: false};
  });

  const toggleAssistantCheck = (key: keyof typeof assistantChecks) => {
    setAssistantChecks((prev) => {
      const next = {...prev, [key]: !prev[key]};
      try {
        localStorage.setItem('motolink_assistant_checklist_v1', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const assistantReadyCount =
    Number(assistantChecks.voiceMatch) +
    Number(assistantChecks.spokenNotif) +
    Number(assistantChecks.appAccess);

  const runDualCheck = useCallback(async () => {
    setCheckingDevices(true);
    try {
      if (!navigator.mediaDevices?.enumerateDevices) {
        setAudioOutputs([]);
        setAudioInputs([]);
        setHasCheckedDevices(true);
        return;
      }
      const list = await navigator.mediaDevices.enumerateDevices();
      const outs = list
        .filter((d) => d.kind === 'audiooutput')
        .map((d, i) => ({id: d.deviceId || `out_${i}`, label: d.label || `Output Audio ${i + 1}`}));
      const ins = list
        .filter((d) => d.kind === 'audioinput')
        .map((d, i) => ({id: d.deviceId || `in_${i}`, label: d.label || `Mikrofon ${i + 1}`}));
      setAudioOutputs(outs);
      setAudioInputs(ins);
      setHasCheckedDevices(true);
    } catch {
      setHasCheckedDevices(true);
    } finally {
      setCheckingDevices(false);
    }
  }, []);

  useEffect(() => {
    void runDualCheck();
  }, [runDualCheck]);

  const roomWhatsappUrl = getRoomWhatsappUrl(roomCode);

  const handleCopyRoomInvite = useCallback(async () => {
    await copyRoomShareUrl(roomCode);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 2200);
  }, [roomCode]);

  const handleShareRoomInvite = useCallback(async () => {
    const res = await shareRoomLink(roomCode);
    if (res === 'copied') {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2200);
    }
  }, [roomCode]);

  const handleAddContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newPhone.trim()) return;
    const item: Contact = {
      id: `c_${Date.now()}`,
      name: newName.trim().slice(0, 40),
      phone: newPhone.trim().slice(0, 24),
      label: newLabel.trim().slice(0, 24) || 'Kontak',
      favorite: true,
    };
    onChangeContacts([item, ...contacts]);
    setNewName('');
    setNewPhone('');
    setShowAddContact(false);
  };

  const toggleFavorite = (id: string) => {
    onChangeContacts(
      contacts.map((c) => (c.id === id ? {...c, favorite: !c.favorite} : c))
    );
  };

  const removeContact = (id: string) => {
    onChangeContacts(contacts.filter((c) => c.id !== id));
  };

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col gap-5 pb-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        {/* Bluetooth Headset Manager */}
        <section className="bg-[#14171D] border border-white/[0.08] rounded-3xl p-6 flex flex-col justify-between gap-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                  connected ? 'bg-emerald-500/15 text-emerald-400' : 'bg-[#1C2029] text-amber-400'
                }`}
              >
                <Bluetooth className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-xl font-semibold text-white truncate">
                  {device ? device.name : 'Headset Bluetooth'}
                </h2>
                <p className="text-xs text-slate-400">
                  {connected ? 'Siap dipakai' : 'Belum terhubung'}
                  {device?.batteryLevel != null ? ` · Baterai headset ${device.batteryLevel}%` : ''}
                  {phoneBattery != null ? ` · Baterai HP ${phoneBattery}%` : ''}
                </p>
              </div>
            </div>
          </div>

          {audioOutputLabel && (
            <div className="text-xs text-slate-300 flex items-center gap-2">
              <Headphones className="w-4 h-4 text-emerald-400" />
              <span>Output audio: {audioOutputLabel}</span>
            </div>
          )}

          {btError && (
            <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200 leading-relaxed">
              {btError}
            </div>
          )}

          {/* Simple 3-Step Classic Headset Flow */}
          <div className="p-3.5 rounded-2xl bg-[#111318] border border-white/[0.06] text-xs text-slate-300 leading-relaxed space-y-1">
            <p className="font-semibold text-white">Cara cepat sambungkan headset:</p>
            <p>1. Hubungkan headset/TWS dari <span className="text-amber-300 font-medium">Pengaturan Bluetooth HP</span> seperti biasa.</p>
            <p>2. Tekan <span className="text-white font-medium">Pilih Output Audio</span> lalu <span className="text-white font-medium">Tes Suara ke Helm</span>.</p>
            <p className="text-slate-400 pt-0.5">Mayoritas intercom & TWS memakai Bluetooth Audio klasik sehingga langsung aktif tanpa perlu scan ulang di browser.</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={onSelectAudioOutput}
              className="min-h-[54px] rounded-2xl bg-amber-500 hover:bg-amber-400 text-[#0A0B0E] font-display font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <Volume2 className="w-4 h-4" />
              Pilih Output Audio
            </button>

            <button
              type="button"
              onClick={() => {
                playHeadsetChime();
                speakIndonesian('Tes audio headset helm berhasil. Selamat berkendara dan tetap fokus di jalan.');
              }}
              className="min-h-[54px] rounded-2xl bg-[#1C2029] hover:bg-[#252A36] border border-white/10 text-white font-display font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <Headphones className="w-4 h-4 text-emerald-400" />
              Tes Suara ke Helm
            </button>
          </div>

          {/* Detected audio devices quick tap list */}
          {audioOutputs.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {audioOutputs.slice(0, 4).map((out) => (
                <button
                  key={out.id}
                  type="button"
                  onClick={() => onMarkManualPaired(out.label)}
                  className="min-h-[36px] px-3 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 text-emerald-300 text-[11px] font-medium truncate max-w-full"
                >
                  Pakai: {out.label}
                </button>
              ))}
            </div>
          )}

          {/* Quick Label & Secondary BLE Scan */}
          <div className="flex flex-col gap-2.5 pt-3 border-t border-white/[0.06]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-400 mr-1">Label cepat:</span>
              {['TWS Helm', 'Ejeas V6', 'Cardo', 'Sena', 'Kabel'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onMarkManualPaired(preset)}
                  className="min-h-[32px] px-2.5 rounded-lg bg-[#1C2029] hover:bg-[#252A36] text-[11px] text-slate-200 font-medium"
                >
                  {preset}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                onMarkManualPaired(manualName);
                setManualName('');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="Nama headset lain..."
                className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#1C2029] border border-white/10 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                className="min-h-[42px] px-4 rounded-xl bg-[#1C2029] hover:bg-[#252A36] border border-white/10 text-xs font-semibold text-amber-400 whitespace-nowrap"
              >
                Simpan
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onConnectBluetooth}
                disabled={connecting}
                className="min-h-[38px] px-3 rounded-xl bg-white/5 hover:bg-white/10 text-[11px] text-slate-300 flex items-center gap-1.5"
              >
                <Bluetooth className="w-3.5 h-3.5" />
                {connecting ? 'Memindai BLE...' : webBluetoothSupported ? 'Scan BLE (opsional)' : 'Info Web Bluetooth'}
              </button>
              {connected && (
                <button
                  type="button"
                  onClick={onDisconnectBluetooth}
                  className="min-h-[38px] px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-[11px] font-medium text-rose-300"
                >
                  Putuskan Status
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Auto-Answer Phone Settings */}
        <section className="bg-[#14171D] border border-white/[0.08] rounded-3xl p-6 flex flex-col justify-between gap-5">
          <div>
            <h2 className="font-display text-xl font-semibold text-white">
              Angkat Telepon Otomatis
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Saat ada panggilan masuk ketika berkendara, suara diumumkan ke headset lalu diangkat otomatis sesuai jeda waktu.
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={() =>
                onChangeAutoAnswer({...autoAnswer, enabled: !autoAnswer.enabled})
              }
              className="min-h-[56px] px-4 rounded-2xl bg-[#1C2029] hover:bg-[#252A36] flex items-center justify-between text-sm text-white"
            >
              <span className="font-medium">Otomatis angkat panggilan</span>
              <span
                className={`font-semibold text-xs px-3 py-1.5 rounded-xl ${
                  autoAnswer.enabled
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : 'bg-white/5 text-slate-400'
                }`}
              >
                {autoAnswer.enabled ? 'Aktif' : 'Nonaktif'}
              </span>
            </button>

            <div className="flex items-center justify-between gap-3 px-1">
              <span className="text-xs text-slate-300">Jeda sebelum diangkat</span>
              <div className="flex items-center gap-1 p-1 bg-[#1C2029] rounded-xl">
                {([3, 5, 10] as const).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => onChangeAutoAnswer({...autoAnswer, delaySeconds: sec})}
                    className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold font-telemetry transition-colors ${
                      autoAnswer.delaySeconds === sec
                        ? 'bg-amber-500 text-[#0A0B0E]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {sec}d
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                onChangeAutoAnswer({
                  ...autoAnswer,
                  favoritesOnly: !autoAnswer.favoritesOnly,
                })
              }
              className="min-h-[48px] px-4 rounded-2xl bg-[#1C2029] hover:bg-[#252A36] flex items-center justify-between text-xs text-slate-200"
            >
              <span>Filter pemanggil</span>
              <span className="font-semibold text-amber-400">
                {autoAnswer.favoritesOnly ? 'Kontak Favorit Saja' : 'Semua Nomor'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                onChangeAutoAnswer({
                  ...autoAnswer,
                  announceVoice: !autoAnswer.announceVoice,
                })
              }
              className="min-h-[48px] px-4 rounded-2xl bg-[#1C2029] hover:bg-[#252A36] flex items-center justify-between text-xs text-slate-200"
            >
              <span>Sebutkan nama penelepon di headset</span>
              <span className={autoAnswer.announceVoice ? 'text-emerald-400 font-semibold' : 'text-slate-400'}>
                {autoAnswer.announceVoice ? 'Aktif' : 'Nonaktif'}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onSimulateCall()}
            className="min-h-[56px] w-full rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-[#052E16] font-display font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <PhoneIncoming className="w-5 h-5" />
            Uji Simulasi Panggilan Masuk
          </button>
        </section>
      </div>

      {/* Mode Lokal / Bluetooth Dual Check & Pengingat Hotspot Boncengan */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <section className="bg-[#14171D] border border-white/[0.08] rounded-3xl p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-semibold text-white">
                Cek Dual Audio Bluetooth
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Periksa berapa perangkat speaker dan mikrofon yang terbaca di browser HP saat ini.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void runDualCheck()}
              disabled={checkingDevices}
              className="min-h-[44px] px-4 rounded-xl bg-[#1C2029] hover:bg-[#252A36] border border-white/10 text-amber-400 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingDevices ? 'animate-spin' : ''}`} />
              Cek Perangkat
            </button>
          </div>

          {hasCheckedDevices ? (
            <div className="flex flex-col gap-3 text-xs">
              <div className="p-3 rounded-2xl bg-[#1C2029] flex flex-col gap-1.5">
                <span className="font-semibold text-white">
                  Output Audio terdeteksi ({audioOutputs.length})
                </span>
                {audioOutputs.length > 0 ? (
                  <ul className="text-slate-300 space-y-1">
                    {audioOutputs.map((o) => (
                      <li key={o.id} className="truncate">· {o.label}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-slate-400">
                    Browser hanya menampilkan output default sistem.
                  </p>
                )}
              </div>

              <div className="p-3 rounded-2xl bg-[#1C2029] flex flex-col gap-1.5">
                <span className="font-semibold text-white">
                  Mikrofon terdeteksi ({audioInputs.length})
                </span>
                {audioInputs.length > 0 ? (
                  <ul className="text-slate-300 space-y-1">
                    {audioInputs.map((m) => (
                      <li key={m.id} className="truncate">· {m.label}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-slate-400">
                    Izinkan mikrofon di browser agar nama headset tampil.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-400 leading-relaxed">
              Tekan <span className="text-slate-200 font-medium">Cek Perangkat</span> setelah headset Bluetooth tersambung. Ingat: sistem HP umumnya hanya mengaktifkan 1 mikrofon Bluetooth dalam satu waktu.
            </p>
          )}
        </section>

        <section className="bg-[#14171D] border border-white/[0.08] rounded-3xl p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-sky-500/15 text-sky-400 flex items-center justify-center shrink-0">
              <Wifi className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-lg font-semibold text-white">
                Pengingat Hotspot Boncengan
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Hemat tanpa beli intercom helm mahal saat berboncengan atau konvoi.
              </p>
            </div>
          </div>

          <ol className="text-xs text-slate-300 leading-relaxed space-y-1.5 list-decimal list-inside">
            <li>Nyalakan <span className="text-white font-medium">Hotspot Wi-Fi</span> di HP utama jika HP penumpang tidak ada kuota.</li>
            <li>Hubungkan masing-masing headset/TWS ke HP masing-masing.</li>
            <li>Buka <span className="text-white font-medium">MotoLink</span> di kedua HP → masuk room <span className="font-telemetry text-amber-400">{roomCode}</span>.</li>
            <li>Aktifkan <span className="text-white font-medium">VOX Bicara Otomatis</span> untuk ngobrol dua arah, lihat posisi teman di peta, dan berbagi rute/musik.</li>
          </ol>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => void handleShareRoomInvite()}
              className="min-h-[46px] rounded-2xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 font-display font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              Bagikan
            </button>
            <button
              type="button"
              onClick={() => void handleCopyRoomInvite()}
              className="min-h-[46px] rounded-2xl bg-[#1C2029] hover:bg-[#252A36] border border-white/10 text-slate-200 font-display font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedCode ? 'Disalin!' : 'Salin Link'}
            </button>
            <a
              href={roomWhatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[46px] rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 font-display font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              WhatsApp
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </section>
      </div>

      {/* Google Assistant & Baca Notifikasi via Headset */}
      <section className="bg-[#14171D] border border-white/[0.08] rounded-3xl p-6 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
              <Mic className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-lg font-semibold text-white">
                Google Assistant · Baca Notifikasi Headset
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Izin sistem Android hanya perlu diaktifkan sekali di Google Assistant agar perintah suara{' '}
                <span className="text-amber-300 font-medium">&ldquo;Ok Google, baca notifikasi&rdquo;</span>{' '}
                aktif lewat headset saat MotoLink terbuka. ({assistantReadyCount}/3 siap)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                playHeadsetChime();
                speakIndonesian(
                  'Untuk membaca notifikasi WhatsApp atau SMS lewat headset, tahan tombol asisten lalu ucapkan: Ok Google, baca notifikasi saya.'
                );
              }}
              className="min-h-[44px] px-4 rounded-xl bg-[#1C2029] hover:bg-[#252A36] border border-white/10 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Volume2 className="w-4 h-4 text-emerald-400" />
              Tes Panduan Suara
            </button>
            <a
              href="https://assistant.google.com/settings/mainscreen"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0A0B0E] text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              Buka Google Assistant
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {[
            {
              key: 'voiceMatch' as const,
              title: '1. Aktifkan "Ok Google"',
              desc: 'Setelan Google Assistant → Hey Google & Voice Match → aktifkan di layar kunci.',
            },
            {
              key: 'spokenNotif' as const,
              title: '2. Baca Notifikasi Lisan',
              desc: 'Setelan Google Assistant → Perangkat → Headset Bluetooth → aktifkan Notifikasi Lisan.',
            },
            {
              key: 'appAccess' as const,
              title: '3. Izin Notifikasi & Balas',
              desc: 'Centang WhatsApp, SMS, & Telegram agar pesan dibacakan dan bisa dibalas pakai suara.',
            },
          ].map((step) => {
            const done = assistantChecks[step.key];
            return (
              <button
                key={step.key}
                type="button"
                onClick={() => toggleAssistantCheck(step.key)}
                className={`p-3.5 rounded-2xl border text-left transition-colors flex flex-col gap-1.5 ${
                  done
                    ? 'bg-emerald-500/10 border-emerald-500/35'
                    : 'bg-[#111318] border-white/[0.06] hover:border-white/15'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-xs font-semibold text-white">
                    {step.title}
                  </span>
                  <span
                    className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
                      done ? 'bg-emerald-500 text-[#052E16]' : 'bg-white/10 text-transparent'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">{step.desc}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Quick Speed-Dial Contacts */}
      <section className="bg-[#14171D] border border-white/[0.08] rounded-3xl p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-semibold text-white">
              Kontak Cepat Berkendara
            </h3>
            <p className="text-xs text-slate-400">
              Ketuk ikon telepon untuk membuka panggilan langsung dari HP
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddContact((v) => !v)}
            className="min-h-[44px] px-4 rounded-xl bg-[#1C2029] hover:bg-[#252A36] text-amber-400 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Tambah
          </button>
        </div>

        {showAddContact && (
          <form
            onSubmit={handleAddContact}
            className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-3 border-t border-white/[0.06]"
          >
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nama kontak"
              className="min-h-[44px] px-3 rounded-xl bg-[#1C2029] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-500"
            />
            <input
              type="tel"
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              placeholder="Nomor telepon"
              className="min-h-[44px] px-3 rounded-xl bg-[#1C2029] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-500"
            />
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Label (mis. Keluarga)"
              className="min-h-[44px] px-3 rounded-xl bg-[#1C2029] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-500"
            />
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-amber-500 text-[#0A0B0E] text-xs font-semibold"
            >
              Simpan Kontak
            </button>
          </form>
        )}

        <div className="divide-y divide-white/[0.06]">
          {contacts.map((contact) => (
            <div
              key={contact.id}
              className="py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => toggleFavorite(contact.id)}
                  aria-label="Tandai favorit"
                  className="w-10 h-10 rounded-xl bg-[#1C2029] flex items-center justify-center shrink-0"
                >
                  <Star
                    className={`w-4 h-4 ${
                      contact.favorite ? 'text-amber-400 fill-amber-400' : 'text-slate-500'
                    }`}
                  />
                </button>
                <div className="min-w-0">
                  <div className="font-display text-sm font-semibold text-white truncate">
                    {contact.name}
                  </div>
                  <div className="text-xs text-slate-400 font-telemetry">
                    {contact.phone} · <span className="font-sans">{contact.label}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onSimulateCall(contact)}
                  className="min-h-[42px] px-3 rounded-xl bg-[#1C2029] hover:bg-[#252A36] text-xs text-slate-200 font-medium"
                >
                  Uji Masuk
                </button>
                <a
                  href={`tel:${contact.phone.replace(/\s+/g, '')}`}
                  className="min-h-[42px] px-4 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Phone className="w-3.5 h-3.5" />
                  Telepon
                </a>
                <button
                  type="button"
                  onClick={() => removeContact(contact.id)}
                  aria-label={`Hapus ${contact.name}`}
                  className="w-10 h-10 rounded-xl hover:bg-rose-500/15 text-slate-400 hover:text-rose-400 flex items-center justify-center"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
