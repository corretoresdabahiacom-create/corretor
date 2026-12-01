import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { newApp, newOrg, uniq } from './helpers.js';
import { freeSlots, groupNearby, marketStats, hoodMarket, tourEmbed } from '../src/lib/extras.js';
import { vrsync } from '../src/lib/feed.js';
import { q1 } from '../src/db/pool.js';

let app: any;
beforeAll(async () => { app = await newApp(); });
afterEach(() => { vi.restoreAllMocks(); });
const page = async (url: string) => { const r = await app.inject({ method: 'GET', url, headers: { 'user-agent': 'Mozilla/5.0' } }); return { status: r.statusCode, body: r.body as string, headers: r.headers }; };
const post = (url: string, payload: any) => app.inject({ method: 'POST', url, payload, headers: { 'content-type': 'application/json' } });
const slugOf = async (admin: any) => (await admin.get('/api/brand')).body.vitrine_url.split('/v/')[1].replace(/\?.*/, '');
const scripts = (html: string) => [...html.matchAll(/<script(?![^>]*(?:src=|ld\+json))[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
async function mk(admin: any, extra: any = {}) {
  const { neighborhood: bairro, ...rest } = extra;
  const p = (await admin.post('/api/properties', { title: 'Imóvel ' + uniq(), kind: 'urbano', subtype: 'apartamento', status: 'disponivel', publish_authorized: true, purposes: ['venda'], price_sale: 500000, ...rest, address: { cidade: 'Salvador', uf: 'BA', ...(bairro ? { bairro } : {}) } })).body;
  await admin.post(`/api/properties/${p.id}/publish`);
  return { ...p, code: (await admin.get(`/api/properties/${p.id}`)).body.public_code as string };
}
const tokenOf = (html: string) => /id="lf"[^>]*data-token="([^"]+)"/.exec(html)?.[1] ?? '';
const nextWeekday = (dow: number) => { const d = new Date(Date.now() + 3 * 86400000); while (d.getUTCDay() !== dow) d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };

describe('Fase 27 — funções', () => {
  it('tour: só serviços conhecidos, devolve endereço de incorporação', () => {
    expect(tourEmbed('https://my.matterport.com/show/?m=AbC123xyz')).toContain('my.matterport.com/show/?m=AbC123xyz');
    expect(tourEmbed('https://kuula.co/share/collection/7abcd')).toContain('kuula.co/share/collection/7abcd');
    expect(tourEmbed('<iframe src="https://www.google.com/maps/embed?pb=!4v1700000000!6m8!1m7" width="600"></iframe>')).toContain('google.com/maps/embed?pb=');
    expect(tourEmbed('https://evil.com/show/?m=x')).toBeNull();
    expect(tourEmbed('javascript:alert(1)')).toBeNull();
    expect(tourEmbed('http://my.matterport.com/show/?m=AbC123xyz')).toBeNull();
    expect(tourEmbed('https://my.matterport.com/show/?m=<script>')).toBeNull();
  });
  it('horários livres: expediente, ocupados e antecedência', () => {
    const mon = nextWeekday(1), sun = nextWeekday(0), sat = nextWeekday(6);
    expect(freeSlots(sun, [])).toEqual([]);
    expect(freeSlots(sat, [])).toEqual(['09:00', '10:00', '11:00', '12:00']);
    const all = freeSlots(mon, []); expect(all.length).toBe(9);
    expect(freeSlots(mon, [{ starts_at: `${mon}T10:30:00-03:00`, ends_at: `${mon}T11:30:00-03:00` }])).not.toContain('10:00');
    expect(freeSlots('2026-02-31', [])).toEqual([]);
    const today = new Date(); expect(freeSlots(mon, [], new Date(`${mon}T14:30:00-03:00`))).toEqual(["17:00"]); void today;
  });
  it('o que tem perto: agrupa, ordena por distância e ignora sem nome na lista', () => {
    const g = groupNearby({ elements: [
      { type: 'node', lat: -12.9801, lon: -38.4601, tags: { amenity: 'school', name: 'Escola A' } },
      { type: 'way', center: { lat: -12.985, lon: -38.46 }, tags: { amenity: 'school', name: 'Escola B' } },
      { type: 'node', lat: -12.9802, lon: -38.4602, tags: { highway: 'bus_stop' } },
      { type: 'node', lat: -12.9803, lon: -38.4603, tags: { shop: 'supermarket', name: 'Mercado C' } },
      { type: 'node', lat: -13.5, lon: -38.46, tags: { amenity: 'pharmacy', name: 'Longe' } },
    ] }, -12.98, -38.46);
    const edu = g.cats.find((c) => c.key === 'educacao')!;
    expect(edu.count).toBe(2); expect(edu.items[0].name).toBe('Escola A'); expect(edu.items[0].dist).toBeLessThan(edu.items[1].dist);
    expect(g.cats.find((c) => c.key === 'transporte')!.items).toEqual([]);
    expect(g.cats.find((c) => c.key === 'saude')).toBeUndefined();
  });
  it('preço médio: mediana com 3+ anúncios, ignora rural, aluguel e preço oculto', () => {
    const r = (price: number, area: number, extra: any = {}) => ({ price_sale: price, area_total: area, area_unit: 'm2', purposes: ['venda'], show_price: true, kind: 'urbano', neighborhood: 'Barra', city: 'Salvador', ...extra });
    const m = marketStats([r(500000, 100), r(600000, 100), r(900000, 100), r(1, 100, { show_price: false }), r(100000, 100, { kind: 'rural' }), r(300000, 100, { neighborhood: 'Pituba' })]);
    expect(hoodMarket(m, 'barra', 'SALVADOR')).toMatchObject({ m2: 6000, n: 3 });
    expect(hoodMarket(m, 'Pituba', 'Salvador')).toBeNull();
    expect(m.cities.salvador).toMatchObject({ m2: 5500, n: 4 });
  });
  it('feed VRSync: tipos, preços, taxas e endereço só quando permitido', () => {
    const base = { public_code: 'abc123', title: 'Apto & vista <mar>', purposes: ['venda', 'aluguel'], price_sale: 500000, price_rent: 2500, subtype: 'apartamento', kind: 'urbano', recurring_fees: { condominio: 700, iptu: 150 }, area_total: 90, area_unit: 'm2', bedrooms: 2, bathrooms: 2, parking: 1, features: ['Piscina', 'Churrasqueira', 'Vista para o mar'], city: 'Salvador', state: 'BA', neighborhood: 'Barra', address: { logradouro: 'Rua Secreta', numero: '10', cep: '40000-000' }, latitude: -13.01, longitude: -38.5, photo_ids: ['f1'], videos: [] };
    const { xml, count } = vrsync({ name: 'Imob X', base: 'https://app.test', slug: 'imob-x' }, [base, { ...base, public_code: 'sem', price_sale: null, price_rent: null }, { ...base, public_code: 'loja1', subtype: 'loja', show_exact_location: true }]);
    expect(count).toBe(2);
    expect(xml).toContain('<TransactionType>Sale/Rent</TransactionType>'); expect(xml).toContain('Residential / Apartment'); expect(xml).toContain('Commercial / Business');
    expect(xml).toContain('<ListPrice currency="BRL">500000</ListPrice>'); expect(xml).toContain('<PropertyAdministrationFee currency="BRL">700</PropertyAdministrationFee>'); expect(xml).toContain('<YearlyTax currency="BRL">1800</YearlyTax>');
    expect(xml).toContain('<Feature>Pool</Feature>'); expect(xml).toContain('<Feature>Ocean View</Feature>');
    expect(xml).toContain('<![CDATA[Apto & vista <mar>]]>');
    expect(xml).toContain('<State abbreviation="BA">Bahia</State>');
    expect(xml.split('<Listing>')[1]).not.toContain('Rua Secreta'); expect(xml.split('<Listing>')[1]).not.toContain('<Latitude>');
    expect(xml.split('<Listing>')[2]).toContain('<Address>Rua Secreta</Address>'); expect(xml.split('<Listing>')[2]).toContain('<Latitude>-13.01</Latitude>');
    expect(xml).toContain('https://app.test/api/public/files/f1');
  });
});

describe('Fase 27 — feed para portais', () => {
  it('link com token secreto; fica só o que tem preço visível', async () => {
    const { admin } = await newOrg(app, 'Feed');
    await mk(admin, { price_sale: 450000, neighborhood: 'Barra' }); await mk(admin, { price_sale: 300000, show_price: false });
    const info = (await admin.get('/api/portal-feed')).body;
    expect(info.count).toBe(1); expect(info.hidden_price).toBe(1);
    const path = info.url.replace(/^https?:\/\/[^/]+/, '');
    const r = await page(path);
    expect(r.status).toBe(200); expect(String(r.headers['content-type'])).toContain('application/xml');
    expect(r.body).toContain('<ListingDataFeed'); expect((r.body.match(/<Listing>/g) ?? []).length).toBe(1);
    expect((await page(path.replace(/[0-9a-f]{32}/, '0'.repeat(32)))).status).toBe(404);
    const { admin: other } = await newOrg(app, 'FeedB');
    expect((await page(path.replace(/\/feed\/[^/]+\//, `/feed/${await slugOf(other)}/`))).status).toBe(404);
  });
});

describe('Fase 27 — proposta, horário de visita, tour, perto e preço do bairro', () => {
  it('proposta pelo site chega como contato do tipo proposta e vira nota ao converter', async () => {
    const { admin } = await newOrg(app, 'Prop');
    const p = await mk(admin, { price_sale: 500000 });
    const slug = await slugOf(admin);
    const html = (await page(`/v/${slug}/imovel/${p.code}`)).body;
    expect(html).toContain('id="pf"'); expect(html).toContain('Fazer proposta');
    for (const code of scripts(html)) expect(() => new Function(code)).not.toThrow();
    const token = tokenOf(html);
    await new Promise((res) => setTimeout(res, 3100));
    const base = { code: p.code, token, name: 'Comprador Teste', phone: '71988887777', consent: true, website: '', payment: 'financiamento', valid_days: 7 };
    expect((await post('/api/public/proposals', { ...base, amount: 0 })).statusCode).toBe(400);
    expect((await post('/api/public/proposals', { ...base, amount: 460000, purpose: 'aluguel' })).statusCode).toBe(400);
    expect((await post('/api/public/proposals', { ...base, amount: 460000, down_payment: 900000 })).statusCode).toBe(400);
    const r = await post('/api/public/proposals', { ...base, amount: 460000, down_payment: 100000 });
    expect(r.statusCode).toBe(201);
    const l = (await admin.get('/api/leads?status=novo')).body.find((x: any) => x.kind === 'proposta');
    expect(l.details.proposal).toMatchObject({ amount: 460000, payment: 'financiamento', asked: 500000, down_payment: 100000 });
    const c = (await admin.post(`/api/leads/${l.id}/convert`)).body;
    const note = await q1<any>(`SELECT body FROM person_interactions WHERE person_id=$1 ORDER BY created_at DESC LIMIT 1`, [c.person_id]);
    expect(note.body).toContain('Proposta pelo site'); expect(note.body).toMatch(/R\$\s?460\.000/);
  });

  it('visitante escolhe horário livre: vira evento na agenda e o horário some', async () => {
    const { admin } = await newOrg(app, 'Slot');
    const p = await mk(admin);
    const slug = await slugOf(admin);
    const day = nextWeekday(2);
    const s1 = (await page(`/api/public/p/${p.code}/slots?date=${day}`)); const slots = JSON.parse(s1.body).slots;
    expect(slots).toContain('10:00');
    const token = tokenOf((await page(`/v/${slug}/imovel/${p.code}`)).body);
    await new Promise((res) => setTimeout(res, 3100));
    const lead = { code: p.code, token, name: 'Visitante Hora', phone: '71977776666', consent: true, website: '', visit_date: day };
    expect((await post('/api/public/leads', { ...lead, visit_time: '10:00' })).statusCode).toBe(201);
    expect(JSON.parse((await page(`/api/public/p/${p.code}/slots?date=${day}`)).body).slots).not.toContain('10:00');
    const ev = (await admin.get(`/api/events?from=${day}T00:00:00-03:00&to=${day}T23:59:00-03:00`)).body;
    expect(ev.some((e: any) => e.type === 'visita' && e.title.includes('Visitante Hora') && e.source === 'site')).toBe(true);
    // mesmo horário de novo: recusado
    expect((await post('/api/public/leads', { ...lead, phone: '71966665555', visit_time: '10:00' })).statusCode).toBe(409);
    const l = (await admin.get('/api/leads?status=novo')).body.find((x: any) => x.name === 'Visitante Hora');
    expect(l.details.visit).toMatchObject({ date: day, time: '10:00' });
  });

  it('tour 360°: valida o link e aparece na página; CSP libera os serviços', async () => {
    const { admin } = await newOrg(app, 'Tour');
    const p = await mk(admin);
    expect((await admin.put(`/api/properties/${p.id}/tour`, { url: 'https://youtube.com/x' })).status).toBe(400);
    expect((await admin.put(`/api/properties/${p.id}/tour`, { url: 'https://my.matterport.com/show/?m=SxQL3iGyoDo' })).status).toBe(200);
    const slug = await slugOf(admin);
    const r = await page(`/v/${slug}/imovel/${p.code}`);
    expect(r.body).toContain('Tour virtual 360°'); expect(r.body).toContain('src="https://my.matterport.com/show/?m=SxQL3iGyoDo');
    expect(String(r.headers['content-security-policy'])).toContain('https://my.matterport.com');
    expect((await admin.put(`/api/properties/${p.id}/tour`, { url: null })).body.tour_url).toBeNull();
  });

  it('o que tem perto: busca no OpenStreetMap uma vez e usa o cache; sem ponto exato, sem distâncias', async () => {
    const { admin } = await newOrg(app, 'Perto');
    const p = await mk(admin, { latitude: -12.98, longitude: -38.46, show_exact_location: true });
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (u: any) => {
      expect(String(u)).toContain('overpass-api.de');
      return new Response(JSON.stringify({ elements: [{ type: 'node', lat: -12.9801, lon: -38.4601, tags: { amenity: 'school', name: 'Escola Perto' } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    const a = JSON.parse((await page(`/api/public/p/${p.code}/nearby`)).body);
    expect(a.cats[0]).toMatchObject({ key: 'educacao', count: 1 }); expect(a.cats[0].items[0].dist).toBeGreaterThan(0);
    await page(`/api/public/p/${p.code}/nearby`);
    expect(spy).toHaveBeenCalledTimes(1);
    const slug = await slugOf(admin);
    expect((await page(`/v/${slug}/imovel/${p.code}`)).body).toContain('id="nb"');
    await admin.patch(`/api/properties/${p.id}`, { show_exact_location: false });
    const b = JSON.parse((await page(`/api/public/p/${p.code}/nearby`)).body);
    expect(b.exact).toBe(false); expect(b.cats[0].items[0].dist).toBeNull();
  });

  it('preço comparado ao bairro e estimativa na avaliação', async () => {
    const { admin } = await newOrg(app, 'Media');
    const a = await mk(admin, { price_sale: 400000, area_total: 100, area_unit: 'm2', neighborhood: 'Graça' });
    await mk(admin, { price_sale: 600000, area_total: 100, area_unit: 'm2', neighborhood: 'Graça' });
    await mk(admin, { price_sale: 500000, area_total: 100, area_unit: 'm2', neighborhood: 'Graça' });
    const slug = await slugOf(admin);
    const h = (await page(`/v/${slug}/imovel/${a.code}`)).body;
    expect(h).toContain('Preço comparado ao bairro'); expect(h).toContain('20% abaixo da média do bairro');
    const home = (await page(`/v/${slug}`)).body;
    expect(home).toContain('Estimativa instantânea'); expect(home).toContain('Graça (Salvador)');
    for (const code of scripts(home)) expect(() => new Function(code)).not.toThrow();
  });
});
