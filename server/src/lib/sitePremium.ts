import { escXml as esc } from './brand.js';

/**
 * Estilo "Premium" do site: tema escuro, título serifado com destaque em itálico, foto viva no topo
 * (zoom lento + troca suave), texto revelado por máscara, rolagem com inércia, scrollytelling com pin
 * (fotos + planta ao lado do texto) e transição nativa entre a lista e o imóvel (View Transitions).
 * Tudo degrada bem: sem JavaScript o conteúdo aparece normal e, com "reduzir movimento", não há animação.
 */

/** "Casas com *luz própria.*" → trecho entre asteriscos em itálico; sem asteriscos, a última palavra. */
export function premTitle(t: string): string {
  const s = String(t ?? '').trim();
  const m = s.match(/^([\s\S]*?)\*([^*]+)\*([\s\S]*)$/);
  if (m) return `${esc(m[1])}<em>${esc(m[2])}</em>${esc(m[3])}`;
  const w = s.split(/\s+/);
  if (w.length < 2) return esc(s);
  const last = w.pop()!;
  return `${esc(w.join(' '))} <em>${esc(last)}</em>`;
}

export interface PremHeroIn {
  covers: string[]; kicker: string; title: string; sub: string; ctaHref: string; waHref: string; contact: string;
  chip?: { href: string; label: string; price: string } | null; search: string;
}
export function premHero(h: PremHeroIn): string {
  const n = Math.max(1, h.covers.length);
  const fade = h.covers.length > 1
    ? `<style>@keyframes pvfade{0%{opacity:0}${Math.min(8, 25 / n).toFixed(2)}%{opacity:1}${(100 / n).toFixed(2)}%{opacity:1}${(100 / n + Math.min(8, 25 / n)).toFixed(2)}%{opacity:0}100%{opacity:0}}</style>`
    : '';
  const imgs = h.covers.map((src, i) => `<img src="${esc(src)}" alt=""${n > 1 ? ` style="animation-delay:${i * 6}s,0s"` : ''}${i ? ' loading="lazy"' : ' fetchpriority="high"'}>`).join('');
  return `<section class="hero pv-hero${h.covers.length ? '' : ' nopic'}" style="--dur:${n * 6}s">${fade}${h.covers.length ? `<div class="sl${n > 1 ? ' multi' : ''}">${imgs}</div>` : ''}
<div class="w pvh"><p class="kick">${esc(h.kicker)}</p><h1 data-mask>${premTitle(h.title)}</h1>${h.sub ? `<p class="pvs-sub">${esc(h.sub)}</p>` : ''}
<div class="cta"><a class="btn pri" href="${esc(h.ctaHref)}">Ver imóveis</a>${h.waHref ? `<a class="btn o" href="${esc(h.waHref)}" rel="noopener">Falar com um corretor</a>` : ''}</div>${h.contact ? `<p class="pvc">${esc(h.contact)}</p>` : ''}</div>
${h.chip ? `<a class="pv-chip" href="${esc(h.chip.href)}"><small>${esc(h.chip.label)}</small><b>${esc(h.chip.price)}</b></a>` : ''}</section>
<div class="w pvsearch">${h.search}</div>`;
}

