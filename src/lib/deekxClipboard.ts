/** Deekx ID + parola panosu. */

export type ParsedDeekxCreds = {
  id: string;
  password: string;
};

/** Panoya yazılacak tek satır: `id:pass` */
export function formatDeekxCreds(id: string, password: string): string {
  const cleanId = id.replace(/\D/g, '');
  const pass = password.trim();
  if (!cleanId) return '';
  if (!pass) return cleanId;
  return `${cleanId}:${pass}`;
}

/**
 * Yapıştırılan metni ayrıştır.
 * Destek: `id:pass`, `id/pass`, `deekx://id/pass`, `deekx:id:pass`, iki satır, yalnız id.
 */
export function parseDeekxCreds(raw: string): ParsedDeekxCreds {
  const text = (raw || '').trim();
  if (!text) return { id: '', password: '' };

  let s = text;
  if (/^deekx:\/\//i.test(s)) {
    s = s.replace(/^deekx:\/\//i, '');
  } else if (/^deekx:/i.test(s)) {
    s = s.replace(/^deekx:/i, '');
  }

  const lines = s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length >= 2) {
    return {
      id: lines[0]!.replace(/\D/g, ''),
      password: lines[1]!,
    };
  }

  const one = lines[0] || s;
  const slash = one.match(/^(\d[\d\s]*)[/:|](.+)$/);
  if (slash) {
    return {
      id: slash[1]!.replace(/\D/g, ''),
      password: slash[2]!.trim(),
    };
  }

  // `360991696:482917` veya boşluklu id + : pass
  const colon = one.match(/^([\d\s]+)[:|](.+)$/);
  if (colon) {
    return {
      id: colon[1]!.replace(/\D/g, ''),
      password: colon[2]!.trim(),
    };
  }

  return { id: one.replace(/\D/g, ''), password: '' };
}
