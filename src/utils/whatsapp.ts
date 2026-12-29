export function normalizeIndoPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function buildWhatsappChatUrl(phone?: string, message?: string): string {
  const cleanPhone = phone ? normalizeIndoPhone(phone) : '';
  const encodedText = message ? encodeURIComponent(message.trim()) : '';

  if (cleanPhone && encodedText) {
    return `https://wa.me/${cleanPhone}?text=${encodedText}`;
  }
  if (cleanPhone) {
    return `https://wa.me/${cleanPhone}`;
  }
  if (encodedText) {
    return `https://api.whatsapp.com/send?text=${encodedText}`;
  }
  return 'https://api.whatsapp.com/send';
}

export function openExternalActionUrl(url: string) {
  try {
    const a = document.createElement('a');
    a.href = url;
    if (!url.startsWith('tel:') && !url.startsWith('whatsapp:')) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } catch {
    // Fallback handled by visible action button in UI
  }
}
