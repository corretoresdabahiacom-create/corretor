import type { FastifyInstance } from '../http/mini.js';
import crypto from 'node:crypto';
import { z } from 'zod';
import { q, q1 } from '../db/pool.js';
import { audit, requireAuth } from '../lib/auth.js';
import { config } from '../lib/config.js';
import { storage, sniffMime } from '../lib/storage.js';
import { normalize } from '../lib/image.js';
import { brandOf } from '../lib/brand.js';
import { cardPageUrl, cardVcard, renderCardPage, type CardPageData } from '../lib/cardPage.js';
import { socialList } from '../lib/cardLinks.js';

const rl = (max: number, timeWindow: string) => ({ config: { rateLimit: (process.env.RATE_LIMIT_DISABLED === 'true' ? false : { max, timeWindow }) as false | { max: number; timeWindow: string } } });
const base = () => config.publicOrigin.replace(/\/$/, '');
const phoneFmt = (p?: string | null) => { const d = String(p ?? '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, ''); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d; };
const NOT_FOUND = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Não encontrado</title><p style="font:18px system-ui;padding:2rem;max-width:560px;margin:auto">Este cartão não existe ou foi desativado.</p>';
const UUID = z.string().uuid();

export async function loadUserPhoto(userId: string): Promise<Buffer | null> {
  const a = await q1<any>(`SELECT storage_key FROM user_photos WHERE user_id=$1`, [userId]);
  return a ? storage().get(a.storage_key).catch(() => null) : null;
}

/** Dados públicos do cartão digital de um usuário ativo da imobiliária (só o que ele mesmo colocou no cartão). */
async function loadCard(slug: string, userId: string): Promise<CardPageData | null> {
  if (!/^[a-z0-9-]{2,80}$/.test(slug) || !UUID.safeParse(userId).success) return null;
  const r = await q1<any>(
    `SELECT o.name org_name, o.public_name, o.brand, o.slug, u.id uid, u.name, u.email, u.card_profile,
            EXISTS(SELECT 1 FROM user_photos p WHERE p.user_id=u.id) has_photo, EXISTS(SELECT 1 FROM org_assets a WHERE a.org_id=o.id AND a.kind='logo') has_logo
       FROM users u JOIN organizations o ON o.id=u.org_id WHERE o.slug=$1 AND u.id=$2 AND u.active`, [slug, userId]);
  if (!r) return null;
  const cp = r.card_profile ?? {};
  return {
    base: base(), slug: r.slug, userId: r.uid, orgName: r.public_name || r.org_name, brand: brandOf(r.brand), hasLogo: r.has_logo, hasPhoto: r.has_photo,
    name: r.name, title: cp.title ?? '', phone: cp.phone ? phoneFmt(cp.phone) : undefined, whatsapp: cp.whatsapp ? phoneFmt(cp.whatsapp) : undefined,
    email: cp.card_email || r.email, creci: cp.creci, socials: socialList(cp.socials), vitrineUrl: `${base()}/v/${r.slug}?o=cartao`,
  };
}

export async function cardDigitalRoutes(app: FastifyInstance) {
  app.get('/c/:slug/:uid', rl(120, '1 minute'), async (req, reply) => {
    const p = req.params as any; const d = await loadCard(String(p.slug), String(p.uid));
    if (!d) return reply.code(404).type('text/html; charset=utf-8').send(NOT_FOUND);
    return reply.header('cache-control', 'public, max-age=60').type('text/html; charset=utf-8').send(renderCardPage(d));
  });

  app.get('/c/:slug/:uid/contato.vcf', rl(60, '1 minute'), async (req, reply) => {
    const p = req.params as any; const d = await loadCard(String(p.slug), String(p.uid));
    if (!d) return reply.code(404).type('text/plain; charset=utf-8').send('Não encontrado.');
    const file = d.name.normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'contato';
    return reply.header('content-disposition', `attachment; filename="${file}.vcf"`).type('text/vcard; charset=utf-8').send(cardVcard(d));
  });

  app.get('/api/public/card/:slug/:uid/photo', rl(300, '1 minute'), async (req, reply) => {
    const p = req.params as any;
    const d = await loadCard(String(p.slug), String(p.uid));
    const buf = d?.hasPhoto ? await loadUserPhoto(d.userId) : null;
    if (!buf) return reply.code(404).send({ error: 'Sem foto.' });
    return reply.header('content-type', sniffMime(buf) ?? 'image/jpeg').header('cache-control', 'public, max-age=300').header('x-content-type-options', 'nosniff').send(buf);
  });

  // ---------- do próprio usuário ----------
  app.post('/api/card/photo', { preHandler: requireAuth, ...rl(20, '1 minute') }, async (req, reply) => {
    const part = await (req as any).file({ limits: { fileSize: 3 * 1024 * 1024 } });
    if (!part) return reply.code(400).send({ error: 'Envie a foto.' });
    const raw: Buffer = await part.toBuffer().catch(() => Buffer.alloc(0));
    if (part.file.truncated || !raw.length) return reply.code(413).send({ error: 'Foto muito grande (máx. 3 MB).' });
    const mime = sniffMime(raw);
    if (!mime || mime === 'application/pdf') return reply.code(415).send({ error: 'Use uma foto JPG, PNG ou WebP.' });
    const img = await normalize(raw, { maxSide: 800, format: 'jpeg' });
    if (!img) return reply.code(415).send({ error: 'Não foi possível ler a imagem.' });
    const key = `${req.user!.orgId}/${crypto.randomUUID()}`;
    await storage().put(key, img.data, img.mime);
    const old = await q1<any>(`SELECT storage_key FROM user_photos WHERE user_id=$1`, [req.user!.id]);
    await q(`INSERT INTO user_photos(user_id,org_id,mime,size_bytes,storage_key) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (user_id) DO UPDATE SET mime=EXCLUDED.mime,size_bytes=EXCLUDED.size_bytes,storage_key=EXCLUDED.storage_key,updated_at=now()`,
      [req.user!.id, req.user!.orgId, img.mime, img.data.length, key]);
    if (old) await storage().del(old.storage_key).catch(() => {});
    await audit(req, 'card.photo', 'user', req.user!.id);
    return reply.code(201).send({ ok: true });
  });

  app.delete('/api/card/photo', { preHandler: requireAuth }, async (req) => {
    const old = await q1<any>(`DELETE FROM user_photos WHERE user_id=$1 RETURNING storage_key`, [req.user!.id]);
    if (old) await storage().del(old.storage_key).catch(() => {});
    return { ok: true };
  });

  app.get('/api/card-digital', { preHandler: requireAuth }, async (req) => {
    const o = await q1<any>('SELECT slug FROM organizations WHERE id=$1', [req.user!.orgId]);
    return { url: cardPageUrl(base(), o.slug, req.user!.id) };
  });
}
