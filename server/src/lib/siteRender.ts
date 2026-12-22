import { mapPoint } from './geo.js';
import { hoodMarket, type Market } from './extras.js';
import { emblemPaths, splitWordmark } from './card.js';
import { escXml as esc, logoNameOf, onColor, type Brand } from './brand.js';
import { PREM_CSS, PREM_JS, premHero, premScrolly } from './sitePremium.js';
import { brokerLine, SECTION_LABEL, embedUrl, filterProps, hasFilters, hoodSlug, polyParam, priceFor, socialUrl, type Filters, type Site } from './site.js';

/** Site público da imobiliária (vitrine): renderizado no servidor, sem dependências externas, leve no celular. */
export interface SiteCtx {
  org: { id: string; name: string; slug: string; plan: string; public_name?: string | null; public_whatsapp?: string | null; public_badge?: boolean };
  brand: Brand; site: Site; hasLogo: boolean; base: string; preview: boolean;
}
const brl = (n: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(n);
const AREA: Record<string, string> = { m2: 'm²', ha: 'ha', alqueire: 'alq.' };
export const SUBTYPE: Record<string, string> = {
  apartamento: 'Apartamento', casa: 'Casa', casa_condominio: 'Casa em condomínio', sobrado: 'Sobrado', kitnet: 'Kitnet', cobertura: 'Cobertura', terreno: 'Terreno', lote: 'Lote',
  sala_comercial: 'Sala comercial', loja: 'Loja', galpao: 'Galpão', predio: 'Prédio', outro: 'Outro', fazenda: 'Fazenda', sitio: 'Sítio', chacara: 'Chácara', terreno_rural: 'Terreno rural', propriedade_produtiva: 'Propriedade produtiva',
};
const subLabel = (s: string) => SUBTYPE[s] ?? (s ? s[0].toUpperCase() + s.slice(1).replace(/_/g, ' ') : '');
const FIN: Record<string, string> = { venda: 'Venda', aluguel: 'Aluguel', temporada: 'Temporada', arrendamento: 'Arrendamento' };
const ICON: Record<string, string> = {
  bed: '<path d="M3 18v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6M3 14h18M6 10V7h5v3"/>',
  bath: '<path d="M4 12h16v3a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM6 12V6a2 2 0 0 1 4 0"/>',
  car: '<path d="M5 16h14l-1.5-5h-11zM7 16v2M17 16v2M6.5 11l1-3h9l1 3"/>',
  area: '<path d="M4 4h6M4 4v6M20 20h-6M20 20v-6M4 4l16 16"/>',
  pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  wa: '<path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z"/>', phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  mail: '<path d="M3 6h18v12H3zM3 7l9 6 9-6"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', play: '<path d="M8 5v14l11-7z"/>',
};
const ic = (k: string) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
const waLink = (num: string | null | undefined, text: string) => { const d = String(num ?? '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, ''); return d.length >= 10 ? `https://wa.me/55${d}?text=${encodeURIComponent(text)}` : ''; };
export const siteImg = (slug: string, id: string, w = 1200) => `/api/public/site/${encodeURIComponent(slug)}/img/${id}?w=${w}`;
const photo = (id: string, w = 640) => `/api/public/files/${id}?w=${w}`;
const DAY = 86400000;
/** Publicado há até 10 dias: selo "Novo" (como Zillow/QuintoAndar). */
export const isNew = (at: any, now = Date.now()) => { const t = at ? new Date(at).getTime() : NaN; return Number.isFinite(t) && now - t >= 0 && now - t <= 10 * DAY; };
const ago = (at: any) => { const t = at ? new Date(at).getTime() : NaN; if (!Number.isFinite(t)) return ''; const d = Math.floor((Date.now() - t) / DAY); return d <= 0 ? 'hoje' : d === 1 ? 'ontem' : d < 30 ? `há ${d} dias` : d < 60 ? 'há 1 mês' : d < 365 ? `há ${Math.floor(d / 30)} meses` : 'há mais de 1 ano'; };
/** Preço por m² (só venda em m², com preço visível). */
export const perM2 = (price: any, area: any, unit: string) => { const p = Number(price), a = Number(area); return unit === 'm2' && p > 0 && a >= 10 ? Math.round(p / a) : null; };
/** Redução de preço válida: até 30 dias e o preço atual ainda é o reduzido. */
export function dropOf(pd: any, p: { price_sale?: any; price_rent?: any; show_price?: boolean }, now = Date.now()) {
  if (!pd || p.show_price === false) return null;
  const at = new Date(pd.at).getTime(), cur = Number(pd.purpose === 'aluguel' ? p.price_rent : p.price_sale), from = Number(pd.from), to = Number(pd.to);
  return Number.isFinite(at) && now - at <= 30 * DAY && now >= at && cur > 0 && cur === to && from > to ? { purpose: String(pd.purpose), from, to, off: from - to } : null;
}
/** Filtros atuais como query string (para o mapa montar a busca por área). */
export function filterQS(f: Filters, omit: (keyof Filters)[] = []) {
  const u = new URLSearchParams();
  for (const k of ['fin', 'tipo', 'cidade', 'bairro', 'zona', 'min', 'max', 'quartos', 'vagas', 'area', 'q'] as const) if (!omit.includes(k) && f[k] != null && f[k] !== '') u.set(k, String(f[k]));
  if (!omit.includes('poly') && f.poly) u.set('poly', polyParam(f.poly));
  if (!omit.includes('ordem') && f.ordem !== 'recentes') u.set('ordem', f.ordem);
  return u.toString();
}
/** Custo mensal (estilo QuintoAndar): aluguel + condomínio + IPTU. */
export function monthlyCost(rent: any, fees: { condominio?: number | null; iptu?: number | null } | null | undefined) {
  const items = ([['Aluguel', Number(rent) || 0], ['Condomínio', Number(fees?.condominio) || 0], ['IPTU', Number(fees?.iptu) || 0]] as [string, number][]).filter(([, v]) => v > 0);
  return { items, total: items.reduce((a, [, v]) => a + v, 0) };
}

function theme(c: SiteCtx) {
  const t = c.site.theme, P = c.brand.primary, S = c.brand.secondary;
  const dark = onColor(t.bg) === '#ffffff';
  const head = t.header === 'escuro' ? ['#0f172a', '#ffffff'] : t.header === 'cor' ? [P, onColor(P)] : [dark ? 'color-mix(in srgb,var(--bg) 85%,#fff)' : '#ffffff', t.text];
  const font = { moderna: 'system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif', classica: 'Georgia,"Times New Roman",serif', elegante: '"Palatino Linotype",Palatino,"Book Antiqua",Georgia,serif' }[t.font];
  const r = { reto: '4px', suave: '20px', redondo: '28px' }[t.radius];
  return `:root{--p:${P};--pt:${dark ? 'color-mix(in srgb,var(--p) 45%,#fff)' : 'var(--p)'};--pf:${onColor(P)};--s:${S};--sf:${onColor(S)};--bg:${t.bg};--tx:${t.text};--card:${dark ? 'color-mix(in srgb,var(--bg) 88%,#fff)' : '#ffffff'};--line:color-mix(in srgb,var(--tx) 13%,transparent);--mut:color-mix(in srgb,var(--tx) 66%,transparent);--hb:${head[0]};--hf:${head[1]};--r:${r};--fh:${font};--fb:${t.font === 'moderna' ? font : 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif'}}`;
}

const CSS = `*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:76px}body{margin:0;font:16px/1.55 var(--fb);color:var(--tx);background:var(--bg);-webkit-font-smoothing:antialiased}a{color:inherit;text-decoration:none}img{max-width:100%;display:block}
h1,h2,h3{font-family:var(--fh);line-height:1.15;margin:0;letter-spacing:-.01em}.w{width:100%;max-width:1200px;margin:0 auto;padding:0 16px}.ic{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.hd{position:sticky;top:0;z-index:30;background:var(--hb);color:var(--hf);border-bottom:1px solid var(--line);backdrop-filter:saturate(1.4) blur(8px)}.hd .w{display:flex;align-items:center;gap:16px;min-height:68px}.lg{display:flex;align-items:center;gap:10px;font-weight:800;font-size:1.15rem;font-family:var(--fh);min-width:0}.lg img{height:46px;width:auto;max-width:170px;object-fit:contain;background:#fff;border-radius:8px;padding:3px}.lg span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.lgm{display:inline-flex;align-items:center;gap:8px;min-width:0}.lgm.on{background:#fff;border-radius:12px;padding:4px 12px 4px 6px}.lg .emb{width:52px;height:auto;flex:none}.wm{font-weight:800;letter-spacing:.04em;text-transform:uppercase;white-space:nowrap}.wm b{color:var(--p);font-weight:800}.wm i{color:var(--s);font-style:normal}.fxn{font-size:clamp(1.1rem,3.4vw,1.5rem)!important;font-weight:600;opacity:.8;margin:4px 0 0!important}.wmh{margin:6px 0 0!important;font-size:clamp(2.4rem,8vw,4.6rem)!important;line-height:1;letter-spacing:.03em;color:inherit!important;opacity:1!important}
.mn{margin-left:auto;display:flex;gap:4px;align-items:center}.mn a{padding:8px 12px;border-radius:999px;font-size:.95rem;font-weight:600;opacity:.88}.mn a:hover{opacity:1;background:color-mix(in srgb,currentColor 10%,transparent)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:46px;padding:10px 20px;border-radius:var(--r);border:0;font:inherit;font-weight:700;cursor:pointer;background:var(--p);color:var(--pf);transition:transform .12s,box-shadow .12s}.btn:hover{transform:translateY(-1px);box-shadow:0 6px 18px #0002}.btn.s{background:var(--s);color:var(--sf)}.btn.o{background:transparent;color:inherit;border:1.5px solid currentColor}.btn.wa{background:#1f9d55;color:#fff}
.mt{display:none}.mt summary{list-style:none;cursor:pointer;padding:8px;border-radius:10px}.mt summary::-webkit-details-marker{display:none}.mt nav{position:absolute;right:12px;top:64px;background:var(--card);color:var(--tx);border:1px solid var(--line);border-radius:14px;box-shadow:0 14px 40px #0003;padding:8px;min-width:220px;display:flex;flex-direction:column}.mt nav a{padding:12px 14px;border-radius:10px;font-weight:600}.mt nav a:hover{background:var(--bg)}
@media(max-width:860px){.mn{display:none}.mt{display:block;margin-left:auto}.hd .btn.wa{display:none}}
.hero{position:relative;color:#fff;background:var(--p);overflow:hidden}.hero .sl{position:absolute;inset:0}.hero .sl img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;animation:fade var(--dur) infinite}.hero .sl img:only-child{opacity:1;animation:none}.hero:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,#0006,#000a)}
.hero .w{position:relative;z-index:2;padding-top:72px;padding-bottom:56px}.hero h1{font-size:clamp(2rem,5vw,3.4rem);max-width:820px;text-wrap:balance}.hero p{font-size:clamp(1.05rem,2vw,1.3rem);max-width:640px;margin:14px 0 26px;opacity:.95}
.hero.cor{background:linear-gradient(135deg,var(--p),color-mix(in srgb,var(--p) 55%,#000));color:var(--pf)}.hero.cor:after,.hero.div:after{display:none}.hero.div{background:var(--card);color:var(--tx)}.hero.div .w{display:grid;grid-template-columns:1.1fr 1fr;gap:40px;align-items:center;padding-top:48px}.hero.div .pic{border-radius:var(--r);overflow:hidden;aspect-ratio:4/3;background:var(--line)}.hero.div .pic img{width:100%;height:100%;object-fit:cover}@media(max-width:860px){.hero.div .w{grid-template-columns:1fr}.hero.div .pic{order:-1}}
.sch{background:var(--card);color:var(--tx);border-radius:calc(var(--r) + 4px);padding:10px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) auto;gap:8px;box-shadow:0 18px 50px #0004;max-width:920px}.sch label{display:flex;flex-direction:column;font-size:.75rem;font-weight:700;color:var(--mut);padding:4px 8px;text-transform:uppercase;letter-spacing:.04em}
.sch select,.flt select,.flt input,.fm input,.fm select,.fm textarea{font:inherit;font-size:1rem;color:var(--tx);background:transparent;border:0;padding:4px 0;min-height:32px;text-transform:none;letter-spacing:0;font-weight:500;width:100%}.sch .btn{min-height:56px}
@media(max-width:760px){.sch{grid-template-columns:1fr 1fr}.sch .btn{grid-column:1/-1}}
.cats{display:flex;gap:10px;overflow-x:auto;padding:18px 0 4px;scrollbar-width:none}.cats a{flex:none;display:flex;flex-direction:column;padding:12px 18px;border-radius:var(--r);background:var(--card);border:1px solid var(--line);font-weight:700;min-width:150px}.cats a small{font-weight:500;color:var(--mut)}.cats a:hover,.cats a.on{border-color:var(--pt);color:var(--pt)}
section.sc{padding:48px 0}section.sc+section.sc{padding-top:8px}.st{display:flex;align-items:end;justify-content:space-between;gap:12px;margin-bottom:20px;flex-wrap:wrap}.st h2{font-size:clamp(1.5rem,3vw,2rem)}.st p{margin:4px 0 0;color:var(--mut)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,290px),1fr));gap:22px}
.pc{background:var(--card);border-radius:var(--r);overflow:hidden;display:flex;flex-direction:column;border:1px solid var(--line);transition:box-shadow .18s,transform .18s}.pc:hover{box-shadow:0 16px 40px #0002;transform:translateY(-3px)}
.pc .ph{position:relative;aspect-ratio:4/3;background:var(--line)}.pc .ph img{width:100%;height:100%;object-fit:cover}.pc .ni{display:grid;place-items:center;height:100%;color:var(--mut);font-size:.9rem}
.bdg{position:absolute;top:12px;left:12px;display:flex;gap:6px;flex-wrap:wrap}.bdg span{background:#fff;color:#111827;font-size:.75rem;font-weight:700;padding:4px 10px;border-radius:999px;box-shadow:0 2px 6px #0002}.bdg span.f{background:var(--s);color:var(--sf)}.cnt{position:absolute;right:10px;bottom:10px;background:#000b;color:#fff;font-size:.75rem;padding:3px 9px;border-radius:999px;display:flex;gap:4px;align-items:center}.cnt .ic{width:13px;height:13px}
.pc .bd{padding:16px 18px 18px;display:flex;flex-direction:column;gap:6px;flex:1}.pr{font-size:1.35rem;font-weight:800;color:var(--pt)}.pr small{font-size:.8rem;font-weight:600;color:var(--mut)}.pr.c{font-size:1rem;color:var(--mut)}.pc h3{font-size:1.08rem}.loc{display:flex;gap:4px;align-items:center;color:var(--mut);font-size:.9rem}.loc .ic{width:15px;height:15px}
.fx{display:flex;gap:14px;flex-wrap:wrap;color:var(--tx);font-size:.9rem;padding-top:8px;margin-top:auto;border-top:1px solid var(--line)}.fx span{display:flex;gap:5px;align-items:center}.fx .ic{width:16px;height:16px;color:var(--mut)}.ds{color:var(--mut);font-size:.92rem;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin:0}
.lista .grid{grid-template-columns:1fr}.lista .pc{flex-direction:row}.lista .pc .ph{width:min(42%,380px);flex:none;aspect-ratio:auto;min-height:220px}@media(max-width:620px){.lista .pc{flex-direction:column}.lista .pc .ph{width:100%;aspect-ratio:4/3;min-height:0}}
.flt{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:8px;margin-bottom:22px}.flt summary{display:none}.flt .fg{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:4px}.flt label{display:flex;flex-direction:column;font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--mut);padding:6px 10px;border-radius:10px}.flt label:focus-within{background:var(--bg)}.flt .ac{display:flex;gap:8px;align-items:center;padding:6px 8px;justify-content:flex-end;flex-wrap:wrap}
@media(max-width:760px){.flt summary{display:flex;justify-content:space-between;align-items:center;cursor:pointer;font-weight:700;padding:8px 10px;list-style:none}.flt summary::-webkit-details-marker{display:none}.flt details:not([open]) .fg,.flt details:not([open]) .ac{display:none}.flt .fg{grid-template-columns:1fr 1fr}}
.lnk{color:var(--pt);font-weight:700}.emp{text-align:center;padding:48px 16px;background:var(--card);border-radius:var(--r);border:1px dashed var(--line);color:var(--mut)}
.svc{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:16px}.svc div{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:22px;font-weight:700;font-size:1.05rem;display:flex;gap:12px;align-items:center}.svc i{width:40px;height:40px;border-radius:12px;background:color-mix(in srgb,var(--s) 20%,transparent);color:var(--s);display:grid;place-items:center;font-style:normal;font-weight:800;flex:none}
.ab{display:grid;grid-template-columns:1fr 1fr;gap:40px;align-items:center}.ab .pic{border-radius:var(--r);overflow:hidden;aspect-ratio:4/3}.ab .pic img{width:100%;height:100%;object-fit:cover}.ab p{white-space:pre-line;color:var(--mut);font-size:1.05rem}@media(max-width:860px){.ab{grid-template-columns:1fr}}
.vds{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:22px}.vd{background:var(--card);border-radius:var(--r);overflow:hidden;border:1px solid var(--line)}.vd .fr{aspect-ratio:16/9;background:#000}.vd iframe{width:100%;height:100%;border:0;display:block}.vd b{display:block;padding:12px 16px}
.gal{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr));gap:12px}.gal figure{margin:0;border-radius:var(--r);overflow:hidden;background:var(--line);position:relative}.gal img{width:100%;aspect-ratio:1;object-fit:cover}.gal figcaption{position:absolute;inset:auto 0 0;padding:20px 12px 10px;background:linear-gradient(transparent,#000a);color:#fff;font-size:.88rem}
.fm{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:22px;display:grid;gap:12px}.fm label{display:flex;flex-direction:column;gap:4px;font-weight:600;font-size:.92rem}.fm input,.fm select,.fm textarea{border:1.5px solid var(--line);border-radius:10px;padding:10px 12px;min-height:46px;background:var(--bg)}.fm input:focus,.fm select:focus,.fm textarea:focus{outline:2px solid var(--p);border-color:transparent}.fm .ck{flex-direction:row;align-items:flex-start;gap:10px;font-weight:400;font-size:.88rem;color:var(--mut)}.fm .ck input{width:auto;min-height:0;margin-top:3px}.fm .two{display:grid;grid-template-columns:1fr 1fr;gap:12px}@media(max-width:560px){.fm .two{grid-template-columns:1fr}}.fm [role=status]{margin:0;font-weight:600}.hp{position:absolute;left:-9999px}
.av{display:grid;grid-template-columns:1fr 1.2fr;gap:40px;align-items:start}@media(max-width:860px){.av{grid-template-columns:1fr}}.av ul{padding:0;list-style:none;display:grid;gap:10px}.av li{display:flex;gap:10px}.av li:before{content:"✓";color:var(--s);font-weight:800}
.ct{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:16px}.ct a,.ct div{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:18px;display:flex;gap:12px;align-items:flex-start}.ct .ic{width:22px;height:22px;color:var(--pt)}.ct small{display:block;color:var(--mut)}
footer{background:color-mix(in srgb,var(--tx) 92%,var(--bg));color:color-mix(in srgb,var(--bg) 85%,transparent);padding:36px 0 calc(36px + env(safe-area-inset-bottom));margin-top:48px;font-size:.92rem}footer .w{display:flex;flex-wrap:wrap;gap:16px;justify-content:space-between}footer a{text-decoration:underline}
.fab{position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:40;width:58px;height:58px;border-radius:50%;background:#1f9d55;color:#fff;display:grid;place-items:center;box-shadow:0 8px 24px #0004}.fab .ic{width:28px;height:28px}
.crumb{padding:16px 0;font-size:.9rem;color:var(--mut)}.crumb a{color:var(--pt);font-weight:600}
.pg{display:grid;grid-template-columns:2fr 1fr 1fr;grid-template-rows:200px 200px;gap:8px;border-radius:var(--r);overflow:hidden}.pg a{position:relative;background:var(--line)}.pg a:first-child{grid-row:1/3}.pg img{width:100%;height:100%;object-fit:cover}.pg .more{position:absolute;inset:0;display:grid;place-items:center;background:#0008;color:#fff;font-weight:700}
.pg.n1{grid-template-columns:1fr;grid-template-rows:420px}.pg.n2{grid-template-columns:1fr 1fr;grid-template-rows:380px}.pg.n2 a:first-child,.pg.n1 a:first-child{grid-row:auto}.pg.n3{grid-template-columns:2fr 1fr}.pg.n4 a:nth-child(4){grid-column:2/4}
@media(max-width:760px){.pg,.pg.n1,.pg.n2,.pg.n3{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;grid-template-rows:none;border-radius:0;margin:0 -16px}.pg a{flex:0 0 88%;height:280px;scroll-snap-align:center}.pg a:only-child{flex-basis:100%}.pg .more{display:none}}
.dt{display:grid;grid-template-columns:minmax(0,1fr) 360px;gap:36px;margin-top:26px;align-items:start}@media(max-width:960px){.dt{grid-template-columns:1fr}}.dt h1{font-size:clamp(1.6rem,3.5vw,2.3rem)}.box{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:22px;margin-top:22px}.box h2{font-size:1.25rem;margin-bottom:12px}.box p{white-space:pre-wrap;margin:0;color:var(--mut)}
.kv{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:12px;margin-top:18px}.kv div{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:14px;display:flex;flex-direction:column;gap:2px}.kv b{font-size:1.15rem}.kv small{color:var(--mut);display:flex;gap:6px;align-items:center}
.tags{display:flex;flex-wrap:wrap;gap:8px}.tags span{background:color-mix(in srgb,var(--p) 10%,transparent);color:var(--pt);padding:6px 12px;border-radius:999px;font-size:.88rem;font-weight:600}
aside.ask{position:sticky;top:88px}aside .pr{font-size:1.8rem}aside .pl{display:grid;gap:8px;margin-bottom:16px}aside .pl div{display:flex;justify-content:space-between;align-items:baseline;gap:8px;border-bottom:1px solid var(--line);padding-bottom:8px}aside .pl div:last-child{border:0}aside .fm{padding:0;border:0}aside .btn{width:100%}
dialog.lb{width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:#000e}dialog.lb .ls{height:100%;overflow-y:auto;padding:56px 12px 24px;display:grid;gap:12px;justify-items:center}dialog.lb img{max-height:88vh;width:auto;border-radius:6px}dialog.lb button{position:fixed;top:10px;right:14px;background:#fff;border:0;border-radius:999px;padding:8px 16px;font:inherit;font-weight:700;cursor:pointer}
.warn{background:#fef3c7;color:#92400e;padding:12px 16px;border-radius:var(--r);margin-top:16px}.pv{background:#111827;color:#fff;text-align:center;font-size:.85rem;padding:6px}
:focus-visible{outline:3px solid var(--s);outline-offset:2px}@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important;scroll-behavior:auto!important}.hero .sl img:first-child{opacity:1}}`;


// ---- Visual iOS / Clima (Apple): vidro fosco, sombras suaves, botões em pílula, tipografia do sistema; impressão limpa ----
const IOS_CSS = `body{background:radial-gradient(1100px 520px at 12% -140px,color-mix(in srgb,var(--p) 18%,transparent),transparent 70%),radial-gradient(900px 480px at 100% 0,color-mix(in srgb,var(--s) 10%,transparent),transparent 65%),var(--bg);background-repeat:no-repeat;letter-spacing:-.003em}
h1,h2,h3{letter-spacing:-.024em;font-weight:700}
.hd{background:color-mix(in srgb,var(--hb) 74%,transparent);-webkit-backdrop-filter:saturate(180%) blur(24px);backdrop-filter:saturate(180%) blur(24px);border-bottom:1px solid color-mix(in srgb,var(--hf) 9%,transparent)}
.lg img{border-radius:12px;box-shadow:0 1px 3px #0002}
/* logomarca em 3D: placa em relevo com brilho, sombra profunda e leve inclinação ao passar o mouse */
.emb{overflow:visible}.lg{perspective:600px}.lgm,.lg img{transition:transform .35s ease,box-shadow .35s ease}.lgm{background:linear-gradient(145deg,#fff,#e9edf1);border:1px solid rgb(255 255 255/.9);border-radius:16px!important;padding:6px 14px 8px 8px!important;box-shadow:inset 0 2px 2px #fff,inset 0 -3px 6px rgb(0 0 0/.08),0 2px 0 rgb(0 0 0/.06),0 10px 22px -6px rgb(0 0 0/.45),0 22px 34px -16px rgb(0 0 0/.35)}.lg:hover .lgm,.lg:hover img{transform:rotateX(8deg) rotateY(-10deg) translateY(-2px)}.lg img{filter:drop-shadow(0 2px 0 rgb(0 0 0/.12)) drop-shadow(0 8px 10px rgb(0 0 0/.3))}@media(prefers-reduced-motion:reduce){.lg:hover .lgm,.lg:hover img{transform:none}}
.mn a{border-radius:999px}.mn a:hover{background:color-mix(in srgb,currentColor 12%,transparent)}
.r-suave .btn,.r-redondo .btn{border-radius:999px}.btn{font-weight:650;letter-spacing:-.005em;box-shadow:0 1px 2px #0002}.btn:hover{box-shadow:0 8px 22px color-mix(in srgb,var(--p) 35%,transparent)}.btn.o{box-shadow:none}
.pc,.box,.fm,.flt,.svc div,.ct a,.ct div,.vd,.kv div,.cats a,.nb,.emp,.cmp th{border:1px solid color-mix(in srgb,var(--tx) 7%,transparent);box-shadow:0 1px 2px rgb(0 0 0/.04),0 10px 30px rgb(0 0 0/.06)}
.pc{transition:transform .22s cubic-bezier(.2,.8,.2,1),box-shadow .22s}.pc:hover{transform:translateY(-4px);box-shadow:0 2px 4px rgb(0 0 0/.05),0 22px 48px rgb(0 0 0/.14)}
.sch{background:color-mix(in srgb,var(--card) 80%,transparent);-webkit-backdrop-filter:saturate(180%) blur(26px);backdrop-filter:saturate(180%) blur(26px);border:1px solid color-mix(in srgb,#fff 45%,transparent);box-shadow:0 24px 60px rgb(0 0 0/.28)}
.bdg span{background:rgb(255 255 255/.8);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px)}.cnt{-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);background:#0007}
.pr{font-weight:700;letter-spacing:-.02em}.kv b{letter-spacing:-.02em}
.svc i,.tags span{border-radius:999px}.svc i{border-radius:14px}
.cats a{border-radius:999px;padding:10px 20px;min-width:0}.cats a.on{background:var(--p);color:var(--pf);border-color:transparent}.cats a.on small{color:inherit;opacity:.8}
.favb,.cmpb{-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);background:rgb(255 255 255/.82)}
.fab{box-shadow:0 10px 30px rgb(31 157 85/.45)}
.fm input,.fm select,.fm textarea{border-radius:14px}
footer{border-radius:28px 28px 0 0}
@media print{@page{margin:14mm}html,body{background:#fff!important;color:#111!important}body{letter-spacing:0}.hd,.fab,#ebar,.sch,.pv,.hero .sl,.hero:after,.favb,.cmpb,.acts,form,.map,.vds,.gal,dialog{display:none!important}.hero,.hero.cor{background:#fff!important;color:#111!important}*{box-shadow:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}.pc,.box,.kv div,.svc div,.ct a,.ct div{border-color:#bbb!important;break-inside:avoid}a{color:inherit}footer{background:#fff!important;color:#111!important}}`;
const PRO_CSS = `.bdg .nw,.tags .nw{background:#16a34a!important;color:#fff!important}.m2{font-size:.82rem;color:var(--mut);margin-top:-2px}
.car{display:flex;width:100%;height:100%;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none}.car::-webkit-scrollbar{display:none}.car img{flex:0 0 100%;width:100%;height:100%;object-fit:cover;scroll-snap-align:start}
.cnav{position:absolute;top:50%;transform:translateY(-50%);width:32px;height:32px;border-radius:999px;border:0;background:rgb(255 255 255/.88);color:#111;font-size:1.1rem;cursor:pointer;opacity:0;transition:opacity .2s;display:grid;place-items:center;box-shadow:0 1px 4px #0003}.cnav.l{left:8px}.cnav.r{right:8px}.pc:hover .cnav,.cnav:focus-visible{opacity:1}
.xp{margin:4px 0 22px}.xp h3{font-size:.95rem;margin:0 0 10px;color:var(--mut);font-weight:700}.chips{display:flex;gap:8px;overflow-x:auto;padding-bottom:4px;scrollbar-width:thin}.chips a{flex:none;display:flex;align-items:center;gap:8px;background:var(--card);border:1px solid var(--line);border-radius:999px;padding:8px 14px;font-weight:600;font-size:.92rem;white-space:nowrap}.chips a small{color:var(--mut);font-weight:400}.chips a b{background:color-mix(in srgb,var(--p) 12%,transparent);color:var(--pt);border-radius:999px;padding:1px 8px;font-size:.78rem}.chips a:hover{border-color:var(--p)}
.rvl{display:flex;gap:14px;overflow-x:auto;padding-bottom:6px}.rvl a{flex:0 0 220px;background:var(--card);border:1px solid var(--line);border-radius:var(--r);overflow:hidden}.rvl img,.rvl .ni{width:100%;aspect-ratio:4/3;object-fit:cover;background:var(--line)}.rvl div{padding:10px 12px}.rvl b{display:block;font-size:1rem}.rvl small{display:block;color:var(--mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.crumb{font-size:.9rem;color:var(--mut)}.crumb a{color:var(--pt)}.meta{color:var(--mut);font-size:.88rem;margin:8px 0 0}
.cst{border:1px solid var(--line);border-radius:calc(var(--r) - 4px);padding:12px 14px;margin:0 0 16px;display:grid;gap:6px}.cst h3{font-size:.85rem;text-transform:uppercase;letter-spacing:.04em;color:var(--mut);margin:0 0 2px}.cst div{display:flex;justify-content:space-between;gap:8px;font-size:.95rem}.cst .tt{border-top:1px solid var(--line);padding-top:8px;margin-top:2px;font-size:1.05rem}
.bkr{display:flex;gap:12px;align-items:center;border:1px solid var(--line);border-radius:calc(var(--r) - 4px);padding:10px 12px;margin:0 0 16px}.bkr img,.bkr .bi{width:52px;height:52px;border-radius:999px;object-fit:cover;flex:none;background:color-mix(in srgb,var(--p) 14%,transparent);color:var(--pt);display:grid;place-items:center;font-weight:800}.bkr small{display:block;color:var(--mut);font-size:.8rem}.bkr b{display:block}
.mbar{display:none}@media(max-width:960px){.mbar{position:fixed;left:0;right:0;bottom:0;z-index:35;display:flex;gap:8px;align-items:center;padding:10px 14px calc(10px + env(safe-area-inset-bottom));background:color-mix(in srgb,var(--card) 88%,transparent);-webkit-backdrop-filter:saturate(180%) blur(20px);backdrop-filter:saturate(180%) blur(20px);border-top:1px solid var(--line)}.mbar div{flex:1;min-width:0;line-height:1.2}.mbar b{display:block;font-size:1.1rem}.mbar small{color:var(--mut);font-size:.78rem}.mbar .btn{min-height:44px;padding:0 16px;width:auto}.mbar .btn.wa{padding:0 14px}body:has(.mbar) .fab{display:none}body:has(.mbar) #ebar{bottom:84px}body:has(.mbar) footer{padding-bottom:96px}}
.bdg .dw,.tags .dw{background:#dc2626!important;color:#fff!important}.drp{background:color-mix(in srgb,#dc2626 9%,transparent);color:#b91c1c;border-radius:calc(var(--r) - 4px);padding:10px 14px;margin:0 0 16px;font-weight:700}.drp small{display:block;font-weight:400;color:var(--mut)}
.pls{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr));gap:12px}.pls button{border:1px solid var(--line);background:#fff;border-radius:calc(var(--r) - 4px);padding:8px;cursor:zoom-in;font:inherit;color:#111;display:grid;gap:6px}.pls img{width:100%;aspect-ratio:4/3;object-fit:contain}
dialog.pz{width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:#fff}.pzt{position:fixed;top:10px;right:12px;display:flex;gap:8px;z-index:2}.pzt button{border:0;border-radius:999px;background:#111827;color:#fff;font:inherit;font-weight:700;min-width:44px;height:44px;padding:0 14px;cursor:pointer}.pzs{width:100%;height:100%;overflow:auto;padding:64px 8px 16px;box-sizing:border-box;touch-action:pan-x pan-y pinch-zoom}.pzs img{display:block;margin:auto;max-width:none;transition:width .2s}
.mdraw{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 10px}.mdraw .btn{min-height:40px}.mdraw .mh{font-size:.9rem;color:var(--mut);flex-basis:100%}.map.drawing{cursor:crosshair;outline:2px dashed var(--p);outline-offset:2px}
.tour{aspect-ratio:16/10;border-radius:calc(var(--r) - 4px);overflow:hidden;background:#000}.tour iframe{width:100%;height:100%;border:0;display:block}
.mkt .mrow{display:grid;grid-template-columns:1fr 1fr;gap:12px}.mkt small{display:block;color:var(--mut)}.mkt b{font-size:1.15rem}.mbarx{position:relative;height:10px;border-radius:999px;margin:16px 0 8px;background:linear-gradient(90deg,#16a34a,#eab308 50%,#dc2626)}.mbarx span{position:absolute;top:50%;width:18px;height:18px;border-radius:999px;background:#fff;border:3px solid var(--tx);transform:translate(-50%,-50%)}.mkt p{margin:0;white-space:normal;color:var(--tx);font-weight:600}.mkt p.good{color:#15803d}.mkt p.hi{color:#b91c1c}.mkt .mapn{font-weight:400;color:var(--mut)}
.nbl{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr));gap:16px}.nbl h3{font-size:1rem;margin:0 0 6px;display:flex;justify-content:space-between;gap:8px}.nbl .nc{background:color-mix(in srgb,var(--p) 12%,transparent);color:var(--pt);border-radius:999px;padding:0 9px;font-size:.8rem;line-height:1.6}.nbl ul{margin:0;padding:0;list-style:none;display:grid;gap:4px}.nbl li{display:flex;justify-content:space-between;gap:8px;font-size:.92rem;color:var(--mut)}.nbl li small{white-space:nowrap}
[hidden]{display:none!important}.slots{display:grid;gap:6px}.sl-t{font-weight:600;font-size:.92rem}.sl-b{display:flex;flex-wrap:wrap;gap:6px;color:var(--mut);font-size:.9rem}.sl-b button{border:1.5px solid var(--line);background:var(--bg);color:var(--tx);border-radius:999px;padding:8px 14px;font:inherit;font-weight:600;cursor:pointer;min-height:40px}.sl-b button[aria-pressed=true]{background:var(--p);color:var(--pf);border-color:var(--p)}
details.prop{margin-top:14px;border-top:1px solid var(--line);padding-top:14px}details.prop summary{list-style:none;width:100%;justify-content:center;cursor:pointer}details.prop summary::-webkit-details-marker{display:none}details.prop[open] summary{margin-bottom:12px}.fm .nt,.est .nt{font-size:.82rem;color:var(--mut);margin:0}
.est{margin-top:18px;background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:16px;display:grid;gap:10px}.est h3{margin:0;font-size:1.05rem}.est label{display:flex;flex-direction:column;gap:4px;font-weight:600;font-size:.9rem}.est select,.est input{border:1.5px solid var(--line);border-radius:10px;padding:10px 12px;min-height:46px;background:var(--bg);font:inherit;color:inherit}.est .two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px}.est select,.est input{width:100%;min-width:0}.av>div{min-width:0}.est output{display:grid;gap:2px}.est output b{font-size:1.3rem;color:var(--pt)}.est output small,.est .mut{color:var(--mut);font-size:.88rem}
.gmap{aspect-ratio:16/10;max-height:420px;width:100%;border-radius:calc(var(--r) - 4px);overflow:hidden;background:var(--line);margin-top:10px}.gmap iframe{width:100%;height:100%;border:0;display:block}
.go{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.go a{border:1px solid var(--line);background:var(--card);border-radius:999px;padding:8px 14px;font-weight:600;font-size:.92rem}.go a:hover{border-color:var(--p);color:var(--pt)}
@media print{.mbar,.cnav,.rv,.xp,.mdraw,#nb,.tour,details.prop,.est,.gmap,.go{display:none!important}}`;
const ENG_CSS = `.ph{position:relative}.favb,.cmpb{position:absolute;top:10px;width:38px;height:38px;border-radius:999px;border:0;background:#fffe;color:#111;font-size:1.15rem;cursor:pointer;display:grid;place-items:center;box-shadow:0 1px 4px #0003}.favb{right:10px}.cmpb{right:54px}.favb[aria-pressed=true]{color:#dc2626}.cmpb[aria-pressed=true]{background:var(--p);color:var(--pt)}
.acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}.acts button,.acts a{border:1px solid var(--line);background:var(--card);color:inherit;border-radius:999px;padding:8px 14px;font:inherit;cursor:pointer;text-decoration:none}.acts button[aria-pressed=true]{border-color:var(--p);color:var(--p);font-weight:600}
#ebar{position:fixed;left:50%;transform:translateX(-50%);bottom:14px;z-index:30;background:#111827;color:#fff;border-radius:999px;padding:8px 10px;display:none;gap:6px;box-shadow:0 4px 16px #0005}#ebar a{color:#fff;padding:6px 12px;border-radius:999px;text-decoration:none;background:#ffffff22}
.cmp{overflow-x:auto}.cmp table{border-collapse:collapse;width:100%;min-width:560px}.cmp th,.cmp td{border:1px solid var(--line);padding:10px;text-align:left;vertical-align:top}.cmp th{background:var(--card);width:130px}.cmp img{width:100%;max-width:240px;border-radius:var(--r)}
.nb{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:20px;margin:32px auto;max-width:900px}.nb .fm{padding:0;border:0}`;

function head(c: SiteCtx, o: { title: string; desc: string; url: string; img?: string; ld?: object | object[] }) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(o.title)}</title><meta name="description" content="${esc(o.desc)}"><link rel="canonical" href="${esc(o.url)}"><meta name="theme-color" content="${esc(c.brand.primary)}">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(o.title)}"><meta property="og:description" content="${esc(o.desc)}"><meta property="og:url" content="${esc(o.url)}">${o.img ? `<meta property="og:image" content="${esc(o.img)}"><meta name="twitter:card" content="summary_large_image">` : ''}
${c.hasLogo ? `<link rel="icon" href="/api/public/brand/${esc(c.org.slug)}/logo">` : ''}${c.preview ? '<meta name="robots" content="noindex">' : ''}
${o.ld ? `<script type="application/ld+json">${JSON.stringify(o.ld).replace(/</g, '\\u003c')}</script>` : ''}
<style>${theme(c)}${CSS}${MAP_CSS}${SIM_CSS}${ENG_CSS}${IOS_CSS}${PRO_CSS}${c.site.theme.style === 'fluxo' ? FLUX_CSS : ''}${c.site.theme.style === 'premium' ? PREM_CSS : ''}</style></head><body class="r-${c.site.theme.radius} st-${c.site.theme.style === 'fluxo' || c.site.theme.style === 'premium' ? c.site.theme.style : 'padrao'}">${c.preview ? '<div class="pv">Pré-visualização — é assim que os visitantes veem o seu site.</div>' : ''}`;
}

const orgName = (c: SiteCtx) => c.site.identity.name || c.org.public_name || c.org.name;
const whats = (c: SiteCtx) => c.site.contact.whatsapp || c.org.public_whatsapp || '';
function header(c: SiteCtx, home: boolean) {
  const root = `/v/${encodeURIComponent(c.org.slug)}`; const on = new Set(c.site.sections.filter((s) => s.on).map((s) => s.id));
  const links = ([['imoveis', 'Imóveis'], ['servicos', 'Serviços'], ['sobre', 'Sobre'], ['avaliacao', 'Avaliação'], ['contato', 'Contato']] as const).filter(([k]) => on.has(k)).map(([k, l]) => `<a href="${home ? '' : root}#${k}">${l}</a>`).join('');
  const wa = waLink(whats(c), `Olá! Vim pelo site da ${orgName(c)}.`);
  return `<header class="hd"><div class="w"><a class="lg" href="${root}">${c.hasLogo ? `<img src="/api/public/brand/${esc(c.org.slug)}/logo" alt="${esc(orgName(c))}">` : `<span role="img" class="lgm${c.site.theme.header === 'claro' && onColor(c.site.theme.bg) !== '#ffffff' ? '' : ' on'}" aria-label="${esc(orgName(c))}">${emblemSvg(52, 'hdx')}</span>`}</a>
<nav class="mn" aria-label="Seções">${links}</nav>${wa ? `<a class="btn wa" href="${esc(wa)}" rel="noopener">${ic('wa')} WhatsApp</a>` : ''}
<details class="mt"><summary aria-label="Abrir menu"><svg class="ic" viewBox="0 0 24 24" style="width:26px;height:26px"><path d="M4 7h16M4 12h16M4 17h16"/></svg></summary><nav aria-label="Menu">${links}${wa ? `<a href="${esc(wa)}" rel="noopener">WhatsApp</a>` : ''}</nav></details></div></header>`;
}
function footer(c: SiteCtx) {
  const badge = c.org.public_badge || c.org.plan === 'gratuito';
  const ig = socialUrl('instagram', c.site.contact.instagram), fb = socialUrl('facebook', c.site.contact.facebook);
  const wa = waLink(whats(c), `Olá! Vim pelo site da ${orgName(c)}.`);
  return `<footer><div class="w"><div><b>${esc(c.site.identity.footer_name || orgName(c))}</b>${brokerLine(c.site.identity) ? `<br>${esc(brokerLine(c.site.identity))}` : ''}${c.site.identity.footer_address ? `<br>${esc(c.site.identity.footer_address)}` : ''}<br>${esc(c.site.footer || 'Valores e disponibilidade podem mudar sem aviso.')}</div><div>${[ig && `<a href="${esc(ig)}" rel="noopener">Instagram</a>`, fb && `<a href="${esc(fb)}" rel="noopener">Facebook</a>`].filter(Boolean).join(' · ')}${badge ? `<br>Site feito com <a href="${esc(c.base)}/cadastrar?ref=${esc(c.org.slug)}">ImobFlow</a>` : ''}<br><a href="${esc(c.base)}/privacidade#visitantes" rel="noopener">Privacidade e cookies</a></div></div></footer>
<div id="ebar" role="region" aria-label="Favoritos e comparação"></div>
${wa ? `<a class="fab" href="${esc(wa)}" rel="noopener" aria-label="Conversar no WhatsApp">${ic('wa')}</a>` : ''}${c.site.theme.style === 'premium' ? `<script>${PREM_JS}</script>` : ''}`;
}

function prices(p: any, fin?: string) {
  if (!p.show_price) return '<div class="pr c">Valor sob consulta</div>';
  const list = ([['venda', p.price_sale, ''], ['aluguel', p.price_rent, '/mês'], ['arrendamento', p.price_lease, '/ano']] as const).filter(([, v]) => v != null);
  if (!list.length) return '<div class="pr c">Valor sob consulta</div>';
  const main = list.find(([k]) => k === fin || (fin === 'temporada' && k === 'aluguel')) ?? list[0];
  return `<div class="pr"><small>${FIN[main[0]]} </small>${brl(Number(main[1]))}<small>${main[2]}</small></div>`;
}
const facts = (p: any) => [p.bedrooms != null && `<span>${ic('bed')}${p.bedrooms} ${p.bedrooms === 1 ? 'quarto' : 'quartos'}</span>`, p.bathrooms != null && `<span>${ic('bath')}${p.bathrooms} banh.</span>`, p.parking != null && `<span>${ic('car')}${p.parking} ${p.parking === 1 ? 'vaga' : 'vagas'}</span>`, p.area_total && `<span>${ic('area')}${Number(p.area_total).toLocaleString('pt-BR')} ${AREA[p.area_unit] ?? ''}</span>`].filter(Boolean).join('');
const place = (p: any) => [p.neighborhood, p.city && `${p.city}${p.state ? '/' + p.state : ''}`].filter(Boolean).join(', ');

export function propCard(c: SiteCtx, p: any, fin?: string) {
  const href = `/v/${encodeURIComponent(c.org.slug)}/imovel/${esc(p.public_code)}`;
  const dp = dropOf(p.price_drop, p);
  const badges = [dp && `<span class="dw">↓ ${brl(dp.off)}</span>`, isNew(p.published_at) && '<span class="nw">Novo</span>', p.featured && '<span class="f">Destaque</span>', ...p.purposes.slice(0, 2).map((x: string) => `<span>${esc(FIN[x] ?? x)}</span>`)].filter(Boolean).join('');
  const ids: string[] = Array.isArray(p.photo_ids) ? p.photo_ids.slice(0, 5) : [];
  const m2 = p.show_price && (!fin || fin === 'venda') ? perM2(p.price_sale, p.area_total, p.area_unit) : null;
  return `<a class="pc" href="${href}" data-code="${esc(p.public_code)}"><div class="ph">${ids.length > 1 ? `<div class="car" tabindex="-1">${ids.map((id, i) => `<img src="${photo(id)}" alt="${i ? '' : esc(p.title)}" loading="lazy" decoding="async">`).join('')}</div>` : p.cover_id ? `<img src="${photo(p.cover_id)}" alt="${esc(p.title)}" loading="lazy" decoding="async">` : '<div class="ni">Sem foto</div>'}<div class="bdg">${badges}</div>${p.photo_count > 1 || p.video_count ? `<span class="cnt">${p.photo_count > 1 ? `${p.photo_count} fotos` : ''}${p.video_count ? `${p.photo_count > 1 ? ' · ' : ''}${ic('play')}vídeo` : ''}</span>` : ''}</div>
<div class="bd">${prices(p, fin)}${m2 ? `<div class="m2">${brl(m2)}/m²</div>` : ''}<h3>${esc(p.title)}</h3><div class="loc">${ic('pin')}${esc([subLabel(p.subtype), place(p)].filter(Boolean).join(' · '))}</div>${p.description ? `<p class="ds">${esc(String(p.description).replace(/\s+/g, ' ').slice(0, 220))}</p>` : ''}${facts(p) ? `<div class="fx">${facts(p)}</div>` : ''}</div></a>`;
}

function filterForm(c: SiteCtx, rows: any[], f: Filters, count: number) {
  const opt = (v: string, l: string, cur?: string | number) => `<option value="${esc(v)}"${String(cur ?? '') === v ? ' selected' : ''}>${esc(l)}</option>`;
  const types = [...new Set(rows.map((r) => r.subtype))].sort((a, b) => subLabel(a).localeCompare(subLabel(b)));
  const cities = [...new Set(rows.map((r) => r.city).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const hoods = [...new Set(rows.filter((r) => !f.cidade || r.city === f.cidade).map((r) => r.neighborhood).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const active = hasFilters(f);
  return `<form class="flt" method="get" action="/v/${encodeURIComponent(c.org.slug)}#imoveis"><details open data-active="${active ? 1 : 0}"><summary>Filtrar imóveis <span class="lnk">${count} resultado(s)</span></summary>
<div class="fg"><label>Finalidade<select name="fin">${opt('', 'Todas', f.fin)}${Object.entries(FIN).map(([k, l]) => opt(k, l, f.fin)).join('')}</select></label>
<label>Tipo<select name="tipo">${opt('', 'Todos', f.tipo)}${types.map((t) => opt(t, subLabel(t), f.tipo)).join('')}</select></label>
<label>Cidade<select name="cidade">${opt('', 'Todas', f.cidade)}${cities.map((t) => opt(t, t, f.cidade)).join('')}</select></label>
${hoods.length ? `<label>Bairro<select name="bairro">${opt('', 'Todos', f.bairro)}${hoods.map((t) => opt(t, t, f.bairro)).join('')}</select></label>` : ''}
<label>Região<select name="zona">${opt('', 'Todas', f.zona)}${opt('urbano', 'Urbano', f.zona)}${opt('rural', 'Rural', f.zona)}${opt('litoral', 'Litoral', f.zona)}</select></label>
<label>Preço mínimo<input name="min" inputmode="numeric" placeholder="R$" value="${f.min ?? ''}"></label><label>Preço máximo<input name="max" inputmode="numeric" placeholder="R$" value="${f.max ?? ''}"></label>
<label>Quartos<select name="quartos">${opt('', 'Qualquer', f.quartos)}${[1, 2, 3, 4].map((n) => opt(String(n), `${n}+`, f.quartos)).join('')}</select></label>
<label>Vagas<select name="vagas">${opt('', 'Qualquer', f.vagas)}${[1, 2, 3].map((n) => opt(String(n), `${n}+`, f.vagas)).join('')}</select></label>
<label>Área mínima<input name="area" inputmode="numeric" placeholder="m² ou ha" value="${f.area ?? ''}"></label>
<label>Palavra-chave<input name="q" type="search" placeholder="piscina, centro…" value="${esc(f.q ?? '')}" maxlength="60"></label>
<label>Ordenar<select name="ordem">${opt('recentes', 'Mais recentes', f.ordem)}${opt('menor', 'Menor preço', f.ordem)}${opt('maior', 'Maior preço', f.ordem)}${opt('area', 'Maior área', f.ordem)}</select></label></div>
<div class="ac">${active ? `<a class="lnk" href="/v/${encodeURIComponent(c.org.slug)}#imoveis">Limpar filtros</a>` : ''}<button class="btn" type="submit">Ver ${count} imóve${count === 1 ? 'l' : 'is'}</button></div></details></form>`;
}

function appraisal(c: SiteCtx, token: string, consent: string, mk?: Market) {
  const hoods = mk ? Object.values(mk.hoods).sort((a, b) => a.name.localeCompare(b.name)) : [];
  const cities = mk ? Object.values(mk.cities).sort((a, b) => a.name.localeCompare(b.name)) : [];
  const est = hoods.length || cities.length ? `<div class="est" id="est" data-mk="${esc(JSON.stringify({ h: hoods.map((h) => [`${h.name}${h.city ? ` (${h.city})` : ''}`, h.m2, h.n]), c: cities.map((x) => [x.name, x.m2, x.n]) }))}"><h3>Estimativa instantânea</h3>
<div class="two"><label>Bairro ou cidade<select name="mk"><option value="">Escolha…</option>${hoods.length ? `<optgroup label="Bairros">${hoods.map((h, i) => `<option value="h${i}">${esc(h.name)}${h.city ? ` (${esc(h.city)})` : ''}</option>`).join('')}</optgroup>` : ''}${cities.length ? `<optgroup label="Cidade inteira">${cities.map((x, i) => `<option value="c${i}">${esc(x.name)}</option>`).join('')}</optgroup>` : ''}</select></label><label>Área (m²)<input name="area" inputmode="numeric" placeholder="Ex.: 80"></label></div>
<output aria-live="polite"><span class="mut">Escolha o bairro e informe a área para ver uma faixa de valor.</span></output><p class="nt">Baseada na mediana do m² dos imóveis à venda anunciados por nós na região. Não é laudo: o valor final depende de estado, andar, vista e documentação.</p></div>` : '';
  return `<div class="av"><div><h2>Quanto vale o seu imóvel?</h2><p style="color:var(--mut)">Conte um pouco sobre o imóvel e combinamos a avaliação com um corretor.</p><ul><li>Urbanos, rurais e no litoral</li><li>Venda, aluguel ou arrendamento</li><li>Sem compromisso</li></ul>${est}</div>
<form class="fm" id="af" novalidate data-token="${esc(token)}"><div class="two"><label>Seu nome<input name="name" required maxlength="120" autocomplete="name"></label><label>Telefone com DDD<input name="phone" inputmode="tel" autocomplete="tel"></label></div><label>E-mail<input name="email" type="email" autocomplete="email"></label>
<div class="two"><label>Tipo de imóvel<select name="property_type"><option value="casa">Casa</option><option value="apartamento">Apartamento</option><option value="terreno">Terreno</option><option value="rural">Rural (sítio, fazenda, chácara)</option><option value="comercial">Comercial</option><option value="outro">Outro</option></select></label><label>Bairro e cidade<input name="address" required maxlength="200" placeholder="Ex.: Centro, Campinas/SP"></label></div>
<label>Observações (opcional)<textarea name="message" rows="3" maxlength="1000"></textarea></label><div class="hp" aria-hidden="true"><label>Site<input name="website" tabindex="-1" autocomplete="off"></label></div>
<label class="ck"><input type="checkbox" name="consent"> <span>${esc(consent)}</span></label><button class="btn" type="submit">Solicitar avaliação</button><p role="status"></p></form></div>`;
}

const SCRIPT = (slug: string) => `<script>(function(){var sl=${JSON.stringify(slug)};
function send(f,url,body,ok){var m=f.querySelector('[role=status]');var v=Object.fromEntries(new FormData(f));
 if(!v.name||v.name.trim().length<2){m.textContent='Informe seu nome.';return}
 if(!v.phone&&!v.email){m.textContent='Informe telefone ou e-mail para retornarmos.';return}
 if(f.address&&(!v.address||v.address.trim().length<3)){m.textContent='Informe o bairro e a cidade do imóvel.';return}
 if(!f.consent.checked){m.textContent='Marque a autorização para enviarmos seu contato.';return}
 m.textContent='Enviando…';
 fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body(v))}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||'Erro');m.textContent=ok;f.reset();})}).catch(function(e){m.textContent=e.message||'Não foi possível enviar. Tente de novo.'});}
