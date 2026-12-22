import QRCode from 'qrcode';
import { escXml, onColor, type Brand, logoNameOf } from './brand.js';

export interface CardData { photo?: string | null; socials?: { kind: string; url: string }[]; orgName: string; brand: Brand; logo?: string | null; name: string; title?: string; phone?: string; whatsapp?: string; email?: string; creci?: string; crecUf?: string; url: string; services?: string[]; headline?: 'imobiliaria' | 'corretor' }
const W = 1063, H = 591; // 90 x 50 mm a 300 dpi
const FONT = "font-family=\"Inter, -apple-system, 'SF Pro Display', 'Helvetica Neue', 'DejaVu Sans', Arial, sans-serif\"";
const fit = (s: string, max: number) => (s.length > max ? s.slice(0, max - 1) + '…' : s);
const size = (s: string, base: number, ok: number) => (s.length <= ok ? base : Math.max(base * 0.6, base * ok / s.length));

// ---------- utilidades ----------
const hx = (n: number) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0');
/** Mistura duas cores #rrggbb (t = 0 → a, t = 1 → b). */
export function mix(a: string, b: string, t: number) {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const A = p(a), B = p(b);
  return '#' + A.map((v, i) => hx(v + (B[i]! - v) * t)).join('');
}
const strip = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Verdadeiro quando um nome já contém o outro ("Arnaldo" ⊂ "Arnaldo Lima"): evita escrever a mesma pessoa duas vezes. */
const same = (a?: string, b?: string) => { const x = strip(a ?? ''), y = strip(b ?? ''); return !!x && !!y && (x === y || x.includes(y) || y.includes(x)); };
export const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '•';
/** Quebra um texto em até `lines` linhas de `max` caracteres (a última recebe reticências se faltar espaço). */
function wrap(s: string, max: number, lines = 2) {
  const out: string[] = []; let cur = '';
  for (const w of s.split(/\s+/).filter(Boolean)) {
    if (cur && (cur + ' ' + w).length > max) { out.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
  }
  if (cur) out.push(cur);
  if (out.length > lines) { const keep = out.slice(0, lines); keep[lines - 1] = fit(keep[lines - 1]! + ' ' + out.slice(lines).join(' '), max); return keep; }
  return out.map((l) => fit(l, max + 2));
}

// ícones de traço (24 × 24), no estilo dos símbolos do iOS
export const GLYPH: Record<string, string> = {
  phone: '<path d="M6.6 3h3l1.5 4-2 1.3a10 10 0 0 0 4.6 4.6l1.3-2 4 1.5v3a2.2 2.2 0 0 1-2.4 2.2A15.5 15.5 0 0 1 4.4 5.4 2.2 2.2 0 0 1 6.6 3z"/>',
  wa: '<path d="M20 11.5A8.5 8.5 0 0 1 7.6 19L3.5 20.5 5 16.5A8.5 8.5 0 1 1 20 11.5z"/><path d="M9.2 8.8c.4 2.4 2.4 4.4 4.9 4.9l1.2-1.3-1.9-.9-.9.7a3.6 3.6 0 0 1-1.6-1.6l.7-.9-.9-1.9z"/>',
  mail: '<path d="M5 6h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/><path d="M3.5 8l8.5 6 8.5-6"/>',
  badge: '<path d="M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z"/><circle cx="12" cy="10" r="2.5"/><path d="M7.5 17c.8-2 2.4-3 4.5-3s3.7 1 4.5 3"/>',
  pin: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  // redes sociais: pictogramas simples de traço (estilo de ícones de interface)
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.3 6.7h.01"/>',
  facebook: '<path d="M17.5 3H15a4.5 4.5 0 0 0-4.5 4.5V10H8v4h2.5v7h4v-7H17l.8-4h-3.3V7.5c0-.3.2-.5.5-.5h2.5z"/>',
  linkedin: '<rect x="3" y="9" width="4" height="12"/><circle cx="5" cy="4.8" r="2"/><path d="M10 9h3.8v1.8c.6-1.2 2-2.1 3.7-2.1 3 0 3.5 2 3.5 4.6V21h-4v-6.4c0-1.2-.1-2.2-1.5-2.2s-1.5 1-1.5 2.2V21h-4z"/>',
  youtube: '<path d="M2.5 17a24 24 0 0 1 0-10 2 2 0 0 1 1.4-1.4 50 50 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24 24 0 0 1 0 10 2 2 0 0 1-1.4 1.4 50 50 0 0 1-16.2 0A2 2 0 0 1 2.5 17z"/><path d="m10 15 5-3-5-3z"/>',
  tiktok: '<path d="M9 18V5l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="15" r="2.5"/>',
  x: '<path d="M4.5 4.5l15 15M19.5 4.5l-15 15"/>',
  telegram: '<path d="m21.5 3-7.2 18-3.6-8.2L2.5 9.2z"/><path d="m21.5 3-10.8 9.8"/>',
  site: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18z"/>',
  list: '<path d="M8.5 6.5H20M8.5 12H20M8.5 17.5H20"/><path d="M4.2 6.5h.01M4.2 12h.01M4.2 17.5h.01"/>',
};
const glyph = (k: string, x: number, y: number, s: number, color: string, sw = 1.9) => `<g transform="translate(${x} ${y}) scale(${(s / 24).toFixed(3)})" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${GLYPH[k] ?? GLYPH.pin}</g>`;

export function qrSvgPaths(text: string, x: number, y: number, box: number, color = '#000') {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' }); const n = qr.modules.size; const cell = box / n;
  let d = ''; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.modules.data[r * n + c]) d += `M${(x + c * cell).toFixed(2)} ${(y + r * cell).toFixed(2)}h${cell.toFixed(2)}v${cell.toFixed(2)}h-${cell.toFixed(2)}z`;
  return `<path d="${d}" fill="${color}"/>`;
}
export const plainQrSvg = (text: string, color = '#111827') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300" shape-rendering="crispEdges"><rect width="300" height="300" fill="#fff"/>${qrSvgPaths(text, 20, 20, 260, color)}</svg>`;