export interface ScrollyIn { title: string; place: string; summary: string; photos: { src: string; caption?: string }[]; plan?: { src: string; caption?: string } | null; features: string[] }
/** Percurso do imóvel: palco fixo (pin) com a foto/planta do passo ativo e o texto rolando ao lado. */
export function premScrolly(x: ScrollyIn): string {
  type Step = { k: string; h: string; p: string; src: string; plan?: boolean; tags?: string[] };
  const steps: Step[] = [];
  if (x.photos[0]) steps.push({ k: 'Visão geral', h: x.title, p: [x.place, x.summary].filter(Boolean).join(' · '), src: x.photos[0].src });
  x.photos.slice(1, 7).forEach((f, i) => steps.push({ k: 'Ambiente', h: f.caption || `Ambiente ${i + 1}`, p: '', src: f.src }));
  if (x.plan) steps.push({ k: 'Planta baixa', h: x.plan.caption || 'Como a casa se organiza', p: 'Distribuição dos ambientes. Medidas aproximadas.', src: x.plan.src, plan: true });
  if (x.features.length && x.photos.length) steps.push({ k: 'Diferenciais', h: 'O que faz a diferença', p: '', src: x.photos[x.photos.length - 1].src, tags: x.features.slice(0, 10) });
  if (steps.length < 3) return '';
  const no = (i: number) => String(i + 1).padStart(2, '0');
  return `<section class="sty" aria-label="Percorra o imóvel"><div class="sty-stage" aria-hidden="true">${steps.map((s, i) => `<div class="sty-i${s.plan ? ' plan' : ''}${i ? '' : ' on'}" data-i="${i}"><img src="${esc(s.src)}" alt="" loading="${i ? 'lazy' : 'eager'}" decoding="async"></div>`).join('')}<div class="sty-dots">${steps.map((_, i) => `<i data-i="${i}"${i ? '' : ' class="on"'}></i>`).join('')}</div></div>
<div class="sty-steps">${steps.map((s, i) => `<article class="sty-s${i ? '' : ' on'}" data-i="${i}"><small>${no(i)} · ${esc(s.k)}</small><h3 data-mask>${esc(s.h)}</h3>${s.p ? `<p>${esc(s.p)}</p>` : ''}${s.tags ? `<div class="tags">${s.tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}</article>`).join('')}</div></section>`;
}

export const PREM_CSS = String.raw`
@view-transition{navigation:auto}
html:has(body.st-premium){scroll-behavior:auto}
body.st-premium{--bg:#09090b;--tx:#f4efe6;--card:#141417;--line:rgb(255 255 255/.13);--mut:rgb(244 239 230/.64);--hb:rgb(9 9 11/.58);--hf:#f4efe6;--ac:color-mix(in srgb,var(--s) 82%,#fff 18%);--fh:"Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua",Georgia,serif;background:var(--bg);color:var(--tx);color-scheme:dark}
.st-premium .hd{background:var(--hb);-webkit-backdrop-filter:blur(16px) saturate(1.5);backdrop-filter:blur(16px) saturate(1.5);border-bottom:1px solid var(--line)}
.st-premium .lgm{padding:6px 14px 8px 8px}.st-premium .lg img{background:#fff;border-radius:12px;padding:4px 8px;max-height:48px}
.st-premium input,.st-premium select,.st-premium textarea{color:var(--tx)}
.st-premium em{font-style:italic;color:var(--ac);font-weight:500}
.st-premium .btn.pri{background:var(--ac);color:#15110c;border:0;border-radius:999px;font-weight:700}
.st-premium .btn.o{background:transparent;color:var(--tx);border:1px solid rgb(255 255 255/.35);border-radius:999px}
.st-premium .btn:not(.o):not(.wa):not(.pri){background:var(--ac);color:#15110c;border:0}
.st-premium .pv-hero{min-height:min(90vh,880px);display:grid;align-items:end;background:#0b0b0e}
.st-premium .pv-hero.nopic{background:radial-gradient(ellipse at 70% 20%,color-mix(in srgb,var(--p) 40%,#0b0b0e),#0b0b0e 70%)}
.st-premium .pv-hero:after{background:linear-gradient(180deg,rgb(9 9 11/.55),rgb(9 9 11/.08) 38%,rgb(9 9 11/.94))}
.st-premium .pv-hero .sl img{opacity:1;animation:pvkb 24s ease-in-out infinite alternate;will-change:transform}
.st-premium .pv-hero .sl.multi img{opacity:0;animation:pvfade var(--dur) infinite,pvkb 24s ease-in-out infinite alternate}
.st-premium .pv-hero .sl{will-change:transform}
@keyframes pvkb{from{transform:scale(1.02) translate3d(0,0,0)}to{transform:scale(1.15) translate3d(-1.6%,-1.2%,0)}}
.st-premium .pvh{position:relative;z-index:2;padding-top:130px;padding-bottom:84px}
.st-premium .kick,.st-premium .sty-s small{font:700 .72rem/1.2 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.22em;text-transform:uppercase;color:var(--ac);margin:0 0 18px}
.st-premium .pv-hero h1{font-size:clamp(2.7rem,9.5vw,6.2rem);line-height:1.02;font-weight:600;letter-spacing:-.02em;max-width:900px;text-wrap:balance}
.st-premium .pvs-sub{font-size:clamp(1rem,2vw,1.2rem);max-width:560px;margin:22px 0 0;color:rgb(244 239 230/.82)}
.st-premium .cta{display:flex;gap:12px;flex-wrap:wrap;margin-top:30px}.st-premium .cta .btn{width:auto;padding:0 26px;min-height:50px;display:inline-flex;align-items:center}
.st-premium .pvc{margin:18px 0 0;font-size:.9rem;font-weight:600;color:rgb(244 239 230/.78)}
.st-premium .pv-chip{position:absolute;right:max(16px,calc((100vw - 1200px)/2 + 16px));bottom:30px;z-index:3;display:flex;flex-direction:column;gap:2px;background:rgb(10 10 12/.58);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);border:1px solid rgb(255 255 255/.18);border-radius:14px;padding:12px 18px;transition:transform .3s}.st-premium .pv-chip:hover{transform:translateY(-3px)}.st-premium .pv-chip small{color:rgb(244 239 230/.7)}.st-premium .pv-chip b{font:600 1.15rem var(--fh)}
@media(max-width:720px){.st-premium .pv-chip{display:none}.st-premium .pvh{padding-top:104px;padding-bottom:84px}}
.st-premium .pvsearch{margin-top:-34px;position:relative;z-index:4}.st-premium .pvsearch .sch{background:rgb(20 20 23/.94);border:1px solid var(--line);box-shadow:0 24px 60px rgb(0 0 0/.5)}
.st-premium .st h2,.st-premium .box h2,.st-premium .ab h2{font-size:clamp(1.9rem,4.6vw,3.1rem);font-weight:600;letter-spacing:-.02em}
.st-premium .sc{padding-top:36px}
.st-premium .pc{background:var(--card);border:1px solid var(--line);box-shadow:none;border-radius:22px;overflow:hidden;transition:transform .6s cubic-bezier(.2,.7,.2,1),border-color .3s,opacity .8s ease}.st-premium .pc:hover{transform:translateY(-5px);border-color:rgb(255 255 255/.3)}
.st-premium .pc .ph{overflow:hidden}.st-premium .pc .ph img{transition:transform 1.1s cubic-bezier(.2,.7,.2,1)}.st-premium .pc:hover .ph>img,.st-premium .pc:hover .ph .car img{transform:scale(1.05)}
.st-premium .pc h3{font-family:var(--fh);font-size:1.3rem;font-weight:600}.st-premium .pc .pr,.st-premium aside .pr{color:var(--ac);font-family:var(--fh)}
.st-premium .cats a{background:var(--card);border:1px solid var(--line);color:var(--tx)}.st-premium .cats a.on{background:var(--ac);color:#15110c}
.st-premium .box,.st-premium .kv div,.st-premium .svc div,.st-premium .ask{background:var(--card);border-color:var(--line)}
.st-premium h1,.st-premium .dt h1{font-family:var(--fh);font-weight:600;letter-spacing:-.02em}.st-premium .dt h1{font-size:clamp(2rem,5vw,3.2rem)}
.st-premium .pg a:first-child{view-transition-name:pimg}
.st-premium footer{background:#050506;border-top:1px solid var(--line);border-radius:0;color:rgb(244 239 230/.72)}
.st-premium .mbar{background:rgb(14 14 17/.88)}
.st-premium .pv{background:#2b2113;color:#f4e3c3}
.st-premium .crumb a,.st-premium .lnk,.st-premium .loc a{color:var(--ac)}.st-premium .tags span:not(.nw):not(.dw):not(.f){background:rgb(255 255 255/.08);color:var(--tx);border-color:var(--line)}
.st-premium .ask h2{font-size:1.5rem}.st-premium .kick{text-shadow:0 1px 8px rgb(0 0 0/.7)}.st-premium .pv-hero .kick{font-family:var(--fh);font-weight:800;font-size:clamp(1rem,1.2rem + .9vw,2rem);letter-spacing:.12em;line-height:1.25;color:#fff;margin:0 0 22px}
/* texto revelado por máscara */
.mw{display:inline-block;overflow:hidden;vertical-align:top;padding-bottom:.14em;margin-bottom:-.14em}.mi{display:inline-block;transform:translateY(112%);transition:transform .95s cubic-bezier(.2,.7,.2,1)}
.in .mi,.in.mi{transform:none}
.pj .rv-up:not(.in){opacity:0;transform:translateY(26px)}.rv-up{transition:opacity .8s ease,transform .9s cubic-bezier(.2,.7,.2,1)}
/* scrollytelling com pin */
.sty{display:grid;grid-template-columns:1fr 1.15fr;gap:48px;margin:64px 0 40px;position:relative}
.sty-stage{position:sticky;top:88px;height:calc(100vh - 128px);max-height:660px;border-radius:24px;overflow:hidden;border:1px solid var(--line);background:#000;order:2;align-self:start}
.sty-i{position:absolute;inset:0;opacity:0;transition:opacity .8s ease}.sty-i.on{opacity:1}.sty-i img{width:100%;height:100%;object-fit:cover;transform:scale(1.07);transition:transform 1.6s cubic-bezier(.2,.7,.2,1)}.sty-i.on img{transform:none}
.sty-i.plan img{object-fit:contain;background:#14110c;padding:18px}
.sty-dots{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);display:flex;gap:6px;background:rgb(10 10 12/.55);padding:6px 10px;border-radius:999px;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}.sty-dots i{width:7px;height:7px;border-radius:50%;background:rgb(255 255 255/.35);transition:all .3s}.sty-dots i.on{background:var(--ac);width:20px;border-radius:6px}
.sty-steps{order:1}.sty-s{min-height:72vh;display:flex;flex-direction:column;justify-content:center;opacity:.32;transition:opacity .6s}.sty-s.on{opacity:1}
.sty-s h3{font-size:clamp(1.7rem,3.6vw,2.6rem);font-weight:600;letter-spacing:-.02em;line-height:1.1}.sty-s p{margin:14px 0 0;color:var(--mut);max-width:44ch}.sty-s .tags{margin-top:18px}
@media(max-width:860px){.sty{grid-template-columns:1fr;gap:0}.sty-stage{order:0;top:64px;height:40vh;border-radius:18px;z-index:5}.sty-s{min-height:56vh}}
/* transição nativa entre lista e imóvel */
@media(prefers-reduced-motion:no-preference){::view-transition-old(root),::view-transition-new(root){animation-duration:.4s}::view-transition-group(pimg){animation-duration:.55s;animation-timing-function:cubic-bezier(.2,.7,.2,1)}}
@media(prefers-reduced-motion:reduce){@view-transition{navigation:none}.st-premium .pv-hero .sl img,.st-premium .pv-hero .sl.multi img{animation:none}.st-premium .pv-hero .sl img:first-child{opacity:1}.mi{transform:none;transition:none}.pj .rv-up:not(.in){opacity:1;transform:none}.sty-i,.sty-i img,.sty-s{transition:none}}
@media print{.st-premium .pv-hero{min-height:0}.mi{transform:none}.pj .rv-up:not(.in){opacity:1;transform:none}}`;

export const PREM_JS = String.raw`(function(){var d=document,de=d.documentElement,rm=matchMedia('(prefers-reduced-motion:reduce)').matches;de.classList.add('pj');
function words(el){if(el.getAttribute('data-sp'))return;el.setAttribute('data-sp','1');var i=0;(function walk(n){Array.prototype.slice.call(n.childNodes).forEach(function(c){if(c.nodeType===3){var f=d.createDocumentFragment();c.textContent.split(/\s+/).forEach(function(w,k,a){if(!w)return;var o=d.createElement('span');o.className='mw';var s=d.createElement('span');s.className='mi';s.style.transitionDelay=Math.min(i++*55,700)+'ms';s.textContent=w;o.appendChild(s);f.appendChild(o);f.appendChild(d.createTextNode(' '))});n.replaceChild(f,c)}else if(c.nodeType===1&&c.className!=='mw')walk(c)})})(el)}
d.querySelectorAll('.st-premium .st h2').forEach(function(h){if(h.querySelector('em'))return;var t=h.textContent.trim().split(/\s+/);if(t.length<2)return;var l=t.pop();h.textContent=t.join(' ')+' ';var e=d.createElement('em');e.textContent=l;h.appendChild(e)});
var masks=d.querySelectorAll('[data-mask],.st-premium .st h2,.st-premium .box>h2');masks.forEach(words);
var ups=d.querySelectorAll('.st-premium .pc,.st-premium .box,.st-premium .xp,.st-premium .svc div');ups.forEach(function(e){e.classList.add('rv-up')});
var seen=function(e){e.classList.add('in')};
if(rm||!('IntersectionObserver' in window)){masks.forEach(seen);ups.forEach(seen)}else{var io=new IntersectionObserver(function(es){es.forEach(function(x){if(x.isIntersecting){seen(x.target);io.unobserve(x.target)}})},{rootMargin:'0px 0px -8% 0px',threshold:.08});masks.forEach(function(e){io.observe(e)});ups.forEach(function(e){io.observe(e)});requestAnimationFrame(function(){var h=d.querySelector('.pv-hero h1');if(h)seen(h)})}
/* foto viva: leve parallax no topo */
var sl=d.querySelector('.pv-hero .sl');if(sl&&!rm){var tk=0;addEventListener('scroll',function(){if(tk)return;tk=requestAnimationFrame(function(){tk=0;var y=scrollY;if(y<innerHeight*1.2)sl.style.transform='translate3d(0,'+(y*.22).toFixed(1)+'px,0)'})},{passive:true})}
/* rolagem suave com inércia (só mouse/trackpad; toque e teclado seguem nativos) */
if(!rm&&matchMedia('(pointer:fine)').matches){var tgt=scrollY,cur=scrollY,raf=0;var mx=function(){return Math.max(0,de.scrollHeight-innerHeight)};
var tick=function(){cur+=(tgt-cur)*.11;if(Math.abs(tgt-cur)<.4){cur=tgt;raf=0;scrollTo(0,cur);return}scrollTo(0,cur);raf=requestAnimationFrame(tick)};
addEventListener('wheel',function(e){if(e.ctrlKey||e.defaultPrevented||!e.deltaY)return;var el=e.target;while(el&&el!==d.body&&el.nodeType===1){var cs=getComputedStyle(el);if((cs.overflowY==='auto'||cs.overflowY==='scroll')&&el.scrollHeight>el.clientHeight+1)return;if(/^(TEXTAREA|SELECT|DIALOG|IFRAME)$/.test(el.tagName)||(el.classList&&(el.classList.contains('leaflet-container')||el.classList.contains('map'))))return;el=el.parentElement}
e.preventDefault();var base=raf?tgt:scrollY;tgt=Math.max(0,Math.min(mx(),base+e.deltaY*(e.deltaMode===1?34:1)));if(!raf){cur=scrollY;raf=requestAnimationFrame(tick)}},{passive:false});
addEventListener('scroll',function(){if(!raf){cur=tgt=scrollY}},{passive:true});
d.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href*="#"]');if(!a||e.defaultPrevented||e.metaKey||e.ctrlKey||e.shiftKey)return;var u;try{u=new URL(a.href,location.href)}catch(x){return}if(u.pathname!==location.pathname||!u.hash||u.hash.length<2)return;var t;try{t=d.querySelector(u.hash)}catch(x){return}if(!t)return;e.preventDefault();tgt=Math.max(0,Math.min(mx(),t.getBoundingClientRect().top+scrollY-76));if(!raf){cur=scrollY;raf=requestAnimationFrame(tick)}history.replaceState(null,'',u.hash)})}
/* percurso do imóvel (scrollytelling com pin) */
var sty=d.querySelector('.sty');if(sty){var st=sty.querySelectorAll('.sty-s'),im=sty.querySelectorAll('.sty-i'),dt=sty.querySelectorAll('.sty-dots i');var set=function(n){for(var k=0;k<st.length;k++){var on=k===n;st[k].classList.toggle('on',on);if(im[k])im[k].classList.toggle('on',on);if(dt[k])dt[k].classList.toggle('on',on)}};
if('IntersectionObserver' in window){var so=new IntersectionObserver(function(es){es.forEach(function(x){if(x.isIntersecting)set(+x.target.getAttribute('data-i'))})},{rootMargin:'-45% 0px -45% 0px'});st.forEach(function(e){so.observe(e)})}}
/* transição entre lista e imóvel: a foto do cartão clicado "viaja" até a galeria */
d.addEventListener('click',function(e){var c=e.target.closest&&e.target.closest('.pc');if(!c)return;d.querySelectorAll('.ph[style*="view-transition-name"]').forEach(function(p){p.style.viewTransitionName=''});var p=c.querySelector('.ph');if(p)p.style.viewTransitionName='pimg'},true);
addEventListener('pageshow',function(){d.querySelectorAll('.ph').forEach(function(p){p.style.viewTransitionName=''})});
})();`;