var af=document.getElementById('af');if(af)af.addEventListener('submit',function(e){e.preventDefault();send(af,'/api/public/vitrine/'+sl+'/avaliacao',function(v){var ea2=document.querySelector('#est input');return{token:af.dataset.token,area:ea2&&pn(ea2.value)>=10?pn(ea2.value):undefined,name:v.name,phone:v.phone||undefined,email:v.email||undefined,property_type:v.property_type,address:v.address,message:v.message||undefined,website:v.website||'',consent:true}},'Recebemos seu pedido! Entraremos em contato para combinar a avaliação.')});
var lf=document.getElementById('lf');if(lf)lf.addEventListener('submit',function(e){e.preventDefault();var vt=lf.elements.namedItem('visit_time'),vd=lf.elements.namedItem('visit_date'),tm=vt&&vt.value&&vd&&vd.value?vd.value.split('-').reverse().slice(0,2).join('/')+' às '+vt.value.replace(':00','h'):'';
 send(lf,'/api/public/leads',function(v){return{code:lf.dataset.code,token:lf.dataset.token,name:v.name,phone:v.phone||undefined,email:v.email||undefined,message:v.message||undefined,visit_date:v.visit_date||undefined,visit_period:v.visit_time?undefined:(v.visit_period||undefined),visit_time:v.visit_date&&v.visit_time?v.visit_time:undefined,website:v.website||'',consent:true,ref:'vitrine'}},tm?'Visita reservada para '+tm+'! O corretor vai confirmar com você.':'Recebemos seu contato! Em breve retornaremos.');if(tm)setTimeout(function(){var sb=lf.querySelector('.slots');if(sb)sb.hidden=true},50)});