/** Fundo do cartão. "Clássico" = branco com um toque da cor da marca; "Moderno" = degradê estilo Clima da Apple; "Minimal" = chapado (melhor para imprimir). */
function backdrop(bg: string, P: string, S: string, flat: boolean, dark: boolean) {
  const g1 = flat ? bg : mix(bg, '#ffffff', dark ? 0.16 : 0);
  const g2 = flat ? bg : dark ? mix(bg, '#000000', 0.34) : mix(bg, P, 0.1);
  return `<defs><linearGradient id="bgG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${g1}"/><stop offset="1" stop-color="${g2}"/></linearGradient>
<radialGradient id="rg" cx=".12" cy="0" r=".95"><stop offset="0" stop-color="#ffffff" stop-opacity=".26"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
<linearGradient id="ac" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${S}"/><stop offset="1" stop-color="${mix(S, '#000000', 0.28)}"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="${bg}"/>${flat ? '' : `<rect width="${W}" height="${H}" fill="url(#bgG)"/>`}${dark && !flat ? `<rect width="${W}" height="${H}" fill="url(#rg)"/>` : ''}`;
}

export function renderCard(side: 'front' | 'back', layout: Brand['card_layout'], d: CardData): string {
  if (layout === 'fluxo') return side === 'back' ? fluxBack(d) : fluxFront(d);
  return side === 'back' ? renderBack(layout, d) : renderFront(layout, d);
}

// ---------- modelo "Fluxo" (personalizado): fundo claro, emblema casa + infinito em degradê, nome em duas cores ----------
/** Emblema: casa (telhado com beiral, paredes, porta e chaminé) apoiada num laço infinito, em degradê.
 *  (cx, cy) é o centro visual do conjunto; w é a largura do laço. Altura total ≈ 0,82·w. */
