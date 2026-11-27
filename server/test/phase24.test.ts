import { describe, it, expect, beforeAll } from 'vitest';
import sharp from 'sharp';
import { newApp, newOrg, addUser, uniq } from './helpers.js';
import { normalizeSocial } from '../src/lib/cardLinks.js';
import { q } from '../src/db/pool.js';

const pathOf = (u: string) => u.replace(/^https?:\/\/[^/]+/, '');

let app: any;
beforeAll(async () => { app = await newApp(); });

async function photoUpload(c: any, file: Buffer) {
  const b = '----p' + uniq();
  const payload = Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="foto.jpg"\r\nContent-Type: application/octet-stream\r\n\r\n`), file, Buffer.from(`\r\n--${b}--\r\n`)]);
  const r = await app.inject({ method: 'POST', url: '/api/card/photo', payload, headers: { 'content-type': `multipart/form-data; boundary=${b}`, cookie: c.cookie } });
  return r.statusCode as number;
}
const jpg = () => sharp({ create: { width: 900, height: 700, channels: 3, background: '#3366cc' } }).jpeg().toBuffer();

describe('Fase 24 — cartão digital: foto, redes sociais e página pública', () => {
  it('normaliza links: @usuário, domínio, https; recusa outros domínios e esquemas perigosos', () => {
    expect(normalizeSocial('instagram', '@arnaldo.lima')).toBe('https://instagram.com/arnaldo.lima');
    expect(normalizeSocial('instagram', 'arnaldo')).toBe('https://instagram.com/arnaldo');
    expect(normalizeSocial('instagram', 'instagram.com/arnaldo')).toBe('https://instagram.com/arnaldo');
    expect(normalizeSocial('instagram', 'http://www.instagram.com/arnaldo')).toBe('https://www.instagram.com/arnaldo');
    expect(normalizeSocial('site', 'www.arnaldo.com.br')).toBe('https://www.arnaldo.com.br/');
    expect(normalizeSocial('instagram', '')).toBe('');
    for (const bad of ['javascript:alert(1)', 'https://evil.com/x', 'https://instagram.com.evil.com/x', 'https://u:p@instagram.com/x', 'a b c']) expect(normalizeSocial('instagram', bad)).toBeNull();
    expect(normalizeSocial('site', 'data:text/html,x')).toBeNull();
    expect(normalizeSocial('site', 'semponto')).toBeNull();
  });

  it('salva redes no perfil, valida e mostra a página digital com ícones clicáveis, contato e foto', async () => {
    const { admin } = await newOrg(app, 'Dig');
    expect((await admin.patch('/api/card/profile', { socials: { instagram: 'https://evil.com/x' } })).status).toBe(400);
    expect((await admin.patch('/api/card/profile', { socials: { orkut: '@x' } })).status).toBe(400);
    expect((await admin.patch('/api/card/profile', { title: 'Corretor <b>', whatsapp: '(75) 99966-0733', socials: { instagram: '@arnaldo', site: 'www.arnaldo.com.br', facebook: '' } })).status).toBe(200);
    const prof = (await admin.get('/api/card/profile')).body;
    expect(prof.socials).toEqual({ instagram: 'https://instagram.com/arnaldo', site: 'https://www.arnaldo.com.br/' });
    expect(prof.has_photo).toBe(false); expect(prof.social_kinds.map((k: any) => k.kind)).toContain('instagram');
    const url: string = (await admin.get('/api/card-digital')).body.url;
    const path = pathOf(url); expect(path).toMatch(/^\/c\/[a-z0-9-]+\/[0-9a-f-]{36}$/);

    let page = (await app.inject({ method: 'GET', url: path })).body as string;
    expect(page).toContain('href="https://instagram.com/arnaldo"'); expect(page).toContain('href="https://www.arnaldo.com.br/"');
    expect(page).toContain('rel="noopener noreferrer nofollow"'); expect(page).toContain('https://wa.me/5575999660733');
    expect(page).toContain('Corretor &lt;b&gt;'); expect(page).not.toContain('<b>Corretor'); expect(page).toContain('noindex');
    expect(page).not.toContain('og:image'); // sem foto nem logo

    // foto: só imagens; aparece na página e no cartão em imagem
    expect(await photoUpload(admin, Buffer.from('não sou imagem'))).toBe(415);
    expect(await photoUpload(admin, await jpg())).toBe(201);
    expect((await admin.get('/api/card/profile')).body.has_photo).toBe(true);
    const [slug, uid] = path.split('/').slice(2);
    const ph = await app.inject({ method: 'GET', url: `/api/public/card/${slug}/${uid}/photo` });
    expect(ph.statusCode).toBe(200); expect(ph.headers['content-type']).toBe('image/jpeg');
    page = (await app.inject({ method: 'GET', url: path })).body;
    expect(page).toContain(`/api/public/card/${slug}/${uid}/photo`); expect(page).toContain('og:image');
    const svg = (await app.inject({ method: 'GET', url: '/api/card/front.svg?layout=moderno', headers: { cookie: admin.cookie } })).body as string;
    expect(svg).toContain('data:image/jpeg;base64'); expect(svg).toContain('href="https://instagram.com/arnaldo"');
    for (const layout of ['classico', 'moderno', 'minimal']) {
      const r = await app.inject({ method: 'GET', url: `/api/card/front.png?layout=${layout}`, headers: { cookie: admin.cookie } });
      const m = await sharp(r.rawPayload).metadata(); expect([m.width, m.height]).toEqual([1063, 591]);
    }

    const v = await app.inject({ method: 'GET', url: `${path}/contato.vcf` });
    expect(v.statusCode).toBe(200); expect(v.headers['content-type']).toContain('text/vcard');
    expect(v.body).toContain('BEGIN:VCARD'); expect(v.body).toContain('https://instagram.com/arnaldo'); expect(v.body).toContain('TEL;TYPE=CELL:+5575999660733');

    // remover a foto
    expect((await admin.del('/api/card/photo')).status).toBe(200);
    expect((await app.inject({ method: 'GET', url: `/api/public/card/${slug}/${uid}/photo` })).statusCode).toBe(404);
  });

  it('cartão inexistente, de outra imobiliária ou de usuário desativado não é exibido', async () => {
    const { admin } = await newOrg(app, 'A1'); const { admin: other } = await newOrg(app, 'A2');
    const a = pathOf((await admin.get('/api/card-digital')).body.url).split('/');
    const b = pathOf((await other.get('/api/card-digital')).body.url).split('/');
    expect((await app.inject({ method: 'GET', url: `/c/${a[2]}/${b[3]}` })).statusCode).toBe(404); // usuário de outra org
    expect((await app.inject({ method: 'GET', url: `/c/${a[2]}/nao-e-uuid` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/c/${a[2]}/${a[3]}` })).statusCode).toBe(200);
    const corretor = await addUser(app, admin, 'corretor');
    const cu = pathOf((await corretor.get('/api/card-digital')).body.url);
    expect((await app.inject({ method: 'GET', url: cu })).statusCode).toBe(200);
    await q(`UPDATE users SET active=false WHERE id=$1`, [cu.split('/')[3]]);
    expect((await app.inject({ method: 'GET', url: cu })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/api/card-digital' })).statusCode).toBe(401);
  });
});
