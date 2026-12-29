let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

/** Play a short two-tone helmet headset chime to verify Bluetooth audio output. */
export function playHeadsetChime() {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const tones = [587.33, 880.0];
  tones.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + i * 0.14);
    gain.gain.setValueAtTime(0.001, now + i * 0.14);
    gain.gain.exponentialRampToValueAtTime(0.18, now + i * 0.14 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + i * 0.14);
    osc.stop(now + i * 0.14 + 0.26);
  });
}

/** Play crisp PTT walkie-talkie beep when starting or releasing microphone. */
export function playPttBeep(mode: 'start' | 'end') {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  if (mode === 'start') {
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(990, now + 0.06);
  } else {
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.09);
  }
  gain.gain.setValueAtTime(0.12, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.11);
}

/** Start a gentle repeating ringtone chime and return a stop function. */
export function startRingtone(): () => void {
  let stopped = false;
  const ringOnce = () => {
    if (stopped) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.11);
      gain.gain.setValueAtTime(0.001, now + i * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.3);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 0.32);
    });
  };
  ringOnce();
  const timer = window.setInterval(ringOnce, 1800);
  return () => {
    stopped = true;
    window.clearInterval(timer);
  };
}

/** Speak text in Bahasa Indonesia through the active audio route / Bluetooth headset. */
export function speakIndonesian(text: string, interrupt = true) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    if (interrupt) {
      window.speechSynthesis.cancel();
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'id-ID';
    utterance.rate = 1.02;
    utterance.pitch = 1.0;
    const voices = window.speechSynthesis.getVoices();
    const idVoice = voices.find((v) => v.lang.toLowerCase().startsWith('id'));
    if (idVoice) {
      utterance.voice = idVoice;
    }
    window.speechSynthesis.speak(utterance);
  } catch {
    // Gracefully ignore speech synthesis errors on restricted browsers
  }
}

/** Ambient background ride synthesizer (zero-network, zero-ad, plays smoothly with screen off). */
export class AmbientRidePlayer {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private oscillators: OscillatorNode[] = [];
  private noiseSource: AudioBufferSourceNode | null = null;
  private playing = false;
  private currentPreset = 0;

  readonly presets = [
    {title: 'Night Cruise Warm Pad', artist: 'Audio Fokus Jalan Malam', freq: 110, chord: [1, 1.5, 2]},
    {title: 'Sunrise Highway Lo-Fi', artist: 'Audio Touring Pagi', freq: 130.81, chord: [1, 1.25, 1.5]},
    {title: 'Rain Visor Calm Noise', artist: 'Audio Tenang Fokus Helm', freq: 98, chord: [1, 1.5, 1.78]},
  ];

  start(presetIndex = this.currentPreset) {
    this.stop();
    this.currentPreset = presetIndex % this.presets.length;
    const preset = this.presets[this.currentPreset];
    const ctx = getAudioContext();
    if (!ctx) return;
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + 0.8);
    master.connect(ctx.destination);
    this.gainNode = master;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, ctx.currentTime);
    filter.connect(master);

    this.oscillators = preset.chord.map((ratio, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(preset.freq * ratio, ctx.currentTime);
      g.gain.setValueAtTime(idx === 0 ? 0.5 : 0.18, ctx.currentTime);
      osc.connect(g);
      g.connect(filter);
      osc.start();
      return osc;
    });

    // Subtle soft filtered wind/rain texture
    const bufferSize = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.12;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.setValueAtTime(280, ctx.currentTime);
    noiseFilter.Q.setValueAtTime(0.7, ctx.currentTime);
    noise.connect(noiseFilter);
    noiseFilter.connect(master);
    noise.start();
    this.noiseSource = noise;
    this.playing = true;

    this.updateMediaSession(preset.title, preset.artist, 'playing');
  }

  stop() {
    if (this.oscillators.length > 0) {
      this.oscillators.forEach((o) => {
        try {
          o.stop();
          o.disconnect();
        } catch {
          // ignore
        }
      });
      this.oscillators = [];
    }
    if (this.noiseSource) {
      try {
        this.noiseSource.stop();
        this.noiseSource.disconnect();
      } catch {
        // ignore
      }
      this.noiseSource = null;
    }
    if (this.gainNode) {
      try {
        this.gainNode.disconnect();
      } catch {
        // ignore
      }
      this.gainNode = null;
    }
    this.playing = false;
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'paused';
    }
  }

  setVolume(vol: number) {
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setTargetAtTime(Math.max(0.001, Math.min(0.4, vol * 0.35)), this.ctx.currentTime, 0.08);
    }
  }

  isPlaying() {
    return this.playing;
  }

  getPreset() {
    return this.presets[this.currentPreset];
  }

  getPresetIndex() {
    return this.currentPreset;
  }

  private updateMediaSession(title: string, artist: string, state: 'playing' | 'paused') {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist,
      album: 'MotoLink Audio Layar Mati',
    });
    navigator.mediaSession.playbackState = state;
  }
}

export function extractYoutubeId(input: string): string | undefined {
  const trimmed = input.trim();
  if (!trimmed) return undefined;
  const watchMatch = trimmed.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
  if (watchMatch) return watchMatch[1];
  const shortMatch = trimmed.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/);
  if (shortMatch) return shortMatch[1];
  const embedMatch = trimmed.match(/youtube\.com\/embed\/([a-zA-Z0-9_-]{11})/);
  if (embedMatch) return embedMatch[1];
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  return undefined;
}