var pn=function(x){return Number(String(x||'').replace(/[^0-9,]/g,'').replace(',','.'))};
var sw=lf&&lf.querySelector('.slots');if(sw){var di=lf.elements.namedItem('visit_date'),ti=lf.elements.namedItem('visit_time'),bx=sw.querySelector('.sl-b'),per=lf.querySelector('.per');
 di.addEventListener('change',function(){ti.value='';bx.innerHTML='';if(!di.value){sw.hidden=true;if(per)per.hidden=false;return}sw.hidden=false;bx.textContent='Carregando horários…';
  fetch('/api/public/p/'+sw.dataset.code+'/slots?date='+encodeURIComponent(di.value)).then(function(r){return r.json()}).then(function(j){bx.innerHTML='';var sl=j.slots||[];
   if(!sl.length){bx.textContent='Sem horários livres nesse dia. Escolha outro dia ou um período.';if(per)per.hidden=false;return}if(per)per.hidden=true;
   sl.forEach(function(h){var b=document.createElement('button');b.type='button';b.textContent=h.replace(':00','h');b.setAttribute('aria-pressed','false');b.addEventListener('click',function(){bx.querySelectorAll('button').forEach(function(x){x.setAttribute('aria-pressed','false')});b.setAttribute('aria-pressed','true');ti.value=h});bx.appendChild(b)})}).catch(function(){bx.textContent='';sw.hidden=true;if(per)per.hidden=false})})}
