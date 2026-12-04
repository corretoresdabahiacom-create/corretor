import { describe, it, expect, beforeAll } from 'vitest';
import { newApp, newOrg } from './helpers.js';
import { renderCard } from '../src/lib/card.js';
import { brandOf } from '../src/lib/brand.js';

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
    expect(fx).toContain('Arnaldo Lima - Corretor de Imóveis - zap (75) 99966-0733');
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
});
