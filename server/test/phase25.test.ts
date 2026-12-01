import { describe, it, expect, beforeAll } from 'vitest';
import { newApp, newOrg, uniq } from './helpers.js';
import { isNew, monthlyCost, perM2 } from '../src/lib/siteRender.js';
import { filterProps, parseFilters } from '../src/lib/site.js';

let app: any;
beforeAll(async () => { app = await newApp(); });
const page = async (url: string) => { const r = await app.inject({ method: 'GET', url, headers: { 'user-agent': 'Mozilla/5.0' } }); return { status: r.statusCode, body: r.body as string }; };
const slugOf = async (admin: any) => (await admin.get('/api/brand')).body.vitrine_url.split('/v/')[1].replace(/\?.*/, '');

async function pub(admin: any, extra: any) {
  const { neighborhood: bairro, ...rest } = extra;
  const p = (await admin.post('/api/properties', { title: 'Imóvel ' + uniq(), kind: 'urbano', subtype: 'apartamento', status: 'disponivel', publish_authorized: true, ...rest, address: { cidade: 'Salvador', uf: 'BA', ...(bairro ? { bairro } : {}) } })).body;
  expect(p.id).toBeTruthy();
  await admin.post(`/api/properties/${p.id}/publish`);
  return (await admin.get(`/api/properties/${p.id}`)).body.public_code as string;
}

describe('Fase 25 — recursos dos grandes portais', () => {
  it('funções: selo Novo, R$/m² e custo mensal', () => {
    const now = Date.now();
    expect(isNew(new Date(now - 2 * 86400000).toISOString(), now)).toBe(true);
    expect(isNew(new Date(now - 30 * 86400000).toISOString(), now)).toBe(false);
    expect(isNew(null, now)).toBe(false);
    expect(perM2(500000, 100, 'm2')).toBe(5000);
    expect(perM2(500000, 2, 'ha')).toBeNull();
    expect(perM2(500000, 5, 'm2')).toBeNull();
    const c = monthlyCost(2000, { condominio: 600, iptu: 150 });
    expect(c.total).toBe(2750); expect(c.items.map((x) => x[0])).toEqual(['Aluguel', 'Condomínio', 'IPTU']);
    expect(monthlyCost(2000, null).items.length).toBe(1);
  });

  it('filtro por bairro', () => {
    const rows = [{ neighborhood: 'Barra', city: 'Salvador', purposes: ['venda'], subtype: 'casa' }, { neighborhood: 'Pituba', city: 'Salvador', purposes: ['venda'], subtype: 'casa' }];
    expect(filterProps(rows, parseFilters({ bairro: 'barra' })).length).toBe(1);
    expect(filterProps(rows, parseFilters({})).length).toBe(2);
  });

  it('aluguel mostra custo mensal total, código, selo Novo, migalhas, barra fixa e JSON-LD com oferta', async () => {
    const { admin } = await newOrg(app, 'Portais');
    const code = await pub(admin, { purposes: ['aluguel'], price_rent: 2000, recurring_fees: { condominio: 600, iptu: 150, taxa_interna: 99 }, neighborhood: 'Barra', bedrooms: 2, area_total: 80, area_unit: 'm2' });
    const slug = await slugOf(admin);
    const h = (await page(`/v/${slug}/imovel/${code}`)).body;
    expect(h).toContain('Custo mensal');
    expect(h).toContain('Total'); expect(h).toMatch(/R\$\s?2\.750/);
    expect(h).not.toContain('taxa_interna');
    expect(h).toContain(`Código ${code.toUpperCase()}`);
    expect(h).toContain('class="nw">Novo');
    expect(h).toContain('class="mbar"'); expect(h).toContain('data-visit');
    expect(h).toContain(`?bairro=Barra&amp;cidade=Salvador`.replace('&amp;', '&'));
    const lds = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    const listing = lds.flat().find((x: any) => x['@type'] === 'RealEstateListing');
    expect(listing.offers.price).toBe(2000); expect(listing.offers.priceCurrency).toBe('BRL');
    expect(listing.about.floorSize.value).toBe(80);
    expect(lds.flat().some((x: any) => x['@type'] === 'BreadcrumbList')).toBe(true);
    // dados de "vistos recentemente" sem HTML cru
    const rvd = /id="rvd" hidden data-rv="([^"]*)"/.exec(h)![1].replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    expect(JSON.parse(rvd).c).toBe(code);
    // API pública: só condomínio e IPTU
    const api = (await page(`/api/public/properties/${code}`));
    if (api.status === 200) expect(JSON.parse(api.body).fees).toEqual({ condominio: 600, iptu: 150 });
  });

  it('preço oculto esconde taxas; venda mostra R$/m² no cartão e na página', async () => {
    const { admin } = await newOrg(app, 'PortaisB');
    const hidden = await pub(admin, { purposes: ['aluguel'], price_rent: 3000, show_price: false, recurring_fees: { condominio: 900 } });
    const sale = await pub(admin, { purposes: ['venda'], price_sale: 600000, area_total: 120, area_unit: 'm2', neighborhood: 'Pituba' });
    await pub(admin, { purposes: ['venda'], price_sale: 300000, neighborhood: 'Pituba', features: ['Piscina', 'Varanda'] });
    await pub(admin, { purposes: ['venda'], price_sale: 310000, neighborhood: 'Barra', features: ['Piscina', 'Varanda'] });
    const slug = await slugOf(admin);
    const hh = (await page(`/v/${slug}/imovel/${hidden}`)).body;
    expect(hh).not.toContain('Custo mensal'); expect(hh).not.toMatch(/R\$\s?900/);
    const hs = (await page(`/v/${slug}/imovel/${sale}`)).body;
    expect(hs).toContain('Preço/m²'); expect(hs).toMatch(/R\$\s?5\.000/);
    const home = (await page(`/v/${slug}`)).body;
    expect(home).toContain('class="m2"');
    expect(home).toContain('Explore por bairro'); expect(home).toContain('?bairro=Pituba');
    expect(home).toContain('Busque por característica'); expect(home).toContain('?q=Piscina');
    expect(home).toContain('id="vistos"');
    expect(home).toContain('name="bairro"');
    const f = (await page(`/v/${slug}?bairro=Pituba`)).body;
    expect(f).toContain('2 de 4');
    expect(f).not.toContain('Explore por bairro');
  });

  it('corretor responsável aparece com link para o cartão digital', async () => {
    const { admin } = await newOrg(app, 'PortaisC');
    const me = (await admin.get('/api/auth/me')).body;
    const uid = me.user?.id ?? me.id;
    const code = await pub(admin, { purposes: ['venda'], price_sale: 400000, broker_user_id: uid });
    const slug = await slugOf(admin);
    const h = (await page(`/v/${slug}/imovel/${code}`)).body;
    expect(h).toContain('Corretor responsável');
    expect(h).toContain(`href="/c/${slug}/${uid}"`);
    expect((await page(`/c/${slug}/${uid}`)).status).toBe(200);
  });
});
