import type {Contact, TabId} from '../types';
import {normalizeIndoPhone} from './whatsapp';

export type ParsedVoiceCommand =
  | {type: 'open_whatsapp'}
  | {type: 'new_whatsapp_chat'; contact?: Contact; phone?: string; message?: string}
  | {type: 'dial_phone'; contact?: Contact; phone: string}
  | {type: 'open_tab'; tab: TabId; label: string}
  | {type: 'navigate_query'; query: string}
  | {type: 'screen_off'}
  | {type: 'read_last_message'}
  | {type: 'simulate_call'}
  | {type: 'power_off'}
  | {type: 'answer_whatsapp_info'}
  | {type: 'notification_info'}
  | {type: 'unknown'; raw: string};

function extractPhoneDigits(text: string): string {
  const match = text.match(/(?:\+?62|0)\s*8[\d\s-]{6,14}/);
  if (match) return normalizeIndoPhone(match[0]);
  const rawDigits = text.replace(/[\s-]/g, '').match(/\d{9,15}/);
  return rawDigits ? normalizeIndoPhone(rawDigits[0]) : '';
}

function findMatchingContact(text: string, contacts: Contact[]): Contact | undefined {
  const lower = text.toLowerCase();
  // Exact full name match first
  const exact = contacts.find((c) => lower.includes(c.name.toLowerCase()));
  if (exact) return exact;

  // Match significant tokens (name parts separated by spaces/slashes/parens)
  for (const contact of contacts) {
    const tokens = contact.name
      .toLowerCase()
      .split(/[\s/(),.-]+/)
      .filter((t) => t.length >= 3);
    if (tokens.some((tok) => new RegExp(`\\b${tok}\\b`, 'i').test(lower))) {
      return contact;
    }
    const labelTokens = contact.label
      .toLowerCase()
      .split(/[\s/(),.-]+/)
      .filter((t) => t.length >= 4);
    if (labelTokens.some((tok) => new RegExp(`\\b${tok}\\b`, 'i').test(lower))) {
      return contact;
    }
  }
  return undefined;
}

function extractMessageAfterContact(
  rawText: string,
  contact?: Contact
): string | undefined {
  const lower = rawText.toLowerCase();
  const explicitMarkers = [' pesan ', ' isi ', ' bilang ', ' katakan ', ' teks ', ' tulis '];
  for (const marker of explicitMarkers) {
    const idx = lower.indexOf(marker);
    if (idx !== -1) {
      const msg = rawText.slice(idx + marker.length).trim();
      if (msg) return msg;
    }
  }

  if (contact) {
    const tokens = contact.name
      .toLowerCase()
      .split(/[\s/(),.-]+/)
      .filter((t) => t.length >= 3);
    for (const tok of tokens) {
      const match = new RegExp(`\\b${tok}\\b`, 'i').exec(rawText);
      if (match) {
        const after = rawText.slice(match.index + match[0].length).replace(/^[\s,.:;-]+/, '').trim();
        if (after.length >= 2) return after;
      }
    }
  }
  return undefined;
}

export function parseVoiceCommand(rawInput: string, contacts: Contact[]): ParsedVoiceCommand {
  const raw = rawInput.trim();
  const lower = raw.toLowerCase();

  if (!raw) return {type: 'unknown', raw};

  // Explicit check: answering real WhatsApp calls (not allowed for web apps)
  if (
    /(jawab|angkat|terima).*(wa|whatsapp|telpon|telepon|panggilan)/.test(lower)
  ) {
    return {type: 'answer_whatsapp_info'};
  }

  // Explicit check: reading system / WhatsApp notifications
  if (/baca\s*(notifikasi|notif|pesan\s*wa|pesan\s*whatsapp|whatsapp|wa)/.test(lower)) {
    return {type: 'notification_info'};
  }

  // Read last MotoLink room message
  if (/baca\s*(pesan|chat|obrolan)/.test(lower)) {
    return {type: 'read_last_message'};
  }

  // WhatsApp new chat / send message
  if (/(kirim|chat|buat\s*chat|pesan\s*baru|tulis|kirim\s*pesan).*(wa|whatsapp)/.test(lower) ||
      /(wa|whatsapp).*(ke|chat|baru|pesan|kirim)/.test(lower)) {
    const contact = findMatchingContact(raw, contacts);
    const phone = contact?.phone || extractPhoneDigits(raw) || undefined;
    const message = extractMessageAfterContact(raw, contact);
    return {
      type: 'new_whatsapp_chat',
      contact,
      phone,
      message,
    };
  }

  // Open WhatsApp app
  if (/(buka|jalankan|akses)\s*(aplikasi\s*)?(wa|whatsapp)/.test(lower) || lower === 'whatsapp') {
    return {type: 'open_whatsapp'};
  }

  // Normal phone dialer
  if (/^(uji|simulasi|tes)\s*(telpon|telepon|panggilan)/.test(lower)) {
    return {type: 'simulate_call'};
  }
  if (/(telepon|telpon|panggil|call)\s+/.test(lower)) {
    const contact = findMatchingContact(raw, contacts);
    const phone = contact?.phone || extractPhoneDigits(raw);
    if (phone) {
      return {type: 'dial_phone', contact, phone};
    }
  }

  // Turn off app
  if (/(matikan|nonaktifkan|tutup)\s*(aplikasi|motolink|power)/.test(lower) || lower === 'power off') {
    return {type: 'power_off'};
  }

  // OLED Screen off
  if (/(layar\s*mati|mode\s*oled|matikan\s*layar|hemat\s*layar)/.test(lower)) {
    return {type: 'screen_off'};
  }

  // Navigation destination phrase
  const navMatch = lower.match(/(?:navigasi|arahkan|rute|jalan|pergi)\s+(?:ke\s+)(.+)/);
  if (navMatch && navMatch[1].trim().length >= 2) {
    return {type: 'navigate_query', query: navMatch[1].trim()};
  }

  // App tabs
  if (/(maps|peta|navigasi)/.test(lower)) return {type: 'open_tab', tab: 'maps', label: 'Maps'};
  if (/(obrolan|interkom|intercom|room)/.test(lower)) {
    return {type: 'open_tab', tab: 'chat', label: 'Obrolan'};
  }
  if (/(musik|lagu|youtube)/.test(lower)) return {type: 'open_tab', tab: 'music', label: 'Musik'};
  if (/(headset|bluetooth|kontak)/.test(lower)) {
    return {type: 'open_tab', tab: 'bluetooth', label: 'Headset'};
  }
  if (/(pengaturan|setelan|setting)/.test(lower)) {
    return {type: 'open_tab', tab: 'settings', label: 'Pengaturan'};
  }
  if (/(beranda|home|speedometer|spedometer)/.test(lower)) {
    return {type: 'open_tab', tab: 'home', label: 'Beranda'};
  }

  return {type: 'unknown', raw};
}
