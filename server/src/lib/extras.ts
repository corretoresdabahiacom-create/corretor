/** Recursos públicos extras do imóvel: tour 360°, "o que tem perto", horários de visita e preço médio do bairro. */

// ---------- tour virtual 360° ----------
/** Aceita só serviços conhecidos e devolve o endereço para incorporar (iframe). null = link não suportado. */
export function tourEmbed(raw: unknown): string | null {
  let u: URL;
  let str = String(raw ?? '').trim();
  const ifr = /<iframe[^>]*\ssrc=["']([^"']+)["']/i.exec(str); // aceita o código <iframe> copiado do Google Maps
  if (ifr) str = ifr[1].replace(/&amp;/g, '&');
  try { u = new URL(str); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  const h = u.hostname.toLowerCase();
  if (h === 'my.matterport.com' && u.pathname.replace(/\/$/, '') === '/show') {
    const m = u.searchParams.get('m');
    return m && /^[\w-]{6,30}$/.test(m) ? `https://my.matterport.com/show/?m=${m}&play=0&qs=1` : null;
  }
  if (h === 'kuula.co' || h === 'www.kuula.co') {
    const m = /^\/share\/(collection\/)?([\w-]{3,30})\/?$/.exec(u.pathname);
    return m ? `https://kuula.co/share/${m[1] ?? ''}${m[2]}?logo=0&info=0&fs=1&vr=1&thumbs=1` : null;
  }
  if (h === 'momento360.com' || h === 'www.momento360.com') {
    const m = /^\/e\/(u\/)?([\w-]{6,60})\/?$/.exec(u.pathname);
    return m ? `https://momento360.com/e/${m[1] ?? ''}${m[2]}` : null;
  }
  if ((h === 'www.google.com' || h === 'google.com') && u.pathname === '/maps/embed') {
    const pb = u.searchParams.get('pb');
    return pb && /^[\w!.:%*-]{10,2000}$/.test(pb) ? `https://www.google.com/maps/embed?pb=${pb}` : null;
  }
  return null;
}
export const TOUR_FRAME_SRC = ['https://my.matterport.com', 'https://kuula.co', 'https://momento360.com', 'https://www.google.com'];

// ---------- o que tem perto (OpenStreetMap / Overpass) ----------
export type NearbyItem = { name: string; dist: number };
export type Nearby = { cats: { key: string; label: string; count: number; items: NearbyItem[] }[]; radius: number };
const CATS: { key: string; label: string; test: (t: Record<string, string>) => boolean }[] = [
  { key: 'educacao', label: 'Escolas e creches', test: (t) => /^(school|kindergarten|college|university)$/.test(t.amenity ?? '') },
  { key: 'mercado', label: 'Mercados e padarias', test: (t) => /^(supermarket|convenience|bakery|greengrocer)$/.test(t.shop ?? '') },
  { key: 'saude', label: 'Saúde e farmácias', test: (t) => /^(pharmacy|hospital|clinic|doctors)$/.test(t.amenity ?? '') },
  { key: 'transporte', label: 'Transporte', test: (t) => t.highway === 'bus_stop' || /^(station|subway_entrance|tram_stop|halt)$/.test(t.railway ?? '') || t.amenity === 'bus_station' },
  { key: 'lazer', label: 'Parques e academias', test: (t) => /^(park|fitness_centre|sports_centre|playground)$/.test(t.leisure ?? '') },
  { key: 'servicos', label: 'Bancos e restaurantes', test: (t) => /^(bank|restaurant|cafe)$/.test(t.amenity ?? '') },
];
export function haversine(a: [number, number], b: [number, number]) {
  const R = 6371000, r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLng = (b[1] - a[1]) * r;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
export function overpassQuery(lat: number, lng: number, radius = 1000) {
  const a = `(around:${radius},${lat},${lng})`;
  return `[out:json][timeout:12];(nwr${a}[amenity~"^(school|kindergarten|college|university|pharmacy|hospital|clinic|doctors|bus_station|bank|restaurant|cafe)$"];nwr${a}[shop~"^(supermarket|convenience|bakery|greengrocer)$"];node${a}[highway=bus_stop];nwr${a}[railway~"^(station|subway_entrance|tram_stop|halt)$"];nwr${a}[leisure~"^(park|fitness_centre|sports_centre|playground)$"];);out center 400;`;
}
/** Agrupa a resposta do Overpass em categorias, com os 3 mais próximos que têm nome. */
export function groupNearby(json: any, lat: number, lng: number, radius = 1000): Nearby {
  const els: any[] = Array.isArray(json?.elements) ? json.elements : [];
  const cats = CATS.map((c) => {
    const hits = els.filter((e) => e?.tags && c.test(e.tags)).map((e) => {
      const la = Number(e.lat ?? e.center?.lat), lo = Number(e.lon ?? e.center?.lon);
      return Number.isFinite(la) && Number.isFinite(lo) ? { name: String(e.tags.name ?? '').trim().slice(0, 80), dist: Math.round(haversine([lat, lng], [la, lo])) } : null;
    }).filter((h): h is NearbyItem => !!h && h.dist <= radius * 1.05);
    const seen = new Set<string>();
    const items = hits.filter((h) => h.name).sort((a, b) => a.dist - b.dist).filter((h) => (seen.has(h.name.toLowerCase()) ? false : (seen.add(h.name.toLowerCase()), true))).slice(0, 3);
    return { key: c.key, label: c.label, count: hits.length, items };
  }).filter((c) => c.count > 0);
  return { cats, radius };
}
export async function fetchNearby(lat: number, lng: number, fetcher: typeof fetch = fetch): Promise<Nearby | null> {
  const res = await fetcher('https://overpass-api.de/api/interpreter', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'ImobFlow/0.1 (imoveis)' },
    body: new URLSearchParams({ data: overpassQuery(lat, lng) }).toString(), signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) return null;
  return groupNearby(await res.json(), lat, lng);
}

// ---------- horários de visita ----------
// Horário de Brasília (sem horário de verão desde 2019). Cada corretor define os próprios dias e horas.
export type VisitHours = { enabled: boolean; days: Record<string, [string, string] | null>; duration: 30 | 45 | 60 | 90; notice: number; gap: number };
export const DEFAULT_VISIT_HOURS: VisitHours = {
  enabled: true, duration: 60, notice: 2, gap: 0,
  days: { 0: null, 1: ['09:00', '18:00'], 2: ['09:00', '18:00'], 3: ['09:00', '18:00'], 4: ['09:00', '18:00'], 5: ['09:00', '18:00'], 6: ['09:00', '13:00'] },
};
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/** Lê a configuração salva (ou o padrão), descartando valores inválidos. */
export function visitHoursOf(raw: any): VisitHours {
  const d = DEFAULT_VISIT_HOURS, r = raw && typeof raw === 'object' ? raw : {};
  const days: VisitHours['days'] = {};
  for (let i = 0; i < 7; i++) {
    const v = r.days && i in r.days ? r.days[i] : d.days[i];
    days[i] = Array.isArray(v) && HM.test(v[0]) && HM.test(v[1]) && mins(v[1]) > mins(v[0]) ? [v[0], v[1]] : null;
  }
  return {
    enabled: r.enabled === undefined ? d.enabled : !!r.enabled, days,
    duration: ([30, 45, 60, 90] as const).includes(r.duration) ? r.duration : d.duration,
    notice: Number.isInteger(r.notice) && r.notice >= 0 && r.notice <= 72 ? r.notice : d.notice,
    gap: Number.isInteger(r.gap) && r.gap >= 0 && r.gap <= 60 ? r.gap : d.gap,
  };
}
const TZ = '-03:00';
export const slotStart = (date: string, time: string) => new Date(`${date}T${time}:00${TZ}`);
/** Horários livres num dia, pela agenda do corretor: tira os ocupados (com intervalo entre visitas) e os sem antecedência mínima. */
export function freeSlots(date: string, busy: { starts_at: any; ends_at: any }[], now = new Date(), cfg: VisitHours = DEFAULT_VISIT_HOURS): string[] {
  if (!cfg.enabled || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
  const d = new Date(`${date}T12:00:00${TZ}`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== date) return [];
  const win = cfg.days[d.getUTCDay()];
  if (!win) return [];
  const out: string[] = [], step = cfg.duration, gap = cfg.gap * 60000;
  for (let m = mins(win[0]); m + step <= mins(win[1]); m += step) {
    const s = slotStart(date, hm(m)), e = new Date(s.getTime() + step * 60000);
    if (s.getTime() < now.getTime() + cfg.notice * 3600000) continue;
    if (busy.some((b) => new Date(b.starts_at).getTime() < e.getTime() + gap && new Date(b.ends_at).getTime() + gap > s.getTime())) continue;
    out.push(hm(m));
  }
  return out;
}

// ---------- preço médio do bairro (com os próprios anúncios) ----------
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const key = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
export type Market = { hoods: Record<string, { name: string; city: string; m2: number; n: number }>; cities: Record<string, { name: string; m2: number; n: number }> };
/** Mediana de R$/m² de venda por bairro e por cidade; só com 3 ou mais anúncios (menos que isso não é média confiável). */
export function marketStats(rows: any[], min = 3): Market {
  const byHood = new Map<string, { name: string; city: string; v: number[] }>(), byCity = new Map<string, { name: string; v: number[] }>();
  for (const r of rows) {
    const p = Number(r.price_sale), a = Number(r.area_total);
    if (!r.show_price || !(r.purposes ?? []).includes('venda') || r.area_unit !== 'm2' || !(p > 0) || !(a >= 10) || r.kind === 'rural') continue;
    const v = p / a;
    if (r.city) { const k = key(r.city); const c = byCity.get(k) ?? { name: String(r.city), v: [] as number[] }; c.v.push(v); byCity.set(k, c); }
    if (r.neighborhood) { const k = `${key(r.neighborhood)}|${key(r.city)}`; const h = byHood.get(k) ?? { name: String(r.neighborhood), city: String(r.city ?? ''), v: [] as number[] }; h.v.push(v); byHood.set(k, h); }
  }
  const hoods: Market['hoods'] = {}, cities: Market['cities'] = {};
  for (const [k, h] of byHood) if (h.v.length >= min) hoods[k] = { name: h.name, city: h.city, m2: Math.round(median(h.v)), n: h.v.length };
  for (const [k, c] of byCity) if (c.v.length >= min) cities[k] = { name: c.name, m2: Math.round(median(c.v)), n: c.v.length };
  return { hoods, cities };
}
export const hoodMarket = (m: Market, hood: unknown, city: unknown) => m.hoods[`${key(hood)}|${key(city)}`] ?? null;
