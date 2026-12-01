import { describe, it, expect, beforeAll } from 'vitest';
import sharp from 'sharp';
import { newApp, newOrg, uniq } from './helpers.js';
import { hoodSlug, inPoly, parseFilters, parsePoly, filterProps } from '../src/lib/site.js';
import { dropOf, filterQS } from '../src/lib/siteRender.js';
import { q } from '../src/db/pool.js';

let app: any;
beforeAll(async () => { app = await newApp(); });
const page = async (url: string) => { const r = await app.inject({ method: 'GET', url, headers: { 'user-agent': 'Mozilla/5.0' } }); return { status: r.statusCode, body: r.body as string }; };
const slugOf = async (admin: any) => (await admin.get('/api/brand')).body.vitrine_url.split('/v/')[1].replace(/\?.*/, '');
const scripts = (html: string) => [...html.matchAll(/<script(?![^>]*(?:src=|ld\+json))[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const png = (color: string) => sharp({ create: { width: 600, height: 400, channels: 3, background: color } }).png().toBuffer();
async function upPhoto(c: any, url: string) {
  const b = '----p' + uniq();
  const payload = Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="category"\r\n\r\nfoto\r\n--${b}\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n`), await png('#' + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')), Buffer.from(`\r\n--${b}--\r\n`)]);
  const r = await app.inject({ method: 'POST', url, payload, headers: { 'content-type': `multipart/form-data; boundary=${b}`, cookie: c.cookie } });
  return JSON.parse(r.body);
}
async function mk(admin: any, extra: any) {
  const { neighborhood: bairro, ...rest } = extra;
  const p = (await admin.post('/api/properties', { title: 'Imóvel ' + uniq(), kind: 'urbano', subtype: 'apartamento', status: 'disponivel', publish_authorized: true, purposes: ['venda'], price_sale: 500000, ...rest, address: { cidade: 'Salvador', uf: 'BA', ...(bairro ? { bairro } : {}) } })).body;
  return p;
}
const publish = async (admin: any, id: string) => { await admin.post(`/api/properties/${id}/publish`); return (await admin.get(`/api/properties/${id}`)).body.public_code as string; };

describe('Fase 26 — área no mapa', () => {
  it('lê o polígono com segurança e testa ponto dentro', () => {
    expect(parsePoly('1,1;2,2')).toBeUndefined();
    expect(parsePoly('a,b;c,d;e,f')).toBeUndefined();
    expect(parsePoly(Array(30).fill('1,1').join(';'))).toBeUndefined();
    const sq = parsePoly('-13,-38.5;-13,-38.4;-12.9,-38.4;-12.9,-38.5')!;
    expect(sq.length).toBe(4);
    expect(inPoly(-12.95, -38.45, sq)).toBe(true);
    expect(inPoly(-12.5, -38.45, sq)).toBe(false);
    const rows = [{ latitude: -12.95, longitude: -38.45, purposes: ['venda'] }, { latitude: -12.5, longitude: -38.45, purposes: ['venda'] }, { purposes: ['venda'] }];
    expect(filterProps(rows, parseFilters({ poly: '-13,-38.5;-13,-38.4;-12.9,-38.4;-12.9,-38.5' })).length).toBe(1);
    expect(filterQS(parseFilters({ fin: 'venda', poly: '-13,-38.5;-13,-38.4;-12.9,-38.4' }), ['poly'])).toBe('fin=venda');
  });

  it('a vitrine filtra pela área e o mapa traz o botão de desenhar', async () => {
    const { admin } = await newOrg(app, 'Mapa');
    const a = await mk(admin, { latitude: -12.95, longitude: -38.45, neighborhood: 'Rio Vermelho' });
    const b = await mk(admin, { latitude: -12.5, longitude: -38.45, neighborhood: 'Centro' });
    await publish(admin, a.id); await publish(admin, b.id);
    const slug = await slugOf(admin);
    const all = (await page(`/v/${slug}`)).body;
    expect(all).toContain('data-root="/v/'); expect(all).toContain('Desenhar área');
    for (const code of scripts(all)) expect(() => new Function(code)).not.toThrow();
    const inArea = (await page(`/v/${slug}?poly=${encodeURIComponent('-13,-38.5;-13,-38.4;-12.9,-38.4;-12.9,-38.5')}`)).body;
    expect(inArea).toContain('1 de 2'); expect(inArea).toContain('dentro da área desenhada');
    expect(inArea).toContain('data-poly="[[-13,-38.5]');
  });
});

describe('Fase 26 — páginas por bairro', () => {
  it('slug do bairro, página própria com SEO, 404 para bairro sem imóveis e sitemap', async () => {
    expect(hoodSlug('São José do Rio Vermelho')).toBe('sao-jose-do-rio-vermelho');
    const { admin } = await newOrg(app, 'Bairro');
    const a = await mk(admin, { neighborhood: 'Rio Vermelho' }); const b = await mk(admin, { neighborhood: 'Itapuã' });
    const ca = await publish(admin, a.id); await publish(admin, b.id);
    const slug = await slugOf(admin);
    const r = await page(`/v/${slug}/bairro/rio-vermelho`);
    expect(r.status).toBe(200);
    expect(r.body).toContain('<title>Imóveis em Rio Vermelho');
    expect(r.body).toContain(`rel="canonical" href="`); expect(r.body).toContain(`/v/${slug}/bairro/rio-vermelho"`);
    expect(r.body).toContain('1 imóvel no bairro Rio Vermelho');
    expect(r.body).toContain('Outros bairros'); expect(r.body).toContain(`/v/${slug}/bairro/itapua`);
    expect((await page(`/v/${slug}/bairro/nao-existe`)).status).toBe(404);
    expect((await page(`/v/${slug}/bairro/..%2Fx`)).status).toBe(404);
    const home = (await page(`/v/${slug}`)).body;
    expect(home).toContain(`href="/v/${slug}/bairro/rio-vermelho"`);
    const prop = (await page(`/v/${slug}/imovel/${ca}`)).body;
    expect(prop).toContain(`href="/v/${slug}/bairro/rio-vermelho"`);
    const sm = (await page('/sitemap.xml')).body;
    expect(sm).toContain(`/v/${slug}/bairro/rio-vermelho</loc>`);
  });
});

describe('Fase 26 — baixou o preço', () => {
  it('só registra depois de publicado; mostra selo; some quando o preço sobe ou passa de 30 dias', async () => {
    const { admin } = await newOrg(app, 'Queda');
    const p = await mk(admin, { price_sale: 500000 });
    await admin.patch(`/api/properties/${p.id}`, { price_sale: 480000 }); // antes de publicar: não conta
    expect((await admin.get(`/api/properties/${p.id}`)).body.price_drop).toBeNull();
    const code = await publish(admin, p.id);
    await admin.patch(`/api/properties/${p.id}`, { price_sale: 450000 });
    const pd = (await admin.get(`/api/properties/${p.id}`)).body.price_drop;
    expect(pd).toMatchObject({ purpose: 'venda', from: 480000, to: 450000 });
    await admin.patch(`/api/properties/${p.id}`, { price_sale: 430000 }); // segunda queda guarda o preço original
    expect((await admin.get(`/api/properties/${p.id}`)).body.price_drop).toMatchObject({ from: 480000, to: 430000 });
    const slug = await slugOf(admin);
    const h = (await page(`/v/${slug}/imovel/${code}`)).body;
    expect(h).toContain('Preço reduzido em'); expect(h).toMatch(/R\$\s?50\.000/);
    expect((await page(`/v/${slug}`)).body).toContain('class="dw"');
    await admin.patch(`/api/properties/${p.id}`, { price_sale: 470000 }); // subiu: apaga
    expect((await admin.get(`/api/properties/${p.id}`)).body.price_drop).toBeNull();
    expect((await page(`/v/${slug}/imovel/${code}`)).body).not.toContain('Preço reduzido em');
    // validade de 30 dias e preço oculto
    const now = Date.now();
    expect(dropOf({ purpose: 'venda', from: 10, to: 8, at: new Date(now - 40 * 864e5).toISOString() }, { price_sale: 8 }, now)).toBeNull();
    expect(dropOf({ purpose: 'venda', from: 10, to: 8, at: new Date(now).toISOString() }, { price_sale: 8, show_price: false }, now)).toBeNull();
    expect(dropOf({ purpose: 'aluguel', from: 10, to: 8, at: new Date(now).toISOString() }, { price_rent: 8 }, now)?.off).toBe(2);
  });
});

describe('Fase 26 — planta baixa', () => {
  it('foto marcada como planta sai da galeria e vai para o quadro de planta; capa não pode ser planta', async () => {
    const { admin } = await newOrg(app, 'Planta');
    const p = await mk(admin, {});
    const f1 = await upPhoto(admin, `/api/properties/${p.id}/files`); const f2 = await upPhoto(admin, `/api/properties/${p.id}/files`);
    for (const f of [f1, f2]) await admin.patch(`/api/files/${f.id}`, { visibility: 'publico' });
    expect((await admin.patch(`/api/files/${f1.id}`, { plan: true })).status).toBe(400); // f1 é a capa
    const r = await admin.patch(`/api/files/${f2.id}`, { plan: true, caption: 'Térreo' });
    expect(r.status).toBe(200); expect(r.body.doc_type).toBe('planta');
    expect((await admin.patch(`/api/files/${f2.id}`, { is_cover: true })).status).toBe(400);
    const code = await publish(admin, p.id);
    const slug = await slugOf(admin);
    const h = (await page(`/v/${slug}/imovel/${code}`)).body;
    expect(h).toContain('Planta baixa'); expect(h).toContain(`data-pz="/api/public/files/${f2.id}?w=1600"`);
    expect(h).not.toContain(`<img id="f1"`); // galeria só com a foto comum
    for (const code of scripts(h)) expect(() => new Function(code)).not.toThrow();
    const home = (await page(`/v/${slug}`)).body;
    expect(home).not.toContain(`/api/public/files/${f2.id}?w=640`);
    expect((await admin.patch(`/api/files/${f2.id}`, { plan: false })).body.doc_type).toBeNull();
    const [row] = await q<any>('SELECT doc_type FROM files WHERE id=$1', [f2.id]); expect(row.doc_type).toBeNull();
  });
});