var pf=document.getElementById('pf');if(pf)pf.addEventListener('submit',function(e){e.preventDefault();var m=pf.querySelector('[role=status]');if(!(pn(pf.elements.namedItem('amount').value)>0)){m.textContent='Informe o valor da proposta.';return}
 send(pf,'/api/public/proposals',function(v){return{code:pf.dataset.code,token:pf.dataset.token,name:v.name,phone:v.phone||undefined,email:v.email||undefined,purpose:v.purpose,amount:pn(v.amount),payment:v.payment,down_payment:v.down_payment?pn(v.down_payment):undefined,valid_days:Number(v.valid_days),message:v.message||undefined,website:v.website||'',consent:true}},'Proposta enviada! O corretor leva ao proprietário e retorna para você.')});
var est=document.getElementById('est');if(est){var mk={};try{mk=JSON.parse(est.dataset.mk)}catch(e){}var es=est.querySelector('select'),ea=est.querySelector('input'),eo=est.querySelector('output');
 var fmt=function(v){return v.toLocaleString('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:0})};
 var calc=function(){var k=es.value,a=pn(ea.value),r=k?(k[0]==='h'?mk.h:mk.c)[Number(k.slice(1))]:null;if(!r||!(a>=10)||a>100000){eo.innerHTML='<span class="mut">Escolha o bairro e informe a área para ver uma faixa de valor.</span>';return}
  var v=r[1]*a,lo=Math.round(v*0.88/1000)*1000,hi=Math.round(v*1.12/1000)*1000;eo.innerHTML='';var b=document.createElement('b');b.textContent=fmt(lo)+' a '+fmt(hi);var sm=document.createElement('small');sm.textContent='Média de '+fmt(r[1])+'/m² em '+r[0]+' ('+r[2]+' anúncios)';eo.appendChild(b);eo.appendChild(sm);
  var af2=document.getElementById('af');if(af2&&af2.elements.namedItem('address')&&!af2.elements.namedItem('address').value)af2.elements.namedItem('address').value=r[0]};
 es.addEventListener('change',calc);ea.addEventListener('input',calc)}
var nb=document.getElementById('nb');if(nb){var go=function(){fetch('/api/public/p/'+nb.dataset.code+'/nearby').then(function(r){return r.json()}).then(function(j){var cs=j.cats||[];if(!cs.length)return;var l=nb.querySelector('.nbl');
  cs.forEach(function(c){var d=document.createElement('div');var h=document.createElement('h3');h.textContent=c.label;var n=document.createElement('span');n.className='nc';n.textContent=c.count>=50?'50+':String(c.count);h.appendChild(n);d.appendChild(h);
   var u=document.createElement('ul');c.items.forEach(function(i){var li=document.createElement('li');li.textContent=i.name;if(i.dist!=null){var s2=document.createElement('small');s2.textContent=i.dist<1000?i.dist+' m':(i.dist/1000).toFixed(1).replace('.',',')+' km';li.appendChild(s2)}u.appendChild(li)});d.appendChild(u);l.appendChild(d)});
  nb.querySelector('.mapn').textContent=(j.exact?'Distâncias em linha reta, num raio de 1 km.':'Num raio de cerca de 1 km da região do imóvel.')+' Dados do OpenStreetMap.';nb.hidden=false}).catch(function(){})};
 if('IntersectionObserver' in window){var io=new IntersectionObserver(function(en){if(en[0].isIntersecting){io.disconnect();go()}},{rootMargin:'400px'});io.observe(nb.parentNode)}else go()}
var K=function(n){return 'imf:'+n+':'+sl},rd=function(n){try{return JSON.parse(localStorage.getItem(K(n))||'[]')}catch(e){return[]}},wr=function(n,v){try{localStorage.setItem(K(n),JSON.stringify(v))}catch(e){}};
var bar=document.getElementById('ebar');
function paint(){var fv=rd('fav'),cp=rd('cmp');document.querySelectorAll('[data-fav]').forEach(function(b){b.setAttribute('aria-pressed',fv.indexOf(b.dataset.fav)>-1?'true':'false')});document.querySelectorAll('[data-cmp]').forEach(function(b){b.setAttribute('aria-pressed',cp.indexOf(b.dataset.cmp)>-1?'true':'false')});
 if(bar){var h='';if(fv.length)h+='<a href="/v/'+sl+'/favoritos?c='+fv.join(',')+'">♥ Favoritos ('+fv.length+')</a>';if(cp.length>1)h+='<a href="/v/'+sl+'/comparar?c='+cp.join(',')+'">⇄ Comparar ('+cp.length+')</a>';else if(cp.length===1)h+='<span style="padding:6px 10px">Escolha mais 1 para comparar</span>';bar.innerHTML=h;bar.style.display=h?'flex':'none'}}
function tog(n,code,max){var v=rd(n),i=v.indexOf(code);if(i>-1)v.splice(i,1);else{if(max&&v.length>=max){alert('Compare até '+max+' imóveis por vez.');return}v.push(code)}wr(n,v);paint()}
document.querySelectorAll('.pc[data-code]').forEach(function(a){var ph=a.querySelector('.ph');if(!ph)return;var c=a.dataset.code;
 [['fav','♥','Favoritar'],['cmp','⇄','Comparar']].forEach(function(x){var b=document.createElement('button');b.type='button';b.className=x[0]+'b';b.dataset[x[0]]=c;b.textContent=x[1];b.setAttribute('aria-label',x[2]+' imóvel');b.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();tog(x[0],c,x[0]==='cmp'?3:0)});ph.appendChild(b)})});
