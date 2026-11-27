/** Redes sociais do cartão digital: só links https das próprias redes (ou do site do corretor). */
export const SOCIALS = {
  instagram: { label: 'Instagram', hosts: ['instagram.com'], base: 'https://instagram.com/' },
  site: { label: 'Site', hosts: null, base: '' },
  facebook: { label: 'Facebook', hosts: ['facebook.com', 'fb.com'], base: 'https://facebook.com/' },
  linkedin: { label: 'LinkedIn', hosts: ['linkedin.com'], base: 'https://linkedin.com/in/' },
  youtube: { label: 'YouTube', hosts: ['youtube.com', 'youtu.be'], base: 'https://youtube.com/@' },
  tiktok: { label: 'TikTok', hosts: ['tiktok.com'], base: 'https://tiktok.com/@' },
  x: { label: 'X', hosts: ['x.com', 'twitter.com'], base: 'https://x.com/' },
  telegram: { label: 'Telegram', hosts: ['t.me', 'telegram.me'], base: 'https://t.me/' },
} as const;
export type SocialKind = keyof typeof SOCIALS;
export const SOCIAL_KINDS = Object.keys(SOCIALS) as SocialKind[];

/** Aceita "@usuario", "usuario", "instagram.com/usuario" ou o link completo. Retorna '' (vazio), a URL https ou null (inválido). */
export function normalizeSocial(kind: SocialKind, raw: string): string | null {
  const v = String(raw ?? '').trim();
  if (!v) return '';
  const def = SOCIALS[kind];
  let urlStr: string;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) { if (!/^https?:\/\//i.test(v)) return null; urlStr = v; }
  else if (v.includes('.') && !v.startsWith('@')) urlStr = 'https://' + v;
  else if (def.base && /^@?[A-Za-z0-9._-]{1,60}$/.test(v)) urlStr = def.base + v.replace(/^@/, '');
  else return null;
  let u: URL;
  try { u = new URL(urlStr); } catch { return null; }
  if (u.username || u.password) return null;
  u.protocol = 'https:';
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (def.hosts && !def.hosts.some((h) => host === h || host.endsWith('.' + h))) return null;
  if (!host.includes('.')) return null;
  const out = u.toString();
  return out.length <= 200 ? out : null;
}

export function socialList(raw: unknown): { kind: SocialKind; label: string; url: string }[] {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return SOCIAL_KINDS.flatMap((k) => { const u = typeof o[k] === 'string' ? normalizeSocial(k, o[k] as string) : ''; return u ? [{ kind: k, label: SOCIALS[k].label, url: u }] : []; });
}
