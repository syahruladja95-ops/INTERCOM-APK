export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-_]/g, '').slice(0, 24);
}

export function getRoomShareUrl(roomCode: string): string {
  const code = normalizeRoomCode(roomCode);
  if (typeof window === 'undefined') {
    return code ? `?room=${encodeURIComponent(code)}` : '';
  }
  const base = `${window.location.origin}${window.location.pathname}`;
  return code ? `${base}?room=${encodeURIComponent(code)}` : base;
}

export function getRoomInviteText(roomCode: string): string {
  const code = normalizeRoomCode(roomCode);
  const url = getRoomShareUrl(code);
  return `Gabung ke room MotoLink "${code}" untuk ngobrol suara langsung, pantau posisi rider, dan berbagi rute/musik:\n${url}`;
}

export function getRoomWhatsappUrl(roomCode: string): string {
  return `https://wa.me/?text=${encodeURIComponent(getRoomInviteText(roomCode))}`;
}

export async function copyRoomShareUrl(roomCode: string): Promise<boolean> {
  const url = getRoomShareUrl(roomCode);
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const input = document.createElement('input');
    input.value = url;
    document.body.appendChild(input);
    input.select();
    document.execCommand('copy');
    document.body.removeChild(input);
    return true;
  } catch {
    return false;
  }
}

export async function shareRoomLink(roomCode: string): Promise<'shared' | 'copied'> {
  const code = normalizeRoomCode(roomCode);
  const url = getRoomShareUrl(code);
  const text = `Gabung ke room MotoLink "${code}" untuk ngobrol suara langsung, lihat posisi rider, dan berbagi rute/musik:`;

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: `MotoLink · Room ${code}`,
        text,
        url,
      });
      return 'shared';
    } catch {
      // User cancelled or share rejected -> fall back to copying link
    }
  }

  await copyRoomShareUrl(code);
  return 'copied';
}