document.querySelectorAll('.acts [data-fav],.acts [data-cmp]').forEach(function(b){b.addEventListener('click',function(){if(b.dataset.fav)tog('fav',b.dataset.fav,0);else tog('cmp',b.dataset.cmp,3)})});
document.querySelectorAll('[data-rmfav]').forEach(function(b){b.addEventListener('click',function(){var v=rd('fav').filter(function(x){return x!==b.dataset.rmfav});wr('fav',v);var c=b.closest('.pcw');if(c)c.remove();paint()})});
paint();
var nf=document.getElementById('nf');if(nf)nf.addEventListener('submit',function(e){e.preventDefault();send(nf,'/api/public/vitrine/'+sl+'/alertas',function(v){return{token:nf.dataset.token,name:v.name,phone:v.phone||undefined,email:v.email||undefined,purpose:v.purpose||undefined,kind:v.kind||undefined,city:v.city||undefined,max_price:v.max_price?Number(String(v.max_price).replace(/\\./g,'').replace(',','.')):undefined,min_bedrooms:v.min_bedrooms?Number(v.min_bedrooms):undefined,consent:true,website:v.website||''}},'Pronto! Avisaremos quando chegar um imóvel assim.')});
var fd=document.querySelector('.flt details');if(fd&&fd.dataset.active==='0'&&matchMedia('(max-width:760px)').matches)fd.open=false;
document.querySelectorAll('.flt select').forEach(function(s){s.addEventListener('change',function(){if(matchMedia('(min-width:761px)').matches)s.form.submit()})});
var lb=document.getElementById('lb');document.querySelectorAll('[data-lb]').forEach(function(a){a.addEventListener('click',function(e){if(!lb||!lb.showModal)return;e.preventDefault();lb.showModal();var t=document.getElementById(a.dataset.lb);if(t)t.scrollIntoView()})});
if(lb)lb.querySelector('button').addEventListener('click',function(){lb.close()});
document.querySelectorAll('.pc .car').forEach(function(cr){if(!matchMedia('(hover:hover)').matches)return;[['l','‹',-1],['r','›',1]].forEach(function(x){var b=document.createElement('button');b.type='button';b.className='cnav '+x[0];b.textContent=x[1];b.setAttribute('aria-label',x[2]<0?'Foto anterior':'Próxima foto');b.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();cr.scrollBy({left:x[2]*cr.clientWidth,behavior:'smooth'})});cr.parentNode.appendChild(b)})});
var rvd=document.getElementById('rvd');if(rvd){try{var it=JSON.parse(rvd.dataset.rv);var rv=rd('rv').filter(function(x){return x&&x.c!==it.c});rv.unshift(it);wr('rv',rv.slice(0,8))}catch(e){}}
var rvs=document.getElementById('vistos');if(rvs){var rl=rd('rv').filter(function(x){return x&&/^[a-z0-9]{6,12}$/.test(x.c)}),live={};document.querySelectorAll('.pc[data-code]').forEach(function(a){live[a.dataset.code]=1});rl=rl.filter(function(x){return live[x.c]}).slice(0,8);
 if(rl.length){var box=rvs.querySelector('.rvl');rl.forEach(function(x){var a=document.createElement('a');a.href='/v/'+sl+'/imovel/'+x.c;var im=x.i&&/^[0-9a-f-]{36}$/.test(x.i)?document.createElement('img'):document.createElement('span');if(x.i&&im.tagName==='IMG'){im.src='/api/public/files/'+x.i+'?w=480';im.alt='';im.loading='lazy'}else im.className='ni';var d=document.createElement('div'),b=document.createElement('b'),s1=document.createElement('small'),s2=document.createElement('small');b.textContent=String(x.p||'');s1.textContent=String(x.t||'');s2.textContent=String(x.l||'');d.appendChild(b);d.appendChild(s1);d.appendChild(s2);a.appendChild(im);a.appendChild(d);box.appendChild(a)});rvs.hidden=false}}
document.querySelectorAll('[data-visit]').forEach(function(a){a.addEventListener('click',function(e){var f=document.getElementById('lf');if(!f)return;e.preventDefault();f.scrollIntoView({behavior:'smooth',block:'start'});var v=f.elements.namedItem('visit_date');if(v){var t=new Date(Date.now()+864e5);if(!v.value){v.value=t.toISOString().slice(0,10);v.dispatchEvent(new Event('change'))}setTimeout(function(){v.focus()},400)}})});
var pz=document.getElementById('pz');if(pz&&pz.showModal){var pim=pz.querySelector('img'),zl=1,zs=function(){pim.style.width=Math.round(zl*100)+'%'};document.querySelectorAll('[data-pz]').forEach(function(b){b.addEventListener('click',function(){pim.src=b.dataset.pz;zl=1;zs();pz.showModal()})});
 pz.querySelectorAll('[data-z]').forEach(function(b){b.addEventListener('click',function(){var z=b.dataset.z;if(z==='x'){pz.close();return}zl=Math.max(1,Math.min(4,zl+(z==='+'?.5:-.5)));zs()})});pim.addEventListener('dblclick',function(){zl=zl>1?1:2;zs()})}
document.querySelectorAll('.mt nav a').forEach(function(a){a.addEventListener('click',function(){a.closest('details').open=false})});})();</script>`;


function alertBox(c: SiteCtx, token: string) {
  const cities = [...new Set((c as any).cities ?? [])] as string[];
  return `<section class="sc" id="avisos"><div class="nb"><h2 style="margin-top:0">Receba avisos de novos imóveis</h2><p style="color:var(--mut)">Diga o que procura e a gente avisa quando chegar algo parecido.</p>
<form class="fm" id="nf" novalidate data-token="${esc(token)}"><div class="two"><label>Seu nome<input name="name" required maxlength="120" autocomplete="name"></label><label>Telefone com DDD<input name="phone" inputmode="tel" autocomplete="tel"></label></div><label>E-mail<input name="email" type="email" autocomplete="email"></label>
<div class="two"><label>Finalidade<select name="purpose"><option value="">Qualquer</option>${Object.entries(FIN).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label><label>Região<select name="kind"><option value="">Qualquer</option><option value="urbano">Urbano</option><option value="rural">Rural</option></select></label></div>
<div class="two"><label>Cidade<input name="city" maxlength="80"></label><label>Preço máximo (R$)<input name="max_price" inputmode="numeric"></label></div><label>Quartos (mínimo)<select name="min_bedrooms"><option value="">Qualquer</option>${[1, 2, 3, 4].map((n) => `<option>${n}</option>`).join('')}</select></label>
<div class="hp" aria-hidden="true"><label>Site<input name="website" tabindex="-1" autocomplete="off"></label></div>
<label class="ck"><input type="checkbox" name="consent"> <span>${esc(ALERT_CONSENT_TEXT)}</span></label><button class="btn" type="submit">Quero receber avisos</button><p role="status"></p></form></div></section>`;
}
const ALERT_CONSENT_TEXT = 'Autorizo receber avisos de novos imóveis por WhatsApp ou e-mail e o tratamento dos meus dados para esse fim. Posso pedir a exclusão a qualquer momento.';
const shellPage = (c: SiteCtx, title: string, root: string, inner: string) =>
  `${head(c, { title: `${title} — ${orgName(c)}`, desc: title, url: `${c.base}${root}`, ld: undefined })}<meta name="robots" content="noindex">${header(c, false)}<main class="w" style="padding-top:24px">${inner}</main>${footer(c)}${SCRIPT(c.org.slug)}</body></html>`;

/** Lista dos favoritos do visitante (códigos vêm da URL; só aparecem imóveis publicados desta imobiliária). */
export function renderFavorites(c: SiteCtx, rows: any[], codes: string[]) {
  const root = `/v/${encodeURIComponent(c.org.slug)}`;
  const list = codes.map((k) => rows.find((r) => r.public_code === k)).filter(Boolean);
  const wa = list.length ? waLink(whats(c), `Olá! Tenho interesse nestes imóveis:\n${list.map((p) => `• ${p.title} — ${c.base}${root}/imovel/${p.public_code}`).join('\n')}`) : '';
  return shellPage(c, 'Meus favoritos', root, `<div class="crumb"><a href="${root}#imoveis">← Todos os imóveis</a></div><h1>Meus favoritos</h1>
${list.length ? `<p style="color:var(--mut)">Guardados neste aparelho. ${wa ? `<a class="lnk" href="${esc(wa)}" rel="noopener">Enviar a lista para a imobiliária</a>` : ''}</p><div class="grid">${list.map((p) => `<div class="pcw">${propCard(c, p)}<button type="button" class="btn" style="margin-top:8px;width:100%" data-rmfav="${esc(p.public_code)}">Remover dos favoritos</button></div>`).join('')}</div>` : '<div class="emp">Nenhum favorito ainda. Toque no ♥ de um imóvel para guardar.</div>'}`);
}

export function renderCompare(c: SiteCtx, rows: any[], codes: string[]) {
  const root = `/v/${encodeURIComponent(c.org.slug)}`;
  const list = codes.slice(0, 3).map((k) => rows.find((r) => r.public_code === k)).filter(Boolean);
  const price = (p: any) => !p.show_price ? 'Sob consulta' : ([['price_sale', 'Venda', ''], ['price_rent', 'Aluguel', '/mês'], ['price_lease', 'Arrend.', '/ano']] as const).filter(([k]) => p[k] != null).map(([k, l, sf]) => `${l}: ${brl(Number(p[k]))}${sf}`).join('<br>') || 'Sob consulta';
  const rowsDef: [string, (p: any) => string][] = [
    ['Valor', price], ['Finalidade', (p) => esc(p.purposes.map((x: string) => FIN[x] ?? x).join(', '))], ['Tipo', (p) => esc(subLabel(p.subtype))], ['Local', (p) => esc(place(p) || '—')],
    ['Área', (p) => p.area_total ? `${Number(p.area_total).toLocaleString('pt-BR')} ${AREA[p.area_unit] ?? ''}` : '—'], ['Quartos', (p) => String(p.bedrooms ?? '—')], ['Banheiros', (p) => String(p.bathrooms ?? '—')], ['Vagas', (p) => String(p.parking ?? '—')],
  ];
  const body = list.length < 2 ? '<div class="emp">Escolha pelo menos 2 imóveis (botão ⇄ nos cartões) para comparar.</div>' : `<div class="cmp"><table><thead><tr><th></th>${list.map((p) => `<th style="background:none;width:auto"><a href="${root}/imovel/${esc(p.public_code)}">${p.cover_id ? `<img src="${photo(p.cover_id, 480)}" alt="">` : ''}<br>${esc(p.title)}</a></th>`).join('')}</tr></thead><tbody>${rowsDef.map(([k, fn]) => `<tr><th scope="row">${k}</th>${list.map((p) => `<td>${fn(p)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  return shellPage(c, 'Comparar imóveis', root, `<div class="crumb"><a href="${root}#imoveis">← Todos os imóveis</a></div><h1>Comparar imóveis</h1>${body}`);
}

export function renderHome(c: SiteCtx, rows: any[], f: Filters, appraisalToken: string, consent: string, opts: { hood?: { name: string; slug: string }; allRows?: any[]; market?: Market } = {}) {
  const name = orgName(c), root = `/v/${encodeURIComponent(c.org.slug)}`, hood = opts.hood;
  const url = `${c.base}${root}${hood ? `/bairro/${hood.slug}` : ''}`;
  const s = c.site, list = filterProps(rows, f), active = hasFilters(f) && !(hood && Object.entries(f).every(([k, v]) => k === 'bairro' || v === undefined || (k === 'ordem' && v === 'recentes')));
  const covers = s.hero.images.length ? s.hero.images.map((id) => siteImg(c.org.slug, id, 1600)) : rows.filter((r) => r.cover_id).slice(0, 1).map((r) => photo(r.cover_id, 1600));
  const hoodCities = hood ? [...new Set(list.map((r) => r.city).filter(Boolean))] : [];
  const title = hood ? `Imóveis em ${hood.name}` : s.hero.title || c.brand.title || name;
  const sub = hood ? `${list.length} imóve${list.length === 1 ? 'l' : 'is'} no bairro ${hood.name}${hoodCities.length === 1 ? `, ${hoodCities[0]}` : ''} — ${name}.` : s.hero.subtitle || c.brand.tagline || 'Encontre o imóvel certo para comprar, alugar ou arrendar.';
  const types = [...new Set(rows.map((r) => r.subtype))];
  const cities = [...new Set(rows.map((r) => r.city).filter(Boolean))].sort();
  const search = `<form class="sch" method="get" action="${root}#imoveis"><label>Quero<select name="fin"><option value="">Comprar ou alugar</option>${Object.entries(FIN).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
<label>Tipo<select name="tipo"><option value="">Todos</option>${types.map((t) => `<option value="${esc(t)}">${esc(subLabel(t))}</option>`).join('')}</select></label><label>Cidade<select name="cidade"><option value="">Todas</option>${cities.map((t) => `<option>${esc(t)}</option>`).join('')}</select></label><button class="btn s" type="submit">Buscar imóveis</button></form>`;
  const heroCls = s.theme.hero === 'imagem' && covers.length ? '' : s.theme.hero === 'dividido' ? 'div' : 'cor';
  const flux = s.theme.style === 'fluxo';
  const prem = s.theme.style === 'premium';
  const featRow = rows.find((r) => r.featured) ?? rows[0];
  const featPrice = featRow ? priceFor(featRow, f.fin) : null;
  const fxHero = flux ? `<section class="hero fxh"><div class="w"><div class="fxm">${c.hasLogo ? `<img class="fxl" src="/api/public/brand/${esc(c.org.slug)}/logo" alt="${esc(name)}">` : `${emblemSvg(150)}${hood ? `<h1>${esc(title)}</h1>` : `<p class="wmh">${wordmarkHtml(logoNameOf(c.brand, title))}</p><h1 class="fxn">${esc(brokerLine(c.site.identity) || title)}</h1>${hood ? '' : `${c.site.identity.contact ? `<p class="bkc">${esc(c.site.identity.contact)}</p>` : ''}`}`}`}${c.hasLogo ? (!hood && brokerLine(c.site.identity) ? `<h1 class="fxn">${esc(brokerLine(c.site.identity))}</h1>${c.site.identity.contact ? `<p class="bkc">${esc(c.site.identity.contact)}</p>` : ''}` : `<h1 class="${hood ? '' : 'sr'}">${esc(title)}</h1>`) : ''}
${(hood ? sub : s.hero.subtitle || c.brand.tagline) ? `<p class="tg">${esc(hood ? sub : s.hero.subtitle || c.brand.tagline)}</p>` : ''}</div>${search}</div></section>` : '';
  const hero = prem ? premHero({
    covers, kicker: hood ? 'Bairro' : brokerLine(c.site.identity) || name, title: hood ? `Imóveis em *${hood.name}*` : s.hero.title || 'Seu próximo lar, *escolhido a dedo.*', sub: hood ? sub : s.hero.subtitle || c.brand.tagline || '',
    ctaHref: `${root}#imoveis`, waHref: waLink(whats(c), `Olá! Vim pelo site da ${name}.`) ?? '', contact: hood ? '' : c.site.identity.contact,
    chip: featRow ? { href: `${root}/imovel/${featRow.public_code}`, label: [featRow.title, featRow.neighborhood].filter(Boolean).join(' · '), price: featPrice != null ? brl(featPrice) : 'Sob consulta' } : null, search,
  }) : flux ? fxHero : `<section class="hero ${heroCls}" style="--dur:${Math.max(1, covers.length) * 6}s">${covers.length > 1 ? `<style>@keyframes fade{0%{opacity:0}${(Math.min(8, 25 / covers.length)).toFixed(2)}%{opacity:1}${(100 / covers.length).toFixed(2)}%{opacity:1}${(100 / covers.length + Math.min(8, 25 / covers.length)).toFixed(2)}%{opacity:0}100%{opacity:0}}</style>` : ''}${heroCls === '' ? `<div class="sl">${covers.map((src, i) => `<img src="${esc(src)}" alt="" style="animation-delay:${i * 6}s"${i ? ' loading="lazy"' : ' fetchpriority="high"'}>`).join('')}</div>` : ''}
<div class="w"><div><h1>${esc(!hood && brokerLine(c.site.identity) || title)}</h1>${hood ? '' : `${c.site.identity.contact ? `<p class="bkc">${esc(c.site.identity.contact)}</p>` : ''}`}${sub ? `<p>${esc(sub)}</p>` : ''}${search}</div>${heroCls === 'div' && covers[0] ? `<div class="pic"><img src="${esc(covers[0])}" alt=""></div>` : ''}</div></section>`;
  const count = (fn: (r: any) => boolean) => rows.filter(fn).length;
  const cats = ([['fin=venda', 'Comprar', count((r) => r.purposes.includes('venda'))], ['fin=aluguel', 'Alugar', count((r) => r.purposes.includes('aluguel'))], ['zona=litoral', 'Litoral e temporada', count((r) => (r.location_tags ?? []).includes('litoral') || r.purposes.includes('temporada'))], ['zona=rural', 'Rural e arrendamento', count((r) => r.kind === 'rural')]] as const)
    .filter(([, , n]) => n > 0).map(([qs, l, n]) => `<a href="${root}?${qs}#imoveis" class="${(f.fin && qs === `fin=${f.fin}`) || (f.zona && qs === `zona=${f.zona}`) ? 'on' : ''}">${l}<small>${n} imóve${n === 1 ? 'l' : 'is'}</small></a>`).join('');
  const featured = rows.filter((r) => r.featured).slice(0, 6);
  // Explorar por bairro e atalhos por característica (Zap/Redfin): só sem filtros, com pelo menos 2 opções.
  const tally = (keys: string[]) => { const m = new Map<string, number>(); keys.forEach((k) => m.set(k, (m.get(k) ?? 0) + 1)); return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])); };
  const hoods = tally((opts.allRows ?? rows).filter((r) => r.neighborhood).map((r) => `${r.neighborhood}\u0000${r.city ?? ''}`)).slice(0, 12);
  const feats = tally(rows.flatMap((r) => [...new Set((r.features ?? []).map((x: string) => String(x).trim()).filter((x: string) => x && x.length <= 30))] as string[])).filter(([, n]) => n >= 2).slice(0, 8);
  const hoodsShown = hoods.filter(([k]) => !hood || hoodSlug(k.split('\u0000')[0]) !== hood.slug);
  const explore = active ? '' : `${hoodsShown.length >= (hood ? 1 : 2) ? `<div class="xp"><h3>${hood ? 'Outros bairros' : 'Explore por bairro'}</h3><div class="chips">${hoodsShown.map(([k, n]) => { const [b, cty] = k.split('\u0000'); return `<a href="${root}/bairro/${hoodSlug(b)}">${esc(b)}${cty ? `<small>${esc(cty)}</small>` : ''}<b>${n}</b></a>`; }).join('')}</div></div>` : ''}${!hood && feats.length >= 2 ? `<div class="xp"><h3>Busque por característica</h3><div class="chips">${feats.map(([k, n]) => `<a href="${root}?q=${encodeURIComponent(k)}#imoveis">${esc(k)}<b>${n}</b></a>`).join('')}</div></div>` : ''}`;
  const svcs = c.brand.services;
  const sec: Record<string, () => string> = {
    destaques: () => !active && featured.length ? `<section class="sc ${s.theme.cards === 'lista' ? 'lista' : ''}" id="destaques"><div class="w"><div class="st"><div><h2>Destaques</h2><p>Selecionados pela nossa equipe</p></div></div><div class="grid">${featured.map((p) => propCard(c, p)).join('')}</div></div></section>` : '',
    imoveis: () => `<section class="sc ${s.theme.cards === 'lista' ? 'lista' : ''}" id="imoveis"><div class="w"><div class="st"><div><h2>${active ? 'Resultado da busca' : 'Todos os imóveis'}</h2><p>${list.length} de ${rows.length} imóve${rows.length === 1 ? 'l' : 'is'} disponíve${rows.length === 1 ? 'l' : 'is'}</p></div></div>
${rows.length ? filterForm(c, rows, f, list.length) : ''}${explore}${list.length ? `<div class="grid">${list.map((p) => propCard(c, p, f.fin)).join('')}</div>` : `<div class="emp">${rows.length ? `Nenhum imóvel com esses filtros. <a class="lnk" href="${root}#imoveis">Limpar filtros</a>` : 'Nenhum imóvel disponível no momento. Volte em breve!'}</div>`}</div></section>`,
    servicos: () => svcs.length ? `<section class="sc" id="servicos"><div class="w"><div class="st"><h2>Nossos serviços</h2></div><div class="svc">${svcs.map((t, i) => `<div><i>${i + 1}</i>${esc(t)}</div>`).join('')}</div></div></section>` : '',
    sobre: () => s.about.text ? `<section class="sc" id="sobre"><div class="w ab"><div><h2>${esc(s.about.title || 'Sobre nós')}</h2><p>${esc(s.about.text)}</p></div>${s.about.image ? `<div class="pic"><img src="${esc(siteImg(c.org.slug, s.about.image, 1000))}" alt="" loading="lazy"></div>` : ''}</div></section>` : '',
    videos: () => s.videos.length ? `<section class="sc" id="videos"><div class="w"><div class="st"><h2>Vídeos</h2></div><div class="vds">${s.videos.map((v) => `<div class="vd"><div class="fr"><iframe src="${esc(embedUrl(v))}" title="${esc(v.title || 'Vídeo')}" loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>${v.title ? `<b>${esc(v.title)}</b>` : ''}</div>`).join('')}</div></div></section>` : '',
    galeria: () => s.gallery.length ? `<section class="sc" id="galeria"><div class="w"><div class="st"><h2>Galeria</h2></div><div class="gal">${s.gallery.map((g) => `<figure><img src="${esc(siteImg(c.org.slug, g.id, 600))}" alt="${esc(g.caption)}" loading="lazy">${g.caption ? `<figcaption>${esc(g.caption)}</figcaption>` : ''}</figure>`).join('')}</div></div></section>` : '',
    avaliacao: () => `<section class="sc" id="avaliacao"><div class="w">${appraisal(c, appraisalToken, consent, opts.market)}</div></section>`,
    mapa: () => {
      const pts: MapPt[] = list.slice(0, 200).flatMap((r) => { const m = mapPoint(r); return m ? [{ ...m, t: r.title, c: [r.neighborhood, r.city].filter(Boolean).join(', '), u: `${root}/imovel/${r.public_code}` }] : []; });
      return pts.length || f.poly ? `<section class="sc" id="mapa"><div class="w"><div class="st"><div><h2>Mapa dos imóveis</h2><p>${f.poly ? `${list.length} imóve${list.length === 1 ? 'l' : 'is'} dentro da área desenhada.` : 'Clique no ponto para ver o imóvel, ou desenhe a área onde quer morar.'}</p></div></div>${mapEmbed(pts, { root, qs: filterQS(f, ['poly']), poly: f.poly })}${pts.some((x) => !x.exact) ? '<p class="mapn">Os círculos indicam a região aproximada; o endereço exato não é divulgado.</p>' : ''}</div></section>` : '';
    },
    contato: () => contactBlock(c),
  };
  const body = s.sections.filter((x) => x.on).map((x) => sec[x.id]?.() ?? '').join('');
  const ld = { '@context': 'https://schema.org', '@type': 'RealEstateAgent', name, url, ...(c.hasLogo ? { logo: `${c.base}/api/public/brand/${c.org.slug}/logo` } : {}), ...(s.contact.address ? { address: s.contact.address } : {}), ...(s.contact.phone ? { telephone: s.contact.phone } : {}) };
  const desc = (hood ? sub : s.hero.subtitle || c.brand.intro || c.brand.tagline || `Imóveis disponíveis — ${name}`).slice(0, 160);
  const og = covers[0] ? `${c.base}${covers[0]}` : c.hasLogo ? `${c.base}/api/public/brand/${c.org.slug}/logo` : undefined;
  return `${head(c, { title: hood ? `${title} — ${name}` : `${title} — Imóveis`, desc, url, img: og, ld: hood ? [ld, { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Imóveis', item: `${c.base}${root}` }, { '@type': 'ListItem', position: 2, name: hood.name, item: url }] }] : ld })}${header(c, true)}<main>${hero}${cats ? `<div class="w"><nav class="cats" aria-label="Categorias">${cats}</nav></div>` : ''}<section class="sc rv" id="vistos" hidden><div class="w"><div class="st"><div><h2>Vistos recentemente</h2><p>Continue de onde parou</p></div></div><div class="rvl"></div></div></section>${body}${rows.length ? alertBox(c, appraisalToken) : ''}</main>${footer(c)}${SCRIPT(c.org.slug)}</body></html>`;
}