export function emblemPaths(cx: number, cy: number, w: number, grad: string, colors?: [string, string], d3 = false) {
  const a = w / 2, h = w * 0.17, half = h * 1.2, sw = Math.max(4, w * 0.058);
  const wallH = a * 0.44, roofH = a * 0.42, total = roofH + wallH + half * 2;
  const top = cy - total / 2, eave = top + roofH, base = eave + wallH, ly = base + half; // ly: centro do laço
  const loop = `M${cx},${ly} C${cx + a * 0.35},${ly - h * 1.6} ${cx + a},${ly - h * 1.5} ${cx + a},${ly} C${cx + a},${ly + h * 1.5} ${cx + a * 0.35},${ly + h * 1.6} ${cx},${ly} C${cx - a * 0.35},${ly - h * 1.6} ${cx - a},${ly - h * 1.5} ${cx - a},${ly} C${cx - a},${ly + h * 1.5} ${cx - a * 0.35},${ly + h * 1.6} ${cx},${ly} Z`;
  const ex = a * 0.5, wx = a * 0.34; // beiral e paredes
  const roof = `M${cx - ex},${eave + roofH * 0.12} L${cx},${top} L${cx + ex},${eave + roofH * 0.12}`;
  const walls = `M${cx - wx},${eave - roofH * 0.08} L${cx - wx},${base} M${cx + wx},${eave - roofH * 0.08} L${cx + wx},${base}`;
  const dw = a * 0.11, dh = wallH * 0.58; // porta (retângulo) + janela redonda
  const door = `M${cx - dw},${base} L${cx - dw},${base - dh} L${cx + dw},${base - dh} L${cx + dw},${base}`;
  const win = `M${cx},${eave - roofH * 0.42} m-${a * 0.065},0 a${a * 0.065},${a * 0.065} 0 1 0 ${a * 0.13},0 a${a * 0.065},${a * 0.065} 0 1 0 -${a * 0.13},0`;
  const roofAt = (x: number) => top + (eave + roofH * 0.12 - top) * (x / ex);
  const c1 = a * 0.2, c2 = a * 0.31, cap = top + roofH * 0.18;
  const ch = `M${cx + c1},${roofAt(c1)} L${cx + c1},${cap} L${cx + c2},${cap} L${cx + c2},${roofAt(c2)}`;
  // degradê contínuo da esquerda para a direita do emblema inteiro (e não peça por peça)
  const gid = `${grad}E${Math.round(cx)}${Math.round(cy)}`;
  const st = (c: string) => (c.startsWith('var(') ? `style="stop-color:${c}"` : `stop-color="${c}"`);
  const stops = colors ? `<stop offset="0" ${st(colors[0])}/><stop offset=".4" ${st(colors[0])}/><stop offset=".6" ${st(colors[1])}/><stop offset="1" ${st(colors[1])}/>` : '';
  const body = `<g fill="none" stroke="url(#${gid})" stroke-width="${sw.toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"><path d="${loop}"/><path d="${walls}"/><path d="${roof}"/><path d="${door}" stroke-width="${(sw * 0.8).toFixed(1)}"/><path d="${win}" stroke-width="${(sw * 0.7).toFixed(1)}"/><path d="${ch}" stroke-width="${(sw * 0.8).toFixed(1)}"/></g>`;
  const defs = `<defs><linearGradient id="${gid}" ${colors ? '' : `href="#${grad}" `}gradientUnits="userSpaceOnUse" x1="${(cx - a - sw).toFixed(1)}" y1="0" x2="${(cx + a + sw).toFixed(1)}" y2="0">${stops}</linearGradient></defs>`;
  if (!d3) return `${defs}${body}`;
  // visual 3D: sombra suave no chão, extrusão em camadas escuras e brilho no topo
  const dark = (c: string) => (c.startsWith('var(') ? 'rgba(0,0,0,.45)' : mixHex(c, '#000000', 0.45));
  const dc = colors ? dark(colors[1]) : '#0b3b36', st3 = (dx: number, dy: number, col: string, op = 1) => `<g transform="translate(${dx.toFixed(2)} ${dy.toFixed(2)})" opacity="${op}" fill="none" stroke="${col}" stroke-width="${sw.toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"><path d="${loop}"/><path d="${walls}"/><path d="${roof}"/><path d="${door}" stroke-width="${(sw * 0.8).toFixed(1)}"/><path d="${win}" stroke-width="${(sw * 0.7).toFixed(1)}"/><path d="${ch}" stroke-width="${(sw * 0.8).toFixed(1)}"/></g>`;
  const depth = Math.max(2.5, w * 0.03), layers = [1, 2, 3, 4, 5, 6].map((n) => st3(depth * n / 6 * 0.55, depth * n / 6, dc)).join('');
  const sh = `<g filter="url(#${gid}b)">${st3(depth * 1.6, depth * 2.6, '#000000', 0.28)}</g>`;
  const hi = `<g transform="translate(${(-sw * 0.12).toFixed(2)} ${(-sw * 0.16).toFixed(2)})" fill="none" stroke="#ffffff" stroke-opacity=".38" stroke-width="${(sw * 0.22).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"><path d="${loop}"/><path d="${walls}"/><path d="${roof}"/><path d="${door}" stroke-width="${(sw * 0.8).toFixed(1)}"/><path d="${win}" stroke-width="${(sw * 0.7).toFixed(1)}"/><path d="${ch}" stroke-width="${(sw * 0.8).toFixed(1)}"/></g>`;
  return `${defs}<defs><filter id="${gid}b" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur stdDeviation="${(depth * 0.9).toFixed(1)}"/></filter></defs>${sh}${layers}${body}${hi}`;

}
/** "CRECI/BA nº 31.262": aceita "31.262", "BA 31.262" ou "CRECI/BA 31.262"; a UF vem do texto ou do cadastro do site. */
export function creciLabel(creci?: string, uf?: string) {
  const m = /^\s*(?:creci)?[\s/:-]*(?:([A-Za-z]{2})(?![A-Za-z]))?[\s/:-]*(?:n[º°o.]*\s*)?(.*?)\s*$/i.exec(creci ?? '');
  const num = m?.[2]?.trim(); if (!num) return '';
  const u = (m?.[1] || uf || '').toUpperCase();
  return `CRECI${u ? '/' + u : ''} nº ${num}`;
}
const mixHex = (a: string, b: string, t: number) => { const f = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16); return '#' + [0, 1, 2].map((i) => Math.round(f(a, i) * (1 - t) + f(b, i) * t).toString(16).padStart(2, '0')).join(''); };
/** Divide o nome em duas partes para colorir (2+ palavras: primeira | resto; uma palavra: ao meio). */
export function splitWordmark(name: string): [string, string] {
  const t = name.trim().toUpperCase(), w = t.split(/\s+/);
  if (w.length > 1) return [w[0]!, ' ' + w.slice(1).join(' ')];
  const m = Math.ceil(t.length / 2); return [t.slice(0, m), t.slice(m)];
}
/** Logomarca desenhada na horizontal (emblema + nome em duas cores + slogan), para quando não há logomarca enviada.
 *  Ocupa a caixa (x, y, maxW × h); o nome encolhe para caber. */
