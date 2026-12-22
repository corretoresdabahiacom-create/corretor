import { describe, it, expect, beforeAll } from 'vitest';
import { newApp, newOrg, uniq } from './helpers.js';
import { freeSlots, visitHoursOf } from '../src/lib/extras.js';
import { renderCard, splitWordmark } from '../src/lib/card.js';
import { brandOf } from '../src/lib/brand.js';
import { locationBox } from '../src/lib/siteRender.js';

let app: any;
beforeAll(async () => { app = await newApp(); });
const page = async (url: string) => { const r = await app.inject({ method: 'GET', url, headers: { 'user-agent': 'Mozilla/5.0' } }); return { status: r.statusCode, body: r.body as string }; };
const slugOf = async (admin: any) => (await admin.get('/api/brand')).body.vitrine_url.split('/v/')[1].replace(/\?.*/, '');
const scripts = (html: string) => [...html.matchAll(/<script(?![^>]*(?:src=|ld\+json))[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const nextWeekday = (dow: number) => { const d = new Date(Date.now() + 3 * 86400000); while (d.getUTCDay() !== dow) d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
async function mk(admin: any, extra: any = {}) {
  const p = (await admin.post('/api/properties', { title: 'Imóvel ' + uniq(), kind: 'urbano', subtype: 'casa', status: 'disponivel', publish_authorized: true, purposes: ['venda'], price_sale: 500000, address: { cidade: 'Feira de Santana', uf: 'BA', bairro: 'Centro' }, ...extra })).body;
  await admin.post(`/api/properties/${p.id}/publish`);
  return { ...p, code: (await admin.get(`/api/properties/${p.id}`)).body.public_code as string };
}

describe('Fase 28 — horários de visita por corretor', () => {
  it('configuração: dias, duração, antecedência e intervalo', () => {
    const tue = nextWeekday(2);
    const cfg = visitHoursOf({ days: { 2: ['08:00', '10:00'] }, duration: 30, notice: 0, gap: 30 });
    expect(cfg.days[1]).toEqual(['09:00', '18:00']); // dias não enviados ficam no padrão
    expect(freeSlots(tue, [], new Date(`${tue}T00:00:00-03:00`), cfg)).toEqual(['08:00', '08:30', '09:00', '09:30']);
    // compromisso 9h–9h30 com intervalo de 30 min bloqueia 8h30, 9h e 9h30
    expect(freeSlots(tue, [{ starts_at: `${tue}T09:00:00-03:00`, ends_at: `${tue}T09:30:00-03:00` }], new Date(`${tue}T00:00:00-03:00`), cfg)).toEqual(['08:00']);
    expect(freeSlots(tue, [], new Date(`${tue}T00:00:00-03:00`), { ...cfg, enabled: false })).toEqual([]);
    expect(visitHoursOf({ days: { 1: ['18:00', '09:00'] }, duration: 7 }).days[1]).toBeNull();
  });

  it('o corretor salva os horários e o site usa a configuração dele', async () => {
    const { admin } = await newOrg(app, 'Horas');
    expect((await admin.get('/api/visit-hours')).body.duration).toBe(60);
    const days: any = { 0: null, 1: null, 2: ['14:00', '16:00'], 3: null, 4: null, 5: null, 6: null };
    expect((await admin.put('/api/visit-hours', { enabled: true, duration: 30, notice: 0, gap: 0, days: { ...days, 2: ['16:00', '14:00'] } })).status).toBe(400);
    const r = await admin.put('/api/visit-hours', { enabled: true, duration: 30, notice: 0, gap: 0, days });
    expect(r.status).toBe(200); expect(r.body.days['2']).toEqual(['14:00', '16:00']);
    const p = await mk(admin);
    const tue = nextWeekday(2), mon = nextWeekday(1);
    expect(JSON.parse((await page(`/api/public/p/${p.code}/slots?date=${tue}`)).body).slots).toEqual(['14:00', '14:30', '15:00', '15:30']);
    expect(JSON.parse((await page(`/api/public/p/${p.code}/slots?date=${mon}`)).body).slots).toEqual([]);
    // reserva de 30 minutos
    const slug = await slugOf(admin);
    const token = /id="lf"[^>]*data-token="([^"]+)"/.exec((await page(`/v/${slug}/imovel/${p.code}`)).body)![1];
    await new Promise((res) => setTimeout(res, 3100));
    const lead = (time: string, phone: string) => app.inject({ method: 'POST', url: '/api/public/leads', payload: { code: p.code, token, name: 'Visita Meia Hora', phone, consent: true, website: '', visit_date: tue, visit_time: time }, headers: { 'content-type': 'application/json' } });
    expect((await lead('14:30', '71955554444')).statusCode).toBe(201);
    expect((await lead('14:45', '71955554443')).statusCode).toBe(409); // fora da grade
    const ev = (await admin.get(`/api/events?from=${tue}T00:00:00-03:00&to=${tue}T23:59:00-03:00`)).body.find((e: any) => e.title.includes('Visita Meia Hora'));
    expect(new Date(ev.ends_at).getTime() - new Date(ev.starts_at).getTime()).toBe(30 * 60000);
    await admin.put('/api/visit-hours', { enabled: false, duration: 30, notice: 0, gap: 0, days });
    expect(JSON.parse((await page(`/api/public/p/${p.code}/slots?date=${tue}`)).body).slots).toEqual([]);
  });
});

describe('Fase 28 — mapa do Google e atalhos', () => {
  it('com localização exata usa as coordenadas; sem ela, só o bairro (nunca o ponto)', () => {
    const ex = locationBox({ title: 'Casa', neighborhood: 'Centro', city: 'Feira de Santana', state: 'BA', map: { lat: -12.2664, lng: -38.9663, exact: true } }, 'Centro, Feira de Santana/BA');
    expect(ex).toContain('https://www.google.com/maps?q=-12.2664%2C-38.9663&amp;z=16'); expect(ex).toContain('maps.apple.com/?ll=-12.2664%2C-38.9663'); expect(ex).toContain('waze.com/ul?ll=');
    const ap = locationBox({ title: 'Casa', neighborhood: 'Centro', city: 'Feira de Santana', state: 'BA', map: { lat: -12.27, lng: -38.97, exact: false } }, 'Centro, Feira de Santana/BA');
    expect(ap).toContain('q=Centro%2C%20Feira%20de%20Santana%20-%20BA'); expect(ap).not.toContain('-12.27'); expect(ap).toContain('O mapa mostra o bairro');
    expect(locationBox({ title: 'x' }, '')).toBe('');
  });

  it('página do imóvel usa o Google Maps incorporado', async () => {
    const { admin } = await newOrg(app, 'Gmaps');
    const p = await mk(admin, { latitude: -12.2664, longitude: -38.9663, show_exact_location: true });
    const h = (await page(`/v/${await slugOf(admin)}/imovel/${p.code}`)).body;
    expect(h).toContain('class="gmap"><iframe src="https://www.google.com/maps?q='); expect(h).toContain('Apple Maps'); expect(h).toContain('Waze');
  });
});

describe('Fase 28 — modelo Fluxo', () => {
  it('cartão: QR Code no canto superior esquerdo, nome em duas cores, sem nome repetido', () => {
    expect(splitWordmark('ImobFlow')).toEqual(['IMOB', 'FLOW']);
    expect(splitWordmark('Sol Imóveis')).toEqual(['SOL', ' IMÓVEIS']);
    const brand = brandOf({ primary: '#2b6f87', secondary: '#e1744f', tagline: 'Gestão contínua • Resultados reais' });
    const svg = renderCard('front', 'fluxo', { orgName: 'ImobFlow', brand, name: 'Arnaldo Lima', title: 'Corretor de imóveis', whatsapp: '(75) 99966-0733', url: 'https://x.test/v/imobflow' });
    expect(svg).toContain('<rect x="40" y="40" width="190" height="190"'); // QR no topo à esquerda
    expect(svg).toContain('ACESSE O SITE');
    expect(svg).toContain('<tspan fill="#2b6f87">IMOB</tspan><tspan fill="#e1744f">FLOW</tspan>');
    expect(svg).toContain('GESTÃO CONTÍNUA • RESULTADOS REAIS');
    expect(svg).toContain('Arnaldo Lima - Corretor de imóveis'); expect(svg).toContain('(75) 99966-0733');
    expect((svg.match(/Arnaldo Lima/g) ?? []).length).toBe(1);
    const back = renderCard('back', 'fluxo', { orgName: 'ImobFlow', brand, name: 'A', url: 'https://x.test/v/imobflow' });
    expect(back).toContain('Veja nossos imóveis');
  });

  it('cartão e site aceitam o modelo; o site muda de visual', async () => {
    const { admin } = await newOrg(app, 'Fluxo');
    expect((await admin.patch('/api/brand', { card_layout: 'fluxo', tagline: 'Gestão contínua • Resultados reais' })).status).toBe(200);
    const png = await app.inject({ method: 'GET', url: '/api/card/front.svg?layout=fluxo', headers: { cookie: admin.cookie } });
    expect(png.statusCode).toBe(200); expect(png.body).toContain('ACESSE O SITE');
    expect((await admin.patch('/api/site', { theme: { style: 'fluxo' } })).status).toBe(200);
    await mk(admin);
    const h = (await page(`/v/${await slugOf(admin)}`)).body;
    expect(h).toContain('st-fluxo'); expect(h).toContain('class="hero fxh"'); expect(h).toContain('class="wm"'); expect(h).toContain('<p class="tg">Gestão contínua • Resultados reais</p>');
    for (const code of scripts(h)) expect(() => new Function(code)).not.toThrow();
    expect((await admin.patch('/api/site', { theme: { style: 'outro' } })).status).toBe(400);
  });
});