/** Cartão de contato (vCard 3.0) para salvar no celular; null se não houver telefone, WhatsApp nem e-mail. */
export function vcard(c: SiteCtx): string | null {
  const k = c.site.contact, esc1 = (t: string) => t.replace(/[\r\n]+/g, ' ').replace(/([\\;,])/g, '\\$1');
  const tel = (t: string) => { const d = t.replace(/[^\d+]/g, ''); return d.length >= 8 ? d : ''; };
  const phone = tel(k.phone), wa = tel(whats(c)), mail = k.email.trim();
  if (!phone && !wa && !mail) return null;
  const name = orgName(c);
  const L = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${esc1(name)}`, `ORG:${esc1(name)}`];
  if (phone) L.push(`TEL;TYPE=WORK,VOICE:${phone}`);
  if (wa && wa !== phone) L.push(`TEL;TYPE=CELL:${wa}`);
  if (mail) L.push(`EMAIL;TYPE=INTERNET:${esc1(mail)}`);
  L.push(`URL:${c.base}/v/${c.org.slug}`);
  if (k.address) L.push(`ADR;TYPE=WORK:;;${esc1(k.address)};;;;`);
  L.push('END:VCARD');
  return L.join('\r\n') + '\r\n';
}


// ---- Mapa (Leaflet servido em /vendor, tiles do OpenStreetMap) ----
/** Nome em duas cores (modelo Fluxo): primeira parte na cor principal, o resto na de destaque. */
export function wordmarkHtml(name: string) { const [a, b] = splitWordmark(name); return `<span class="wm"><b>${esc(a)}</b><i>${esc(b)}</i></span>`; }
const emblemSvg = (w: number, id = 'hfx') => `<svg class="emb" viewBox="0 0 ${w * 1.1} ${w * 0.9}" width="${w}" aria-hidden="true">${emblemPaths(w * 0.55, w * 0.45, w * 0.95, id, ['var(--p)', 'var(--s)'], true).replace(/(\d+\.\d{2})\d+/g, '$1')}</svg>`;
// Modelo "Fluxo": fundo claro tipo parede, emblema e nome em duas cores, slogan em maiúsculas, botões e detalhes em degradê.
const FLUX_CSS = `body.st-fluxo{background:#f6f6f3}.st-fluxo .hd{background:rgb(255 255 255/.86)}.st-fluxo .wm{font-weight:800;letter-spacing:.04em;text-transform:uppercase}.st-fluxo .wm b{color:var(--p);font-weight:800}.st-fluxo .wm i{color:var(--s);font-style:normal}
.st-fluxo .fxh{background:radial-gradient(ellipse at 50% 30%,#fff,#f6f6f3 70%);color:var(--tx);text-align:center;padding:40px 0 48px;min-height:0!important}.st-fluxo .fxh .w{padding-top:0!important;padding-bottom:0!important;min-height:0!important}.st-fluxo .fxh:after{display:none}.st-fluxo .fxh .w{display:flex;flex-direction:column;align-items:center;gap:26px}.st-fluxo .fxm{display:flex;flex-direction:column;align-items:center}
.st-fluxo .fxm .emb{width:clamp(130px,22vw,200px);height:auto}.st-fluxo .fxl{max-height:200px;max-width:min(560px,86vw);object-fit:contain}.st-fluxo .fxh h1{margin:6px 0 0;font-size:clamp(2.4rem,8vw,4.6rem);line-height:1}.st-fluxo .fxh h1.wmh{letter-spacing:.03em}.st-fluxo .fxh .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.st-fluxo .fxh .tg{margin:14px 0 0;text-transform:uppercase;letter-spacing:.14em;font-weight:700;font-size:clamp(.85rem,2.4vw,1.15rem);color:color-mix(in srgb,var(--tx) 88%,transparent)}.st-fluxo .fxh .sch{margin:0 auto;width:100%;background:#fff;border:1px solid color-mix(in srgb,var(--tx) 10%,transparent);box-shadow:0 18px 40px rgb(0 0 0/.08);text-align:left}
.st-fluxo .btn:not(.o):not(.wa){background:linear-gradient(90deg,var(--p),var(--s));color:#fff;border:0}.st-fluxo .st h2{text-transform:uppercase;letter-spacing:.06em;font-size:clamp(1.15rem,2.6vw,1.5rem)}.st-fluxo .st h2:after{content:"";display:block;width:56px;height:4px;border-radius:4px;margin-top:8px;background:linear-gradient(90deg,var(--p),var(--s))}
.bkc{display:block;text-align:center;font-size:.85em;font-weight:600;margin:6px 0 0}
.st-fluxo .pc .pr,.st-fluxo aside .pr{color:var(--p)}.st-fluxo .cats a.on{background:linear-gradient(90deg,var(--p),var(--s))}.st-fluxo footer{background:#1f2a33;color:#e5e7eb;border-top:6px solid transparent;border-image:linear-gradient(90deg,var(--p),var(--s)) 1}.st-fluxo .bdg .f{background:linear-gradient(90deg,var(--p),var(--s))!important;color:#fff!important}
@media print{.st-fluxo .fxh{padding:12px 0}}`;
const MAP_CSS = `.map{height:380px;border-radius:var(--r);overflow:hidden;border:1px solid var(--line);position:relative;z-index:0;background:color-mix(in srgb,var(--tx) 6%,var(--bg))}.map .leaflet-popup-content{font:14px/1.4 var(--fb);margin:10px 12px}.map .leaflet-popup-content a{font-weight:700;color:var(--p)}.pin{background:none;border:0}.pin span{display:block;width:26px;height:26px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:var(--p);border:3px solid #fff;box-shadow:0 2px 6px #0006}.mapn{margin:8px 0 0;font-size:.85rem;color:var(--mut)}`;
type MapPt = { lat: number; lng: number; exact: boolean; t?: string; c?: string; u?: string };
const MAP_JS = `(function(){var el=document.getElementById('mp');if(!el||!window.L)return;var pts=[],poly=[];try{pts=JSON.parse(el.getAttribute('data-pts')||'[]');poly=JSON.parse(el.getAttribute('data-poly')||'[]')}catch(e){}if(!pts.length&&poly.length<3)return;
var col=(getComputedStyle(document.documentElement).getPropertyValue('--p')||'#0f766e').trim();var m=L.map(el,{scrollWheelZoom:false});
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap</a>'}).addTo(m);
var b=[];pts.forEach(function(p){var ll=[p.lat,p.lng];b.push(ll);
var ly=p.exact?L.marker(ll,{icon:L.divIcon({className:'pin',html:'<span></span>',iconSize:[26,26],iconAnchor:[13,26],popupAnchor:[0,-24]})}):L.circle(ll,{radius:900,color:col,weight:2,fillColor:col,fillOpacity:.18});
ly.addTo(m);if(p.t){var d=document.createElement('div');var s=document.createElement('strong');s.textContent=p.t;d.appendChild(s);if(p.c){d.appendChild(document.createElement('br'));d.appendChild(document.createTextNode(p.c))}
if(p.u&&p.u.charAt(0)==='/'){d.appendChild(document.createElement('br'));var a=document.createElement('a');a.href=p.u;a.textContent='Ver imóvel →';d.appendChild(a)}ly.bindPopup(d)}});
if(poly.length>=3){L.polygon(poly,{color:col,weight:2,fillColor:col,fillOpacity:.07,dashArray:'6 6'}).addTo(m);b=b.concat(poly)}
if(b.length===1)m.setView(b[0],pts[0]&&pts[0].exact?16:14);else m.fitBounds(b,{padding:[30,30],maxZoom:15});
var root=el.getAttribute('data-root');if(!root||root.charAt(0)!=='/')return;var qs=el.getAttribute('data-qs')||'';
var go=function(extra){location.href=root+'?'+[qs,extra].filter(Boolean).join('&')+'#imoveis'};
var bar=document.createElement('div');bar.className='mdraw';el.parentNode.insertBefore(bar,el);
var btn=function(t,cls,fn){var x=document.createElement('button');x.type='button';x.className='btn '+(cls||'');x.textContent=t;x.addEventListener('click',fn);bar.appendChild(x);return x};
var hint=document.createElement('span');hint.className='mh';
function idle(){bar.innerHTML='';btn('✏️ Desenhar área','',draw);if(poly.length>=3)btn('Remover área','o',function(){go('')})}
function draw(){var v=[],line=L.polyline([],{color:col,weight:3,dashArray:'6 6'}).addTo(m),shape=null,dots=L.layerGroup().addTo(m);bar.innerHTML='';
 hint.textContent='Toque no mapa para marcar os cantos da área (mínimo 3).';bar.appendChild(hint);
 var ok=btn('Buscar nesta área','',function(){if(v.length<3)return;go('poly='+v.map(function(p){return p.lat.toFixed(5)+','+p.lng.toFixed(5)}).join(';'))});ok.disabled=true;
 btn('Desfazer','o',function(){v.pop();upd()});btn('Cancelar','o',function(){m.off('click',add);m.removeLayer(line);m.removeLayer(dots);if(shape)m.removeLayer(shape);el.classList.remove('drawing');idle()});
 function upd(){line.setLatLngs(v);dots.clearLayers();v.forEach(function(p){L.circleMarker(p,{radius:5,color:col,fillColor:'#fff',fillOpacity:1,weight:2}).addTo(dots)});if(shape)m.removeLayer(shape);shape=v.length>=3?L.polygon(v,{color:col,weight:0,fillColor:col,fillOpacity:.12}).addTo(m):null;ok.disabled=v.length<3;hint.textContent=v.length<3?'Toque no mapa para marcar os cantos da área ('+v.length+'/3).':v.length+' pontos. Toque em "Buscar nesta área" ou continue marcando.'}
 function add(e){if(v.length>=24)return;v.push(e.latlng);upd()}
 el.classList.add('drawing');m.on('click',add)}
idle()})();`;
const mapEmbed = (pts: MapPt[], draw?: { root: string; qs: string; poly?: [number, number][] }) => `<link rel="stylesheet" href="/vendor/leaflet.css"><div id="mp" class="map" role="region" aria-label="Mapa" data-pts="${esc(JSON.stringify(pts))}"${draw ? ` data-root="${esc(draw.root)}" data-qs="${esc(draw.qs)}" data-poly="${esc(JSON.stringify(draw.poly ?? []))}"` : ''}></div><script src="/vendor/leaflet.js"></script><script>${MAP_JS}</script>`;

function contactBlock(c: SiteCtx) {
  const k = c.site.contact, wa = waLink(whats(c), `Olá! Vim pelo site da ${orgName(c)}.`);
  const items = [wa && `<a href="${esc(wa)}" rel="noopener">${ic('wa')}<span><b>WhatsApp</b><small>${esc(whats(c))}</small></span></a>`, k.phone && `<a href="tel:${esc(k.phone.replace(/[^\d+]/g, ''))}">${ic('phone')}<span><b>Telefone</b><small>${esc(k.phone)}</small></span></a>`,
    k.email && `<a href="mailto:${esc(k.email)}">${ic('mail')}<span><b>E-mail</b><small>${esc(k.email)}</small></span></a>`, k.address && `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(k.address)}" rel="noopener">${ic('pin')}<span><b>Endereço</b><small>${esc(k.address)}</small></span></a>`,
    k.hours && `<div>${ic('clock')}<span><b>Atendimento</b><small>${esc(k.hours)}</small></span></div>`,
    vcard(c) && `<a href="/v/${esc(c.org.slug)}/contato.vcf" download>${ic('phone')}<span><b>Salvar contato</b><small>Adicionar à agenda do celular</small></span></a>`].filter(Boolean);
  return items.length ? `<section class="sc" id="contato"><div class="w"><div class="st"><h2>Fale com a gente</h2></div><div class="ct">${items.join('')}</div></div></section>` : '';
}

// ---------- simulador de financiamento (só estimativa, calculada no navegador) ----------
// SAC: amortização constante (parcela cai); Price: parcela fixa. Juros anuais efetivos convertidos para mensais.
export const SIM_CALC = `function simCalc(pv,anos,taxaAno,sist){var n=Math.round(anos*12),i=Math.pow(1+taxaAno/100,1/12)-1;if(!(pv>0)||!(n>0)||!(taxaAno>=0))return null;if(sist==='price'){var p=i>0?pv*i/(1-Math.pow(1+i,-n)):pv/n;return{first:p,last:p,total:p*n}}var a=pv/n;return{first:a+pv*i,last:a+a*i,total:pv+i*pv*(n+1)/2}}`;
const SIM_JS = `<script>(function(){${SIM_CALC}
var f=document.getElementById('sim');if(!f)return;var o=f.querySelector('output');f.addEventListener('submit',function(e){e.preventDefault()});
var brl=function(v){return v.toLocaleString('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:0})};
var num=function(s){return Number(String(s||'').replace(/[^0-9,.]/g,'').replace(/\\./g,'').replace(',','.'))};
var el=function(n){return f.elements.namedItem(n)};
function run(){var price=Number(f.dataset.price),ent=num(el('ent').value),pv=price-ent,anos=Number(el('anos').value),tx=num(el('tx').value),s=el('sist').value,r=simCalc(pv,anos,tx,s);
 if(!r||ent<0||ent>=price||!(tx<=40)){o.innerHTML='<p>Confira os valores: a entrada precisa ser menor que o preço e os juros, até 40% ao ano.</p>';return null}
 var parc=s==='price'?'Parcela: <b>'+brl(r.first)+'</b> por mês (fixa)':'1ª parcela: <b>'+brl(r.first)+'</b>, caindo até <b>'+brl(r.last)+'</b> na última';
 o.innerHTML='<p>Valor financiado: <b>'+brl(pv)+'</b></p><p>'+parc+'</p><p>Total aproximado pago ao banco: '+brl(r.total)+'</p><p>Renda familiar sugerida: a partir de <b>'+brl(r.first/0.3)+'</b> por mês</p>'+(ent<price*0.2?'<p class="warn">Os bancos costumam financiar até 80% do valor: a entrada costuma ser de pelo menos '+brl(price*0.2)+'.</p>':'');
 return{pv:pv,r:r,s:s,anos:anos,tx:tx,ent:ent}}
f.addEventListener('input',run);f.addEventListener('change',run);run();
var b=document.getElementById('simq');if(b)b.addEventListener('click',function(){var x=run(),lf=document.getElementById('lf');if(!x||!lf)return;
 lf.elements.namedItem('message').value='Olá! Simulei um financiamento para este imóvel: entrada de '+brl(x.ent)+', '+x.anos+' anos, '+(x.s==='price'?'tabela Price':'SAC')+', juros de '+String(x.tx).replace('.',',')+'% ao ano (1ª parcela de '+brl(x.r.first)+'). Gostaria de ajuda com o financiamento.';
 lf.scrollIntoView({behavior:'smooth',block:'start'});lf.elements.namedItem('name').focus()})})();</script>`;
const SIM_CSS = `.sim .fm{background:none;border:0;padding:0}.sim output{display:grid;gap:6px;margin:4px 0}.sim output p{margin:0;color:var(--tx);white-space:normal}.sim output .warn{margin-top:4px}.sim .nt{font-size:.85rem;margin:0;color:var(--mut);white-space:normal}`;

/** Bloco do simulador; só para imóvel à venda com preço visível. */
export function financeBox(price: number) {
  const ent = Math.round(price * 0.2);
  return `<div class="box sim"><h2>Simule o financiamento</h2><form class="fm" id="sim" data-price="${Math.round(price)}" novalidate>
<div class="two"><label>Entrada (R$)<input name="ent" inputmode="numeric" value="${ent.toLocaleString('pt-BR')}"></label><label>Prazo<select name="anos">${[10, 15, 20, 25, 30, 35].map((y) => `<option value="${y}"${y === 30 ? ' selected' : ''}>${y} anos</option>`).join('')}</select></label></div>
<div class="two"><label>Juros ao ano (%)<input name="tx" inputmode="decimal" value="12"></label><label>Sistema<select name="sist"><option value="sac">SAC (parcela cai)</option><option value="price">Price (parcela fixa)</option></select></label></div>
<output aria-live="polite"></output>
<p class="nt">Estimativa sem seguros obrigatórios, tarifas e correção (TR). Juros de exemplo: confira a taxa do seu banco. A aprovação e as condições dependem da análise de crédito.</p>
<button class="btn" type="button" id="simq">Quero ajuda com o financiamento</button></form></div>`;
}

/** Localização com Google Maps incorporado (sem chave) e atalhos para Google Maps, Apple Maps e Waze.
 *  Sem "localização exata", o mapa mostra só o bairro/cidade — as coordenadas nunca vão para a página. */
export function locationBox(d: any, pl: string) {
  if (!pl && !d.map) return '';
  const exact = !!d.map?.exact;
  const region = [d.neighborhood, d.city && `${d.city}${d.state ? ` - ${d.state}` : ''}`].filter(Boolean).join(', ');
  const qExact = exact ? `${d.map.lat},${d.map.lng}` : '';
  const q = qExact || region;
  if (!q) return '';
  const embed = `https://www.google.com/maps?q=${encodeURIComponent(q)}&z=${exact ? 16 : 14}&hl=pt-BR&output=embed`;
  const gm = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
  const am = `https://maps.apple.com/?${exact ? `ll=${encodeURIComponent(qExact)}&q=${encodeURIComponent(d.title)}` : `q=${encodeURIComponent(region)}`}`;
  const wz = exact ? `https://waze.com/ul?ll=${encodeURIComponent(qExact)}&navigate=yes` : `https://waze.com/ul?q=${encodeURIComponent(region)}`;
  return `<div class="box"><h2>Localização</h2>${pl ? `<p>${esc(pl)}${d.street ? ` — ${esc(d.street)}` : ''}</p>` : ''}
<div class="gmap"><iframe src="${esc(embed)}" title="Mapa: ${esc(pl || d.title)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe></div>
<div class="go"><a href="${esc(gm)}" rel="noopener" target="_blank">Google Maps</a><a href="${esc(am)}" rel="noopener" target="_blank">Apple Maps</a><a href="${esc(wz)}" rel="noopener" target="_blank">Waze</a></div>
${exact ? '' : '<p class="mapn">O mapa mostra o bairro; o endereço exato é informado pelo corretor.</p>'}</div>`;
}

export function renderProperty(c: SiteCtx, d: any, similar: any[], leadToken: string, consent: string, ext: { market?: Market } = {}) {
  const root = `/v/${encodeURIComponent(c.org.slug)}`, url = `${c.base}${root}/imovel/${d.code}`;
  const pl = [d.neighborhood, d.city && `${d.city}${d.state ? '/' + d.state : ''}`].filter(Boolean).join(', ');
  const ph = d.photos as { id: string; caption?: string }[];
  const n = Math.min(ph.length, 5);
  const gal = ph.length ? `<div class="pg n${n}">${ph.slice(0, 5).map((f, i) => `<a href="#f${i}" data-lb="f${i}"><img src="${photo(f.id, i ? 800 : 1400)}" alt="${esc(f.caption || d.title)}"${i ? ' loading="lazy"' : ''}>${i === 4 && ph.length > 5 ? `<span class="more">+${ph.length - 5} fotos</span>` : ''}</a>`).join('')}</div>
<dialog class="lb" id="lb"><button type="button">Fechar ✕</button><div class="ls">${ph.map((f, i) => `<img id="f${i}" src="${photo(f.id, 1600)}" alt="${esc(f.caption || d.title)}" loading="lazy">`).join('')}</div></dialog>` : '';
  const m2 = d.prices ? perM2(d.prices.venda, d.area_total, d.area_unit) : null;
  const rentCost = d.prices?.aluguel ? monthlyCost(d.prices.aluguel, d.fees) : null;
  const saleFees = d.prices && d.fees ? monthlyCost(0, d.fees) : null;
  const costs = rentCost && rentCost.items.length > 1 ? `<div class="cst"><h3>Custo mensal</h3>${rentCost.items.map(([k, v]) => `<div><span>${k}</span><span>${brl(v)}</span></div>`).join('')}<div class="tt"><span>Total</span><b>${brl(rentCost.total)}</b></div></div>`
    : saleFees && saleFees.items.length ? `<div class="cst"><h3>Despesas mensais</h3>${saleFees.items.map(([k, v]) => `<div><span>${k}</span><span>${brl(v)}</span></div>`).join('')}</div>` : '';
  const dp = d.prices ? dropOf(d.price_drop, { price_sale: d.prices.venda, price_rent: d.prices.aluguel }) : null;
  const dropBox = dp ? `<div class="drp">↓ Preço reduzido em ${brl(dp.off)}<small>de <s>${brl(dp.from)}</s> por ${brl(dp.to)}${dp.purpose === 'aluguel' ? '/mês' : ''}</small></div>` : '';
  const hm = ext.market && d.kind !== 'rural' ? hoodMarket(ext.market, d.neighborhood, d.city) : null;
  const diff = hm && m2 ? Math.round(((m2 - hm.m2) / hm.m2) * 100) : null;
  const marketBox = hm && m2 && diff !== null ? `<div class="box mkt"><h2>Preço comparado ao bairro</h2><div class="mrow"><div><small>Este imóvel</small><b>${brl(m2)}/m²</b></div><div><small>Média em ${esc(hm.name)}</small><b>${brl(hm.m2)}/m²</b></div></div>
<div class="mbarx" role="img" aria-label="${Math.abs(diff)}% ${diff < 0 ? 'abaixo' : 'acima'} da média"><span style="left:${Math.max(2, Math.min(98, 50 + diff))}%"></span></div><p class="${diff <= -5 ? 'good' : diff >= 5 ? 'hi' : ''}">${Math.abs(diff) < 5 ? 'Na média do bairro' : `${Math.abs(diff)}% ${diff < 0 ? 'abaixo' : 'acima'} da média do bairro`}</p><p class="mapn">Mediana de ${hm.n} imóveis à venda anunciados por esta imobiliária em ${esc(hm.name)}. Referência, não avaliação.</p></div>` : '';
  const tourBox = d.tour ? `<div class="box"><h2>Tour virtual 360°</h2><div class="tour"><iframe src="${esc(d.tour)}" title="Tour virtual 360° — ${esc(d.title)}" loading="lazy" allow="fullscreen; xr-spatial-tracking; gyroscope; accelerometer" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div></div>` : '';
  const nearBox = d.map ? `<div class="box" id="nb" data-code="${esc(d.code)}" hidden><h2>O que tem perto</h2><div class="nbl"></div><p class="mapn"></p></div>` : '';
  const canSale = d.purposes.includes('venda'), canRent = d.purposes.includes('aluguel');
  const propForm = canSale || canRent ? `<details class="prop"><summary class="btn o">Fazer proposta</summary><form class="fm" id="pf" novalidate data-code="${esc(d.code)}" data-token="${esc(leadToken)}">
${canSale && canRent ? `<label>Proposta de<select name="purpose"><option value="venda">Compra</option><option value="aluguel">Aluguel</option></select></label>` : `<input type="hidden" name="purpose" value="${canSale ? 'venda' : 'aluguel'}">`}
<div class="two"><label>Valor oferecido (R$)<input name="amount" inputmode="numeric" required placeholder="${d.prices?.venda && canSale ? esc(Math.round(d.prices.venda * 0.95).toLocaleString('pt-BR')) : d.prices?.aluguel ? esc(Math.round(d.prices.aluguel).toLocaleString('pt-BR')) : ''}"></label><label>Pagamento<select name="payment">${[['a_vista', 'À vista'], ['financiamento', 'Financiamento'], ['fgts', 'Financiamento + FGTS'], ['consorcio', 'Consórcio'], ['permuta', 'Permuta'], ['parcelado', 'Parcelado c/ proprietário'], ['outro', 'Outro']].map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label></div>
<div class="two"><label>Entrada (R$, opcional)<input name="down_payment" inputmode="numeric"></label><label>Validade<select name="valid_days"><option value="3">3 dias</option><option value="7" selected>7 dias</option><option value="15">15 dias</option><option value="30">30 dias</option></select></label></div>
<div class="two"><label>Seu nome<input name="name" required maxlength="120" autocomplete="name"></label><label>Telefone com DDD<input name="phone" inputmode="tel" autocomplete="tel"></label></div><label>E-mail<input name="email" type="email" autocomplete="email"></label>
<label>Condições (opcional)<textarea name="message" rows="2" maxlength="1000" placeholder="Ex.: preciso vender meu apartamento atual; posso assinar em 30 dias"></textarea></label><div class="hp" aria-hidden="true"><label>Site<input name="website" tabindex="-1" autocomplete="off"></label></div>
<label class="ck"><input type="checkbox" name="consent"> <span>${esc(consent)}</span></label><button class="btn" type="submit">Enviar proposta</button><p class="nt">A proposta não obriga nenhuma das partes: o corretor leva ao proprietário e retorna para você.</p><p role="status"></p></form></details>` : '';
  const plans = (d.plans ?? []) as { id: string; caption?: string }[];
  const plansBox = plans.length ? `<div class="box"><h2>Planta baixa</h2><div class="pls">${plans.map((f) => `<button type="button" data-pz="${photo(f.id, 1600)}" aria-label="Ampliar planta${f.caption ? `: ${esc(f.caption)}` : ''}"><img src="${photo(f.id, 800)}" alt="${esc(f.caption || 'Planta baixa')}" loading="lazy">${f.caption ? `<span>${esc(f.caption)}</span>` : ''}</button>`).join('')}</div><p class="mapn">Toque para ampliar. Medidas aproximadas.</p></div>
<dialog class="pz" id="pz"><div class="pzt"><button type="button" data-z="-">−</button><button type="button" data-z="+">+</button><button type="button" data-z="x">Fechar ✕</button></div><div class="pzs"><img alt="Planta baixa ampliada"></div></dialog>` : '';
  const bk = d.broker;
  const broker = bk ? `<a class="bkr" href="/c/${esc(c.org.slug)}/${esc(bk.id)}" rel="noopener">${bk.photo ? `<img src="/api/public/card/${esc(c.org.slug)}/${esc(bk.id)}/photo" alt="" loading="lazy">` : `<span class="bi">${esc(String(bk.name).trim().split(/\s+/).slice(0, 2).map((w: string) => w[0]).join('').toUpperCase())}</span>`}<span><small>Corretor responsável</small><b>${esc(bk.name)}</b>${bk.title || bk.creci ? `<small>${esc([bk.title, bk.creci && `CRECI ${bk.creci}`].filter(Boolean).join(' · '))}</small>` : ''}</span></a>` : '';
  const mainPrice = d.prices ? (d.prices.venda ? [brl(d.prices.venda), ''] : d.prices.aluguel ? [brl(rentCost && rentCost.items.length > 1 ? rentCost.total : d.prices.aluguel), rentCost && rentCost.items.length > 1 ? '/mês total' : '/mês'] : d.prices.arrendamento ? [brl(d.prices.arrendamento), '/ano'] : null) : null;
  const pr = d.prices ? (([['venda', 'Venda', ''], ['aluguel', 'Aluguel', '/mês'], ['arrendamento', 'Arrendamento', '/ano']] as const).filter(([k]) => d.prices[k] != null).map(([k, l, suf]) => `<div><span>${l}</span><b class="pr">${brl(d.prices[k])}<small>${suf}</small></b></div>`).join('')) : '';
  const kv = [d.area_total && [ic('area') + 'Área', `${Number(d.area_total).toLocaleString('pt-BR')} ${AREA[d.area_unit] ?? ''}`], d.area_built && d.area_unit === 'm2' && Number(d.area_built) !== Number(d.area_total) && [ic('area') + 'Construída', `${Number(d.area_built).toLocaleString('pt-BR')} m²`], d.bedrooms != null && [ic('bed') + 'Quartos', d.bedrooms], d.suites && [ic('bed') + 'Suítes', d.suites], d.bathrooms != null && [ic('bath') + 'Banheiros', d.bathrooms], d.parking != null && [ic('car') + 'Vagas', d.parking], [ic('pin') + 'Tipo', subLabel(d.subtype)], m2 && [ic('area') + 'Preço/m²', brl(m2)]].filter(Boolean) as [string, string][];
  const wa = waLink(whats(c), `Olá! Tenho interesse no imóvel "${d.title}" (${url})`);
  const videos = (d.videos ?? []) as any[];
  const vfiles = (d.video_files ?? []) as { id: string; url: string; mime: string; caption: string | null }[];
  const extra = [d.rural && d.rural.water_sources.length && `Água: ${d.rural.water_sources.join(', ')}`, d.rural && d.rural.activities.length && `Atividades: ${d.rural.activities.join(', ')}`, d.coastal?.beach_distance_m != null && `A ${d.coastal.beach_distance_m} m da praia${d.coastal.sea_view ? ' · vista para o mar' : ''}`].filter(Boolean) as string[];
  const desc = (d.description || `${d.title} — ${pl}`).replace(/\s+/g, ' ').slice(0, 160);
  const offer = d.prices && (d.prices.venda || d.prices.aluguel || d.prices.arrendamento);
  const ld = [{
    '@context': 'https://schema.org', '@type': 'RealEstateListing', name: d.title, description: desc, url, ...(ph[0] ? { image: ph.slice(0, 6).map((f) => `${c.base}${photo(f.id, 1200)}`) } : {}),
    ...(d.published_at ? { datePosted: new Date(d.published_at).toISOString().slice(0, 10) } : {}),
    ...(offer ? { offers: { '@type': 'Offer', price: Number(offer), priceCurrency: 'BRL', availability: d.status === 'disponivel' ? 'https://schema.org/InStock' : 'https://schema.org/LimitedAvailability', ...(d.prices.venda ? {} : { businessFunction: 'http://purl.org/goodrelations/v1#LeaseOut' }) } } : {}),
    about: { '@type': d.subtype === 'apartamento' || d.subtype === 'cobertura' || d.subtype === 'kitnet' ? 'Apartment' : d.kind === 'rural' || ['terreno', 'lote', 'terreno_rural'].includes(d.subtype) ? 'Place' : 'House',
      address: { '@type': 'PostalAddress', ...(d.neighborhood ? { streetAddress: d.neighborhood } : {}), ...(d.city ? { addressLocality: d.city } : {}), ...(d.state ? { addressRegion: d.state } : {}), addressCountry: 'BR' },
      ...(d.area_total && d.area_unit === 'm2' ? { floorSize: { '@type': 'QuantitativeValue', value: Number(d.area_total), unitCode: 'MTK' } } : {}), ...(d.bedrooms != null ? { numberOfRooms: d.bedrooms } : {}), ...(d.bathrooms != null ? { numberOfBathroomsTotal: d.bathrooms } : {}) },
  }, { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [[`Imóveis`, `${c.base}${root}`], d.city && [d.city, `${c.base}${root}?cidade=${encodeURIComponent(d.city)}`], [d.title, url]].filter(Boolean).map((x: any, i) => ({ '@type': 'ListItem', position: i + 1, name: x[0], item: x[1] })) }];
  return `${head(c, { title: `${d.title} — ${orgName(c)}`, desc, url, img: ph[0] ? `${c.base}${photo(ph[0].id, 1200)}` : undefined, ld })}${header(c, false)}<main class="w">
<nav class="crumb" aria-label="Você está em"><a href="${root}#imoveis">Todos os imóveis</a>${d.city ? ` › <a href="${root}?cidade=${encodeURIComponent(d.city)}#imoveis">${esc(d.city)}</a>` : ''}${d.neighborhood && hoodSlug(d.neighborhood) ? ` › <a href="${root}/bairro/${hoodSlug(d.neighborhood)}">${esc(d.neighborhood)}</a>` : ''}</nav>${gal}
<div class="dt"><div><div class="tags">${dp ? '<span class="dw">Preço reduzido</span>' : ''}${isNew(d.published_at) ? '<span class="nw">Novo</span>' : ''}${d.purposes.map((x: string) => `<span>${esc(FIN[x] ?? x)}</span>`).join('')}<span>${esc(d.kind === 'rural' ? 'Rural' : 'Urbano')}</span></div>
<h1 style="margin-top:12px">${esc(d.title)}</h1><div class="loc" style="margin-top:6px">${ic('pin')}${esc(pl)}${d.street ? ` — ${esc(d.street)}` : ''}</div>
<p class="meta">Código ${esc(String(d.code).toUpperCase())}${d.published_at ? ` · Anunciado ${ago(d.published_at)}` : ''}</p>
<div class="acts"><button type="button" data-fav="${esc(d.code)}" aria-pressed="false">♥ Favoritar</button><button type="button" data-cmp="${esc(d.code)}" aria-pressed="false">⇄ Comparar</button><a href="https://wa.me/?text=${encodeURIComponent(`${d.title} — ${url}`)}" rel="noopener">Compartilhar</a></div>
${d.status !== 'disponivel' ? '<p class="warn">Este imóvel pode não estar mais disponível. Fale com a imobiliária para confirmar.</p>' : ''}
<div class="kv">${kv.map(([k, v]) => `<div><small>${k}</small><b>${esc(v)}</b></div>`).join('')}</div>
${d.description ? `<div class="box"><h2>Descrição</h2><p>${esc(d.description)}</p></div>` : ''}
${marketBox}${tourBox}${plansBox}${d.features.length ? `<div class="box"><h2>Características</h2><div class="tags">${d.features.map((x: string) => `<span>${esc(x)}</span>`).join('')}</div></div>` : ''}
${extra.length ? `<div class="box"><h2>Detalhes</h2><p>${esc(extra.join('\n'))}</p></div>` : ''}
${videos.length || vfiles.length ? `<div class="box"><h2>Vídeo${videos.length + vfiles.length > 1 ? 's' : ''}</h2><div class="vds">${vfiles.map((v) => `<div class="vd"><video controls preload="metadata" playsinline style="width:100%;border-radius:var(--r);background:#000;max-height:70vh" aria-label="${esc(v.caption || d.title)}"><source src="${esc(v.url)}" type="${esc(v.mime)}">Seu navegador não toca este vídeo.</video>${v.caption ? `<p class="small">${esc(v.caption)}</p>` : ''}</div>`).join('')}${videos.map((v) => `<div class="vd"><div class="fr"><iframe src="${esc(embedUrl(v))}" title="${esc(v.title || d.title)}" loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>${v.title ? `<b>${esc(v.title)}</b>` : ''}</div>`).join('')}</div></div>` : ''}
${d.prices?.venda > 0 ? financeBox(Number(d.prices.venda)) : ''}
${nearBox}${locationBox(d, pl)}
</div><aside class="ask box" style="margin-top:0">${pr ? `<div class="pl">${pr}</div>` : '<div class="pr c" style="margin-bottom:12px">Valor sob consulta</div>'}${dropBox}${costs}${broker}
${wa ? `<a class="btn wa" href="${esc(wa)}" rel="noopener" style="margin-bottom:16px">${ic('wa')} Conversar no WhatsApp</a>` : ''}<h2>Tenho interesse</h2>
<form class="fm" id="lf" novalidate data-code="${esc(d.code)}" data-token="${esc(leadToken)}"><label>Seu nome<input name="name" required maxlength="120" autocomplete="name"></label><label>Telefone com DDD<input name="phone" inputmode="tel" autocomplete="tel"></label><label>E-mail<input name="email" type="email" autocomplete="email"></label>
<div class="two"><label>Quer visitar? Escolha o dia<input name="visit_date" type="date" min="${new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10)}"></label><label class="per">Período<select name="visit_period"><option value="">Qualquer</option><option value="manha">Manhã</option><option value="tarde">Tarde</option><option value="noite">Noite</option></select></label></div>
<div class="slots" data-code="${esc(d.code)}" hidden><span class="sl-t">Horários livres</span><div class="sl-b" role="group" aria-label="Horários livres"></div><input type="hidden" name="visit_time"></div>
<label>Mensagem<textarea name="message" rows="3" maxlength="1000">Olá! Gostaria de mais informações sobre este imóvel.</textarea></label><div class="hp" aria-hidden="true"><label>Site<input name="website" tabindex="-1" autocomplete="off"></label></div>
<label class="ck"><input type="checkbox" name="consent"> <span>${esc(consent)}</span></label><button class="btn" type="submit">Enviar</button><p role="status"></p></form>${propForm}</aside></div>
${c.site.theme.style === 'premium' ? premScrolly({ title: d.title, place: pl, summary: [d.bedrooms != null && `${d.bedrooms} ${d.bedrooms === 1 ? 'quarto' : 'quartos'}`, d.suites && `${d.suites} suítes`, d.area_total && `${Number(d.area_total).toLocaleString('pt-BR')} ${AREA[d.area_unit] ?? ''}`].filter(Boolean).join(' · '), photos: ph.map((f) => ({ src: photo(f.id, 1400), caption: f.caption })), plan: plans[0] ? { src: photo(plans[0].id, 1600), caption: plans[0].caption } : null, features: d.features ?? [] }) : ''}
<div class="mbar" role="region" aria-label="Contato rápido"><div>${mainPrice ? `<b>${mainPrice[0]}</b><small>${mainPrice[1]}</small>` : '<b>Sob consulta</b>'}</div><a class="btn o" href="#lf" data-visit>Agendar visita</a>${wa ? `<a class="btn wa" href="${esc(wa)}" rel="noopener" aria-label="WhatsApp">${ic('wa')}</a>` : ''}</div>
<div id="rvd" hidden data-rv="${esc(JSON.stringify({ c: d.code, t: d.title, i: ph[0]?.id ?? null, p: mainPrice ? mainPrice.join('') : 'Sob consulta', l: pl }))}"></div>
${similar.length ? `<section class="sc"><div class="st"><h2>Você também pode gostar</h2></div><div class="grid">${similar.map((p) => propCard(c, p)).join('')}</div></section>` : ''}
</main>${footer(c)}${SCRIPT(c.org.slug)}${d.prices?.venda > 0 ? SIM_JS : ''}</body></html>`;
}

export { SECTION_LABEL };
