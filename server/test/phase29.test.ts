import { describe, it, expect, beforeAll } from 'vitest';
import { newApp, newOrg } from './helpers.js';
import { renderCard } from '../src/lib/card.js';
import { brandOf } from '../src/lib/brand.js';
import { premTitle, premScrolly } from '../src/lib/sitePremium.js';

let app: any;
beforeAll(async () => { app = await newApp(); });
const base = { orgName: 'Arnaldo Lima', name: 'Arnaldo Lima', title: 'Corretor de Imóveis', whatsapp: '(75) 99966-0733', url: 'https://x.test/v/al' };

describe('Fase 29 — logomarca desenhada em todos os modelos', () => {
  it('sem logomarca enviada, os modelos mostram emblema + nome da logomarca', () => {
    const brand = brandOf({ logo_name: 'ImobFlow', primary: '#2b6f87', secondary: '#e1744f', tagline: 'Gestão contínua • Resultados reais' });
    for (const l of ['classico', 'moderno', 'minimal'] as const) {
      const svg = renderCard('front', l, { ...base, brand });
      expect(svg).toContain('<tspan fill="#2b6f87">IMOB</tspan><tspan fill="#e1744f">FLOW</tspan>');
      expect(svg).toContain('GESTÃO CONTÍNUA • RESULTADOS REAIS');
      expect((svg.match(/Arnaldo Lima/g) ?? []).length).toBe(1); // o nome completo aparece uma vez
    }
    const fx = renderCard('front', 'fluxo', { ...base, brand });
    const fx2 = renderCard('front', 'fluxo', { ...base, brand, creci: '31.262', crecUf: 'BA', email: 'a@b.com' });
    expect(fx2).toContain('Arnaldo Lima - Corretor de Imóveis - CRECI/BA nº 31.262'); expect(fx2).toContain('(75) 99966-0733  ·  a@b.com'); expect(fx2).toContain('CLIQUE AQUI');
    expect(fx).toContain('<tspan fill="#2b6f87">IMOB</tspan>');
    expect(renderCard('back', 'fluxo', { ...base, brand })).toContain('IMOB</tspan>');
  });

  it('cabeçalho do site mostra a logomarca; nome salvo pela marca', async () => {
    const { admin } = await newOrg(app, 'Logo');
    expect((await admin.patch('/api/brand', { logo_name: 'ImobFlow' })).status).toBe(200);
    expect((await admin.get('/api/brand')).body.brand.logo_name).toBe('ImobFlow');
    const slug = (await admin.get('/api/brand')).body.vitrine_url.split('/v/')[1].replace(/\?.*/, '');
    const h = (await app.inject({ method: 'GET', url: `/v/${slug}`, headers: { 'user-agent': 'Mozilla/5.0' } })).body as string;
    expect(h).toMatch(/<a class="lg"[^>]*><span role="img" class="lgm[^"]*"[^>]*><svg class="emb"/);
    const header = h.slice(h.indexOf('<header'), h.indexOf('</header>'));
    expect(header).not.toContain('class="wm"'); // só o emblema, sem o nome
  });
  it('identidade editável: corretor + CRECI/UF, nome do site e rodapé', async () => {
    const { admin } = await newOrg(app, 'Ident');
    const bad = await admin.patch('/api/site', { identity: { creci_uf: 'XX' } });
    expect(bad.status).toBe(400);
    const ok = await admin.patch('/api/site', { identity: { name: 'Lima Imóveis', broker: 'Arnaldo Lima', creci_uf: 'BA', creci_num: '31.262', footer_name: 'Lima Imóveis Ltda', footer_address: 'Rua A, 10 - Salvador/BA', contact: '(75) 99966-0733' } });
    expect(ok.status).toBe(200);
    expect((await admin.get('/api/site')).body.site.identity.creci_num).toBe('31.262');
    const slug = (await admin.get('/api/brand')).body.vitrine_url.split('/v/')[1].replace(/\?.*/, '');
    const h = (await app.inject({ method: 'GET', url: `/v/${slug}`, headers: { 'user-agent': 'Mozilla/5.0' } })).body as string;
    expect(h).toContain('Arnaldo Lima - CRECI/BA 31.262');
    expect(h).toContain('<p class="bkc">(75) 99966-0733</p>');
    expect(h).toContain('<b>Lima Imóveis Ltda</b>');
    expect(h).toContain('Rua A, 10 - Salvador/BA');
    expect(h).toContain('Lima Imóveis');
  });
  it('estilo Premium: tema escuro, título com máscara, efeitos e percurso do imóvel', async () => {
    const { admin } = await newOrg(app, 'Prem');
    expect((await admin.patch('/api/site', { theme: { style: 'premium' } })).status).toBe(200);
    const slug = (await admin.get('/api/brand')).body.vitrine_url.split('/v/')[1].replace(/\?.*/, '');
    const h = (await app.inject({ method: 'GET', url: `/v/${slug}`, headers: { 'user-agent': 'Mozilla/5.0' } })).body as string;
    expect(h).toContain('st-premium');
    expect(h).toContain('class="hero pv-hero');
    expect(h).toContain('<h1 data-mask>Seu próximo lar, <em>escolhido a dedo.</em></h1>');
    expect(h).toContain('@view-transition{navigation:auto}');
    expect(h).toContain('prefers-reduced-motion');
    expect(h).toContain("classList.add('pj')");
    // estilo padrão não carrega nada do Premium
    expect((await admin.patch('/api/site', { theme: { style: 'padrao' } })).status).toBe(200);
    const p = (await app.inject({ method: 'GET', url: `/v/${slug}`, headers: { 'user-agent': 'Mozilla/5.0' } })).body as string;
    expect(p).not.toContain('pv-hero'); expect(p).not.toContain('@view-transition');
  });

  it('premTitle e premScrolly', () => {
    expect(premTitle('Casas com *luz própria.*')).toBe('Casas com <em>luz própria.</em>');
    expect(premTitle('Imóveis à venda')).toBe('Imóveis à <em>venda</em>');
    expect(premTitle('<b>x</b> y')).toBe('&lt;b&gt;x&lt;/b&gt; <em>y</em>');
    const ph = (n: number) => Array.from({ length: n }, (_, i) => ({ src: `/f/${i}`, caption: i === 1 ? 'Cozinha gourmet' : undefined }));
    const html = premScrolly({ title: 'Casa Ipê', place: 'Alto da Serra', summary: '4 quartos', photos: ph(4), plan: { src: '/p/1' }, features: ['Piscina', 'Deck'] });
    expect(html).toContain('class="sty-stage"');
    expect(html).toContain('01 · Visão geral'); expect(html).toContain('Cozinha gourmet'); expect(html).toContain('Planta baixa'); expect(html).toContain('Diferenciais');
    expect(premScrolly({ title: 'x', place: '', summary: '', photos: ph(1), plan: null, features: [] })).toBe('');
  });
});
