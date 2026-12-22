// Página de leitura/impressão dos contratos, no padrão visual do aplicativo (emblema casa + infinito, cores da marca, marca d'água e rodapé).
// Tudo vem do próprio documento (campos "lay_*" em Aparência do documento) e, se vazio, da marca da imobiliária.
import { escXml as esc, HEX, brandOf, logoNameOf } from './brand.js';
import { emblemPaths, splitWordmark } from './card.js';

export interface DocOrg { name: string; public_name?: string | null; slug: string; brand?: unknown; hasLogo: boolean }
type L = Record<string, string | undefined>;

export function renderDocHtml(title: string, body: string, status: string, org: DocOrg, data: L = {}) {
  const b = brandOf(org.brand);
  const P = HEX.test(data.lay_cor1 ?? '') ? data.lay_cor1! : b.primary, S = HEX.test(data.lay_cor2 ?? '') ? data.lay_cor2! : b.secondary;
  const name = (data.lay_nome?.trim() || logoNameOf(b, org.public_name || org.name)).slice(0, 80);
  const [n1, n2] = splitWordmark(name);
  const mode = data.lay_logo ?? 'auto';
  const logoUrl = `/api/public/brand/${esc(org.slug)}/logo`;
  const useImg = mode === 'auto' && org.hasLogo;
  const mark = (w: number) => useImg ? `<img src="${logoUrl}" alt="" style="height:${w}px;max-width:${w * 4}px;object-fit:contain">`
    : `<svg viewBox="0 0 44 40" width="${w * 1.1}" height="${w}" aria-hidden="true">${emblemPaths(22, 20, 36, 'dg', [P, S])}</svg>`;
  const head = mode === 'nenhuma' ? '' : mark(44);
  const wm = data.lay_marca ?? 'logo';
  const wmHtml = wm === 'nenhuma' ? ''
    : wm === 'texto' && data.lay_marca_txt?.trim() ? `<div class="wm"><span>${esc(data.lay_marca_txt.trim().slice(0, 40))}</span></div>`
    : `<div class="wm">${useImg ? `<img src="${logoUrl}" alt="">` : `<svg viewBox="0 0 300 260" aria-hidden="true">${emblemPaths(150, 130, 240, 'dw', [P, S])}</svg>`}</div>`;

  const lines = body.split('\n');
  let out = '', first = true, inResumo = false;
  for (const raw of lines) {
    const t = raw.trimEnd(); const x = t.trim();
    if (!x) { out += '<div class="sp"></div>'; continue; }
    if (first) { out += `<h1>${esc(x)}</h1>`; first = false; continue; }
    if (/^CLÁUSULA \d+ª — /.test(x)) { inResumo = false; out += `<h2>${esc(x)}</h2>`; continue; }
    if (x === 'RESUMO DA LOCAÇÃO') { inResumo = true; out += `<h3>${esc(x)}</h3>`; continue; }
    if (/^_{8,}$/.test(x)) { out += '<div class="sg"></div>'; continue; }
    if (x.startsWith('▪')) { out += `<p class="li${inResumo ? ' rs' : ''}">${esc(x.replace(/^▪\s*/, ''))}</p>`; continue; }
    inResumo = false;
    const pm = /^(Parágrafo [^:]+:)(.*)$/.exec(x);
    out += pm ? `<p><b>${esc(pm[1])}</b>${esc(pm[2])}</p>` : /^[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9 /—:()-]{6,}$/.test(x) && x.length < 90 && !/^_/.test(x) ? `<h3>${esc(x)}</h3>` : `<p>${esc(x)}</p>`;
  }
  const rodape = (data.lay_rodape ?? '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 5);
  const foot = [data.lay_creci?.trim(), ...rodape].filter(Boolean).map((l) => esc(l!));
  const aviso = status === 'rascunho' ? '<div class="av">RASCUNHO para conferência — sem validade até ser assinado.</div>' : '';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title>
<style>:root{--p:${P};--s:${S}}*{box-sizing:border-box}body{font:15px/1.6 Georgia,'Times New Roman',serif;margin:0;background:#eef0f3;color:#1b1f24}
.bar{position:sticky;top:0;background:#fff;border-bottom:1px solid #d9dde3;padding:8px 16px;display:flex;justify-content:space-between;align-items:center;font:14px system-ui,sans-serif;z-index:5}.bar button{font:inherit;padding:8px 14px;border:0;border-radius:8px;background:var(--p);color:#fff;cursor:pointer}
.pg{position:relative;max-width:820px;margin:16px auto;background:#fff;padding:36px 44px 90px;box-shadow:0 1px 8px #0002;overflow:hidden}
.hd{display:flex;align-items:center;gap:14px;border-bottom:3px solid var(--p);padding-bottom:12px;margin-bottom:18px;position:relative}.hd:after{content:"";position:absolute;left:50%;right:0;bottom:-3px;height:3px;background:var(--s)}
.wmk{font:800 22px system-ui,sans-serif;letter-spacing:.04em}.wmk i{font-style:normal;color:var(--p)}.wmk b{color:var(--s)}.sub{font:12px system-ui,sans-serif;color:#667}
h1{font:800 17px/1.35 system-ui,sans-serif;text-align:center;color:var(--p);margin:6px 0 14px;text-transform:uppercase;letter-spacing:.02em}
h2{font:700 13.5px system-ui,sans-serif;color:#fff;background:var(--p);padding:6px 12px;border-radius:6px;margin:20px 0 8px;border-left:6px solid var(--s);break-after:avoid}
h3{font:700 12.5px system-ui,sans-serif;color:var(--p);margin:14px 0 6px;letter-spacing:.04em}
p{margin:0 0 7px;text-align:justify}.li{padding-left:16px;position:relative}.li:before{content:"▪";position:absolute;left:2px;color:var(--s)}.rs{background:#f6f7f9;border-left:3px solid var(--s);padding:3px 10px 3px 20px;margin:0 0 3px}.rs:before{left:8px}
.sp{height:6px}.sg{border-top:1px solid #333;width:62%;margin:34px auto 2px}.sg+p{text-align:center;font-weight:700;margin-bottom:0}
.av{background:#fff3cd;border:1px solid #f0d77a;border-radius:6px;padding:8px 12px;margin-bottom:14px;font:13px system-ui,sans-serif}
.wm{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:0;opacity:.07}.wm svg,.wm img{width:62%;max-height:60vh;object-fit:contain}.wm span{font:900 88px system-ui,sans-serif;color:var(--p);transform:rotate(-30deg);white-space:nowrap}
.pg>*{position:relative;z-index:1}
.ft{position:fixed;left:0;right:0;bottom:0;text-align:center;font:11px/1.45 system-ui,sans-serif;color:#556;border-top:2px solid var(--s);padding:6px 24px;background:#fff;z-index:2}
@page{size:A4;margin:14mm 12mm 24mm}
@media print{body{background:#fff}.bar{display:none}.pg{margin:0;padding:0;box-shadow:none;max-width:none}.ft{padding-bottom:0}.wm{opacity:.07}}
@media(max-width:600px){.pg{padding:20px 16px 90px}h1{font-size:15px}}</style></head>
<body><div class="bar"><span>${esc(org.public_name || org.name)}</span><button id="pr" type="button">Imprimir / salvar PDF</button></div>${wmHtml}
<div class="pg"><div class="hd">${head}<div><div class="wmk"><i>${esc(n1)}</i><b>${esc(n2)}</b></div>${data.lay_sub?.trim() ? `<div class="sub">${esc(data.lay_sub.trim())}</div>` : ''}</div></div>${aviso}${out}</div>
${foot.length ? `<div class="ft">${foot.join('<br>')}</div>` : ''}
<script>document.getElementById('pr').addEventListener('click',function(){window.print()})</script></body></html>`;
}