export function logoLockup(x: number, y: number, maxW: number, h: number, P: string, S: string, name: string, tag: string, fg: string, id: string) {
  const ew = h / 0.84, tx = x + ew + h * 0.16, room = maxW - (tx - x);
  const [a, b] = splitWordmark(name || '•');
  const fs = Math.min(h * 0.46, room / Math.max(4, (a + b).length * 0.7));
  const t = tag.toUpperCase(), ts = Math.min(h * 0.15, room / Math.max(10, t.length * 0.62));
  const ny = y + h / 2 + (t ? fs * 0.12 : fs * 0.36);
  return `${emblemPaths(x + ew / 2, y + h / 2, ew, id, [P, S])}<text xml:space="preserve" x="${tx.toFixed(1)}" y="${ny.toFixed(1)}" ${FONT} font-size="${fs.toFixed(1)}" font-weight="800" letter-spacing="${(fs * 0.04).toFixed(1)}"><tspan fill="${P}">${escXml(a)}</tspan><tspan fill="${S}">${escXml(b)}</tspan></text>${t ? `<text x="${tx.toFixed(1)}" y="${(ny + ts * 1.55).toFixed(1)}" ${FONT} font-size="${ts.toFixed(1)}" font-weight="700" letter-spacing="${(ts * 0.08).toFixed(1)}" fill="${fg}" fill-opacity=".85">${escXml(fit(t, 48))}</text>` : ''}`;
}
function fluxFront(d: CardData): string {
  const P = d.brand.primary, C = d.brand.card, S = C.accent || d.brand.secondary;
  const bg = C.bg || '#f6f6f3', fg = C.fg || '#1f2a33', soft = mix(fg, bg, 0.35);
  const corretor = (d.headline ?? 'imobiliaria') === 'corretor';
  const person = (d.name ?? '').trim(), org = (d.orgName ?? '').trim();
  const mark = (C.headline_text || (corretor && person ? person : logoNameOf(d.brand, org))).trim();
  const tag = (C.sub_text || d.brand.tagline || (d.services ?? []).slice(0, 2).join(' • ')).toUpperCase();
  // a linha de baixo traz quem atende (como na logomarca: "Nome - Corretor de imóveis - zap …"); a imobiliária só entra se não estiver já na marca
  // ordem pedida: "Nome - Corretor de imóveis - CRECI/UF nº 000" e, abaixo, telefone(s) e e-mail
  const line1 = [person, d.title || 'Corretor de imóveis', creciLabel(d.creci, d.crecUf)].filter(Boolean).join(' - ');
  const phones = [...new Set([d.phone, d.whatsapp].filter(Boolean))].join('  ·  ');
  const line2 = [phones, d.email].filter(Boolean).join('  ·  ');
  const cx = 622;
  // QR Code no canto superior esquerdo, com legenda
  const qt = 190, qx = 40, qy = 40, qb = qt - 26;
  const qr = `<a href="${escXml(d.url)}"><rect x="${qx}" y="${qy}" width="${qt}" height="${qt}" rx="24" fill="#ffffff" stroke="${fg}" stroke-opacity=".1" stroke-width="2"/>${qrSvgPaths(d.url, qx + 13, qy + 13, qb, onColor(P) === '#ffffff' ? mix(P, '#000000', 0.35) : '#111827')}</a>
  <text x="${qx + qt / 2}" y="${qy + qt + 34}" text-anchor="middle" ${FONT} font-size="20" font-weight="700" letter-spacing="1.5" fill="${soft}">ACESSE O SITE</text>
  <text x="${qx + qt / 2}" y="${qy + qt + 62}" text-anchor="middle" ${FONT} font-size="22" font-weight="800" letter-spacing="1.5" fill="${P}">CLIQUE AQUI</text>`;
  const photo = d.photo ? `<defs><clipPath id="fxp"><circle cx="${W - 112}" cy="112" r="66"/></clipPath></defs><circle cx="${W - 112}" cy="112" r="73" fill="url(#fx)"/><circle cx="${W - 112}" cy="112" r="67" fill="#ffffff"/><image href="${d.photo}" x="${W - 178}" y="46" width="132" height="132" preserveAspectRatio="xMidYMid slice" clip-path="url(#fxp)"/>` : '';
  let head: string, y0: number;
  if (d.logo) {
    const f3 = `<defs><filter id="lg3" x="-10%" y="-10%" width="125%" height="135%"><feGaussianBlur in="SourceAlpha" stdDeviation="7"/><feOffset dx="5" dy="9" result="b"/><feFlood flood-color="#000" flood-opacity=".3"/><feComposite in2="b" operator="in"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`;
    const own = !!C.headline_text || (corretor && !!person); // nome em destaque escolhido: aparece sob a logomarca
    if (own) { const [a, b] = splitWordmark(mark), fs = size(a + b, 64, 14); head = `${f3}<image href="${d.logo}" x="${cx - 230}" y="30" width="460" height="200" preserveAspectRatio="xMidYMid meet" filter="url(#lg3)"/><text xml:space="preserve" x="${cx}" y="300" text-anchor="middle" ${FONT} font-size="${fs.toFixed(1)}" font-weight="800" letter-spacing="${(fs * 0.04).toFixed(1)}"><tspan fill="${P}">${escXml(a)}</tspan><tspan fill="${S}">${escXml(b)}</tspan></text>`; y0 = 346; }
    else { head = `${f3}<image href="${d.logo}" x="${cx - 260}" y="34" width="520" height="250" preserveAspectRatio="xMidYMid meet" filter="url(#lg3)"/>`; y0 = 330; }
  } else {
    const [a, b] = splitWordmark(mark || org);
    const fs = size(a + b, 86, 11);
    head = `${emblemPaths(cx, 158, 232, 'fx', [P, S], true)}<text xml:space="preserve" x="${cx}" y="330" text-anchor="middle" ${FONT} font-size="${fs.toFixed(1)}" font-weight="800" letter-spacing="${(fs * 0.04).toFixed(1)}"><tspan fill="${P}">${escXml(a)}</tspan><tspan fill="${S}">${escXml(b)}</tspan></text>
    ${tag ? `<text x="${cx}" y="378" text-anchor="middle" ${FONT} font-size="${size(tag, 27, 36).toFixed(1)}" font-weight="700" letter-spacing="2.2" fill="${fg}">${escXml(fit(tag, 60))}</text>` : ''}`;
    y0 = tag ? 428 : 388;
  }
  const t1 = line1 ? `<text x="${cx}" y="${y0}" text-anchor="middle" ${FONT} font-size="${size(line1, 26, 54).toFixed(1)}" font-weight="500" fill="${soft}">${escXml(fit(line1, 80))}</text>` : '';
  const t2 = line2 ? `<text x="${cx}" y="${y0 + 38}" text-anchor="middle" ${FONT} font-size="${size(line2, 22, 60).toFixed(1)}" font-weight="500" fill="${soft}">${escXml(fit(line2, 86))}</text>` : '';
  const socials = (d.socials ?? []).slice(0, 8), n = socials.length, gap = 56, sx = cx - ((n - 1) * gap) / 2 - 21;
  const sy = Math.min(y0 + (line2 ? 66 : 30), H - 72);
  const row = socials.map((sc, i) => `<a href="${escXml(sc.url)}"><rect x="${sx + i * gap}" y="${sy}" width="42" height="42" rx="12" fill="url(#fx)"/>${glyph(sc.kind, sx + i * gap + 9, sy + 9, 24, '#ffffff', 2)}</a>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><linearGradient id="fx" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${P}"/><stop offset="1" stop-color="${S}"/></linearGradient>
<radialGradient id="fl" cx=".5" cy=".35" r=".7"><stop offset="0" stop-color="#ffffff" stop-opacity=".9"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs>
<rect width="${W}" height="${H}" fill="${bg}"/><rect width="${W}" height="${H}" fill="url(#fl)"/>${qr}${photo}${head}${t1}${t2}${row}<rect y="${H - 12}" width="${W}" height="12" fill="url(#fx)"/></svg>`;
}
function fluxBack(d: CardData): string {
  const P = d.brand.primary, C = d.brand.card, S = C.accent || d.brand.secondary;
  const bg = C.bg || '#f6f6f3', fg = C.fg || '#1f2a33', soft = mix(fg, bg, 0.35);
  const shortUrl = d.url.replace(/^https?:\/\//, '').replace(/\?.*$/, '').replace(/\/$/, '');
  const [wa, wb] = splitWordmark((C.headline_text || logoNameOf(d.brand, d.orgName)).trim());
  const box = 290, x = 92, y = (H - box) / 2 - 6, tx = x + box + 96;
  const fs = size(wa + wb, 58, 12);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><linearGradient id="fx" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${P}"/><stop offset="1" stop-color="${S}"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="${bg}"/>${emblemPaths(W - 140, 120, 150, 'fx', [P, S]).replace('<g ', '<g opacity=".18" ')}
<rect x="${x - 26}" y="${y - 26}" width="${box + 52}" height="${box + 52}" rx="44" fill="#ffffff" stroke="${fg}" stroke-opacity=".1" stroke-width="2"/>${qrSvgPaths(d.url, x, y, box, onColor(P) === '#ffffff' ? mix(P, '#000000', 0.35) : '#111827')}
<text xml:space="preserve" x="${tx}" y="214" ${FONT} font-size="${fs.toFixed(1)}" font-weight="800" letter-spacing="${(fs * 0.04).toFixed(1)}"><tspan fill="${P}">${escXml(wa)}</tspan><tspan fill="${S}">${escXml(wb)}</tspan></text>
<text x="${tx}" y="282" ${FONT} font-size="40" font-weight="700" fill="${fg}">Veja nossos imóveis</text>
<text x="${tx}" y="332" ${FONT} font-size="${size(shortUrl, 28, 30).toFixed(1)}" font-weight="600" fill="${P}">${escXml(fit(shortUrl, 48))}</text>
<text x="${tx}" y="380" ${FONT} font-size="25" fill="${soft}">Aponte a câmera para o QR Code</text>
<rect y="${H - 12}" width="${W}" height="12" fill="url(#fx)"/></svg>`;
}

function renderBack(layout: Brand['card_layout'], d: CardData): string {
  const P = d.brand.primary, C = d.brand.card, mod = layout === 'moderno', min = layout === 'minimal';
  const bg = mod ? (C.bg || P) : '#ffffff';
  const dark = onColor(bg) === '#ffffff';
  const fg = mod ? (C.fg || onColor(bg)) : '#111827';
  const S = C.accent || d.brand.secondary;
  const shortUrl = d.url.replace(/^https?:\/\//, '').replace(/\?.*$/, '').replace(/\/$/, '');
  const box = 300, tile = box + 56;
  const x = min ? (W - box) / 2 : 96, y = min ? 44 : (H - box) / 2;
  const tx = min ? W / 2 : x + box + 100, anchor = min ? 'text-anchor="middle"' : '';
  const ty = min ? y + box + 82 : 232;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${backdrop(bg, P, S, !mod, dark)}
  <rect x="${x - 28}" y="${y - 28}" width="${tile}" height="${tile}" rx="48" fill="#ffffff" stroke="#000000" stroke-opacity="${mod ? 0 : 0.1}" stroke-width="2"/>
  ${qrSvgPaths(d.url, x, y, box, '#111827')}
  <g fill="${fg}"><text x="${tx}" y="${ty}" ${FONT} font-size="${min ? 46 : 48}" font-weight="800" ${anchor}>Veja nossos imóveis</text>
  <text x="${tx}" y="${ty + (min ? 48 : 58)}" ${FONT} font-size="${size(shortUrl, 32, 28)}" font-weight="600" fill-opacity=".92" ${anchor}>${escXml(fit(shortUrl, 46))}</text>
  <text x="${tx}" y="${ty + (min ? 92 : 112)}" ${FONT} font-size="28" fill-opacity=".78" ${anchor}>Aponte a câmera para o QR Code</text></g>
  <rect x="${min ? W / 2 - 40 : tx}" y="${min ? H - 40 : ty + 140}" width="80" height="8" rx="4" fill="${S}"/>
</svg>`;
}

const IOS_TILE: Record<string, string> = { phone: '#28a745', wa: '#1da851', mail: '#0a7cff', badge: '#f08c00', pin: '#e5484d' };

/** Frente do cartão (estilo iOS / Clima): marca, nome em destaque, contatos com ícones, serviços em cartão de vidro, botão "Clique aqui" e QR Code da vitrine. Tudo editável pela imobiliária (brand.card). */
function renderFront(layout: Brand['card_layout'], d: CardData): string {
  const P = d.brand.primary, C = d.brand.card;
  const mod = layout === 'moderno', min = layout === 'minimal';
  const bg = C.bg || (mod ? P : '#ffffff');
  const dark = onColor(bg) === '#ffffff';
  const fg = C.fg || onColor(bg);
  const S = C.accent || d.brand.secondary;
  const corretor = (d.headline ?? 'imobiliaria') === 'corretor';
  const person = (d.name ?? '').trim(), org = (d.orgName ?? '').trim();
  const big = C.headline_text || (corretor ? person : org);
  // cada nome aparece uma única vez: se a pessoa e a imobiliária têm o mesmo nome, só o cargo vai na linha de baixo
  const subParts = corretor
    ? [d.title || 'Corretor de imóveis', same(org, person) ? '' : org]
    : [same(person, org) ? '' : person, d.title];
  const sub = C.sub_text || subParts.filter(Boolean).join(' · ');
  const services = (d.services ?? []).filter(Boolean).slice(0, 5);
  const auto = [d.phone && `Tel  ${d.phone}`, d.whatsapp && `WhatsApp  ${d.whatsapp}`, d.email, d.creci && `CRECI ${d.creci}`];
  const lines = ((C.contacts ?? []).filter(Boolean).length ? C.contacts : auto).filter(Boolean).slice(0, (d.socials ?? []).length ? 3 : 4) as string[];

  const glass = dark
    ? `fill="#ffffff" fill-opacity=".16" stroke="#ffffff" stroke-opacity=".3" stroke-width="2"`
    : min ? `fill="none" stroke="${fg}" stroke-opacity=".16" stroke-width="2"` : `fill="#ffffff" stroke="#000000" stroke-opacity=".07" stroke-width="2"`;
  const hair = `stroke="${fg}" stroke-opacity="${dark ? 0.24 : 0.14}" stroke-width="2"`;

  // marca: logomarca em um "ícone" branco ou monograma (sem repetir o nome por extenso)
  const L = 64, topY = 52;
  const lx = d.photo ? L + 120 : L;
  const photo = d.photo ? `<defs><clipPath id="phc"><circle cx="${L + 50}" cy="${topY + 50}" r="50"/></clipPath></defs><circle cx="${L + 50}" cy="${topY + 50}" r="55" fill="${S}"/><circle cx="${L + 50}" cy="${topY + 50}" r="50" fill="#ffffff"/><image href="${d.photo}" x="${L}" y="${topY}" width="100" height="100" preserveAspectRatio="xMidYMid slice" clip-path="url(#phc)"/>` : '';
  // sem logomarca enviada: a logomarca desenhada (emblema casa + infinito, nome em duas cores e slogan); em fundo escuro vai num cartão branco
  const drawn = () => {
    const w = 560 - lx, h = 100, tag = d.brand.tagline || '';
    const tile = dark ? `<rect x="${lx}" y="${topY - 6}" width="${w}" height="${h + 12}" rx="28" fill="#ffffff"/>` : '';
    return tile + logoLockup(lx + (dark ? 18 : 0), topY + (dark ? 4 : 0), w - (dark ? 36 : 0), dark ? h - 8 : h, P, S, logoNameOf(d.brand, org), tag, dark ? '#1f2a33' : fg, 'lk');
  };
  const mark = photo + (d.logo
    ? `<rect x="${lx}" y="${topY}" width="250" height="100" rx="28" fill="#ffffff" stroke="#000000" stroke-opacity="${dark ? 0 : 0.08}" stroke-width="2"/><image href="${d.logo}" x="${lx + 14}" y="${topY + 10}" width="222" height="80" preserveAspectRatio="xMidYMid meet"/>`
    : drawn());

  const nameBlock = `<text x="${L}" y="248" ${FONT} font-size="${size(big, 64, 16)}" letter-spacing="-1" font-weight="800" fill="${fg}">${escXml(fit(big, 30))}</text>
    <text x="${L}" y="294" ${FONT} font-size="${size(sub, 29, 34)}" font-weight="600" fill="${dark ? fg : mix(fg, '#ffffff', 0.35)}" ${dark ? 'fill-opacity=".9"' : ''}>${escXml(fit(sub, 46))}</text>`;

  const kind = (t: string) => /^whats/i.test(t) ? 'wa' : /^tel/i.test(t) ? 'phone' : /@/.test(t) ? 'mail' : /^creci/i.test(t) ? 'badge' : 'pin';
  const contacts = lines.map((raw, i) => {
    const k = kind(raw), t = raw.replace(/^(tel(efone)?|whatsapp)\s*:?\s+/i, '');
    const top = 338 + i * 56;
    return `<rect x="${L}" y="${top}" width="44" height="44" rx="13" fill="${min ? S : IOS_TILE[k]}"/>${glyph(k, L + 10, top + 10, 24, '#ffffff')}
    <text x="${L + 62}" y="${top + 31}" ${FONT} font-size="${size(t, 29, 24).toFixed(1)}" font-weight="600" fill="${fg}">${escXml(fit(t, 38))}</text>`;
  }).join('');

  const socials = (d.socials ?? []).slice(0, 8);
  const socialRow = socials.map((sc, i) => `<a href="${escXml(sc.url)}"><rect x="${L + i * 56}" y="506" width="44" height="44" rx="13" fill="${S}"/>${glyph(sc.kind, L + i * 56 + 10, 516, 24, onColor(S), 2)}</a>`).join('');

  // coluna da direita: cartão de serviços + cartão do QR Code
  const px = 600, pw = 403, sy = 48, sh = 312, qy = 376, qh = 167;
  const panels = min
    ? `<line x1="${px - 22}" y1="56" x2="${px - 22}" y2="${H - 56}" ${hair}/>`
    : `<rect x="${px}" y="${sy}" width="${pw}" height="${sh}" rx="40" ${glass}/><rect x="${px}" y="${qy}" width="${pw}" height="${qh}" rx="40" ${glass}/>`;
  const title = (C.services_title || 'Nossos serviços').toUpperCase();
  const header = `${glyph('list', px + 28, sy + 30, 30, S, 2)}<text x="${px + 70}" y="${sy + 54}" ${FONT} font-size="22" font-weight="800" letter-spacing="1.5" fill="${fg}" fill-opacity=".8">${escXml(fit(title, 22))}</text><line x1="${px + 28}" y1="${sy + 76}" x2="${px + pw - 28}" y2="${sy + 76}" ${hair}/>`;
  const avail = sh - 76 - 18;
  const rowH = (n: number, fs: number) => 14 + Math.round(fs * 0.74) + (n - 1) * (fs + 6) + 19; // respiro igual acima e abaixo do texto
  let f = 26, rows: string[][] = [];
  for (const cand of [26, 24, 22]) {
    f = cand; rows = services.map((t) => wrap(t, Math.floor(318 / (cand * 0.56))));
    if (rows.reduce((s, r) => s + rowH(r.length, cand), 0) <= avail) break;
  }
  let yy = sy + 80;
  const items = services.map((t, i) => {
    const ls = rows[i]!, h = rowH(ls.length, f), base = yy + 14 + Math.round(f * 0.74);
    const out = `<g><title>${escXml(t)}</title><circle cx="${px + 38}" cy="${base - f * 0.32}" r="7" fill="${S}"/>${ls.map((l, j) => `<text x="${px + 62}" y="${base + j * (f + 6)}" ${FONT} font-size="${f}" font-weight="600" fill="${fg}">${escXml(l)}</text>`).join('')}${i < services.length - 1 ? `<line x1="${px + 62}" y1="${yy + h}" x2="${px + pw - 28}" y2="${yy + h}" ${hair}/>` : ''}</g>`;
    yy += h; return out;
  }).join('');

  const qb = 113, qt = qb + 24, qx = px + 22, qyy = qy + (qh - qt) / 2;
  const label = (C.button_label || 'Clique aqui').toUpperCase();
  const bx = qx + qt + 20, bw = px + pw - 22 - bx, bh = 62, by = qy + 26;
  const qr = `<rect x="${qx}" y="${qyy}" width="${qt}" height="${qt}" rx="22" fill="#ffffff" stroke="#000000" stroke-opacity="${dark ? 0 : 0.1}" stroke-width="2"/>${qrSvgPaths(d.url, qx + 12, qyy + 12, qb, '#111827')}`;
  const button = `<a href="${escXml(d.url)}"><rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="31" fill="${S}"/><text x="${bx + bw / 2}" y="${by + 40}" text-anchor="middle" ${FONT} font-size="${size(label, 25, 11)}" font-weight="800" fill="${onColor(S)}">${escXml(fit(label, 18))}</text></a>
    <text x="${bx + bw / 2}" y="${by + bh + 40}" text-anchor="middle" ${FONT} font-size="22" font-weight="500" fill="${fg}" fill-opacity=".82">ou aponte a câmera</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${backdrop(bg, P, S, min, dark)}${mark}${nameBlock}${contacts}${socialRow}${panels}${header}${items}${qr}${button}</svg>`;
}
