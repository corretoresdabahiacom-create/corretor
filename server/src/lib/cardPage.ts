import { escXml as esc, logoNameOf, onColor, type Brand } from './brand.js';
import { GLYPH, initials, logoLockup, mix } from './card.js';

export interface CardPageData {
  base: string; slug: string; userId: string; orgName: string; brand: Brand; hasLogo: boolean; hasPhoto: boolean;
  name: string; title: string; phone?: string; whatsapp?: string; email?: string; creci?: string;
  socials: { kind: string; label: string; url: string }[]; vitrineUrl: string;
}
const digits = (p?: string) => String(p ?? '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
const strip = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const icon = (k: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${GLYPH[k] ?? GLYPH.pin}</svg>`;

export const cardPageUrl = (base: string, slug: string, userId: string) => `${base.replace(/\/$/, '')}/c/${slug}/${userId}`;

export function renderCardPage(d: CardPageData): string {
  const C = d.brand.card, mod = d.brand.card_layout === 'moderno';
  const bg = C.bg || (mod ? mix(d.brand.primary, '#000000', 0.78) : '#ffffff');
  const dark = onColor(bg) === '#ffffff';
  const fg = C.fg || onColor(bg);
  const ac = C.accent || d.brand.secondary;
  const act = dark ? ac : mix(ac, '#000000', 0.35);
  const wa = digits(d.whatsapp), ph = digits(d.phone);
  const tiles: { href: string; label: string; k: string; ext?: boolean }[] = [];
  if (ph.length >= 10) tiles.push({ href: `tel:+55${ph}`, label: 'Ligar', k: 'phone' });
  if (wa.length >= 10) tiles.push({ href: `https://wa.me/55${wa}?text=${encodeURIComponent(`Olá, ${d.name.split(' ')[0]}! Vi o seu cartão digital.`)}`, label: 'WhatsApp', k: 'wa', ext: true });
  if (d.email) tiles.push({ href: `mailto:${d.email}`, label: 'E-mail', k: 'mail' });
  for (const s of d.socials) tiles.push({ href: s.url, label: s.label, k: s.kind, ext: true });
  const photoUrl = `${d.base}/api/public/card/${d.slug}/${d.userId}/photo`;
  const logoUrl = `${d.base}/api/public/brand/${d.slug}/logo`;
  const own = strip(d.orgName) && (strip(d.orgName).includes(strip(d.name)) || strip(d.name).includes(strip(d.orgName)));
  const title = d.title || 'Corretor de imóveis';
  const ogImg = d.hasPhoto ? photoUrl : d.hasLogo ? logoUrl : '';
  const pageUrl = cardPageUrl(d.base, d.slug, d.userId);
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(d.name)} — ${esc(title)}</title><meta name="description" content="${esc(`${title}${own ? '' : ' · ' + d.orgName}. Fale comigo pelo WhatsApp, e-mail ou redes sociais.`)}">
<meta name="robots" content="noindex"><link rel="canonical" href="${esc(pageUrl)}"><meta name="theme-color" content="${esc(bg)}">
<meta property="og:type" content="profile"><meta property="og:title" content="${esc(d.name)} — ${esc(title)}"><meta property="og:description" content="${esc(own ? 'Cartão de visita digital' : d.orgName + ' · cartão de visita digital')}"><meta property="og:url" content="${esc(pageUrl)}">${ogImg ? `<meta property="og:image" content="${esc(ogImg)}">` : ''}
<style>:root{--bg:${bg};--fg:${fg};--ac:${ac};--acf:${onColor(ac)};--act:${act};--line:color-mix(in srgb,${fg} 16%,transparent)}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif;display:flex;justify-content:center;-webkit-font-smoothing:antialiased}
.c{position:relative;overflow:hidden;width:100%;max-width:480px;min-height:100svh;display:flex;flex-direction:column;align-items:center;padding:0 24px calc(28px + env(safe-area-inset-bottom));background:${dark ? `radial-gradient(520px 360px at 85% -40px,color-mix(in srgb,var(--ac) 26%,transparent),transparent 70%),linear-gradient(180deg,${mix(bg, '#ffffff', 0.04)},${mix(bg, '#000000', 0.35)})` : `radial-gradient(520px 340px at 85% -40px,color-mix(in srgb,var(--ac) 30%,transparent),transparent 70%),var(--bg)`}}
.blob{position:absolute;top:0;right:0;width:82%;height:230px;background:var(--ac);border-bottom-left-radius:140px;opacity:${dark ? 0.95 : 0.9}}
.ph{position:relative;z-index:1;margin-top:64px;width:min(64vw,270px);aspect-ratio:1;border-radius:50%;border:9px solid var(--ac);background:#fff;overflow:hidden;box-shadow:0 18px 50px rgba(0,0,0,.28);display:grid;place-items:center}.ph img{width:100%;height:100%;object-fit:cover;display:block}.ph b{font-size:4rem;color:#111827;letter-spacing:-.02em}
.ic{position:relative;z-index:1;display:flex;flex-wrap:wrap;justify-content:center;gap:12px;margin:34px 0 0;max-width:420px}
.ic a{width:66px;height:66px;border-radius:20px;background:var(--ac);color:var(--acf);display:grid;place-items:center;transition:transform .15s,box-shadow .15s;box-shadow:0 6px 18px rgba(0,0,0,.18)}.ic a:active{transform:scale(.94)}.ic a:hover{transform:translateY(-2px)}.ic svg{width:34px;height:34px}
h1{margin:34px 0 6px;font-size:clamp(1.55rem,7.2vw,2.15rem);line-height:1.15;letter-spacing:.09em;text-transform:uppercase;text-align:center;font-weight:700;overflow-wrap:anywhere}
.role{margin:0;color:var(--act);font-size:clamp(1rem,4.4vw,1.2rem);letter-spacing:.07em;text-transform:uppercase;text-align:center;font-weight:500}.cr{margin:6px 0 0;opacity:.75;font-size:.95rem}
.cta{display:grid;gap:12px;width:100%;max-width:360px;margin:30px 0 0}.cta a{display:flex;align-items:center;justify-content:center;gap:8px;min-height:52px;border-radius:999px;font-weight:650;text-decoration:none}.p{background:var(--ac);color:var(--acf)}.o{border:1.5px solid var(--line);color:var(--fg)}
footer{margin-top:auto;padding-top:34px;display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center}footer img{height:56px;max-width:220px;object-fit:contain;background:#fff;border-radius:14px;padding:6px 10px}footer span{opacity:.75;font-size:.9rem}footer .lgk{width:min(300px,80vw);height:auto}
a:focus-visible{outline:3px solid var(--act);outline-offset:3px}
@media print{.blob{display:none}body,.c{background:#fff!important;color:#111!important}.ic a{box-shadow:none;border:1px solid #999}.role{color:#111}}</style></head>
<body><main class="c"><div class="blob" aria-hidden="true"></div>
<div class="ph">${d.hasPhoto ? `<img src="${esc(photoUrl)}" alt="Foto de ${esc(d.name)}" width="270" height="270">` : `<b>${esc(initials(d.name))}</b>`}</div>
<nav class="ic" aria-label="Contatos e redes">${tiles.map((t) => `<a href="${esc(t.href)}" aria-label="${esc(t.label)}" title="${esc(t.label)}"${t.ext ? ' target="_blank" rel="noopener noreferrer nofollow"' : ''}>${icon(t.k)}</a>`).join('')}</nav>
<h1>${esc(d.name)}</h1><p class="role">${esc(title)}</p>${d.creci ? `<p class="cr">CRECI ${esc(d.creci)}</p>` : ''}
<div class="cta"><a class="p" href="${esc(pageUrl)}/contato.vcf" download>Salvar contato</a><a class="o" href="${esc(d.vitrineUrl)}">Ver imóveis</a></div>
<footer>${d.hasLogo ? `<img src="${esc(logoUrl)}" alt="${esc(d.orgName)}">` : `<svg class="lgk" viewBox="0 0 420 112" role="img" aria-label="${esc(logoNameOf(d.brand, d.orgName))}"><rect width="420" height="112" rx="22" fill="#ffffff"/>${logoLockup(16, 14, 388, 84, d.brand.primary, d.brand.secondary, logoNameOf(d.brand, d.orgName), d.brand.tagline || '', '#1f2a33', 'cpl')}</svg>`}${own ? '' : `<span>${esc(d.orgName)}</span>`}</footer></main></body></html>`;
}

/** vCard 3.0 para "Salvar contato". */
export function cardVcard(d: CardPageData): string {
  const e = (t: string) => t.replace(/[\r\n]+/g, ' ').replace(/([\;,])/g, '\\$1');
  const wa = digits(d.whatsapp), ph = digits(d.phone);
  const L = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${e(d.name)}`, `ORG:${e(d.orgName)}`, `TITLE:${e(d.title || 'Corretor de imóveis')}`];
  if (ph.length >= 10) L.push(`TEL;TYPE=WORK,VOICE:+55${ph}`);
  if (wa.length >= 10 && wa !== ph) L.push(`TEL;TYPE=CELL:+55${wa}`);
  if (d.email) L.push(`EMAIL;TYPE=INTERNET:${e(d.email)}`);
  L.push(`URL:${d.vitrineUrl}`);
  for (const s of d.socials) L.push(`URL;TYPE=${e(s.label)}:${s.url}`);
  if (d.creci) L.push(`NOTE:CRECI ${e(d.creci)}`);
  L.push('END:VCARD');
  return L.join('\r\n') + '\r\n';
}
