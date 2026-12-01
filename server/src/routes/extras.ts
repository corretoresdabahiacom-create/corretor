import type { FastifyInstance } from '../http/mini.js';
import crypto from 'node:crypto';
import { z } from 'zod';
import { q, q1 } from '../db/pool.js';
import { audit, requirePerm } from '../lib/auth.js';
import { config } from '../lib/config.js';
import { mapPoint } from '../lib/geo.js';
import { isValidPhone, normalizePhone } from '../lib/validators.js';
import { fetchNearby, tourEmbed, visitHoursOf, type Nearby } from '../lib/extras.js';
import { requireAuth } from '../lib/auth.js';
import { vrsync } from '../lib/feed.js';
import { CONSENT_TEXT, bump, tokenOk } from './portal.js';

const rl = (max: number, timeWindow: string) => ({ config: { rateLimit: process.env.RATE_LIMIT_DISABLED === 'true' ? false : { max, timeWindow } } });
const base = () => config.publicOrigin.replace(/\/$/, '');
/** Token secreto do feed (derivado; troca se o FORM_SECRET mudar). Comparação em tempo constante. */
export const feedToken = (orgId: string) => crypto.createHmac('sha256', config.formSecret || 'dev').update(`feed:${orgId}`).digest('hex').slice(0, 32);
const same = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const ipHash = (ip: string) => crypto.createHash('sha256').update(ip + config.formSecret).digest('hex').slice(0, 24);
export const PAYMENT: Record<string, string> = { a_vista: 'À vista', financiamento: 'Financiamento', fgts: 'Financiamento com FGTS', consorcio: 'Carta de consórcio', permuta: 'Permuta', parcelado: 'Parcelado com o proprietário', outro: 'Outro' };

/** Imóveis que vão para os portais (mesmos critérios do site, com fotos públicas que não são planta). */
async function feedRows(orgId: string) {
  return q<any>(`SELECT p.*, ARRAY(SELECT f.id FROM files f WHERE f.property_id=p.id AND f.category='foto' AND f.visibility='publico' AND f.doc_type IS DISTINCT FROM 'planta' ORDER BY f.is_cover DESC, f.position LIMIT 30) AS photo_ids
    FROM properties p WHERE p.org_id=$1 AND p.published_at IS NOT NULL AND p.status='disponivel' AND p.public_code IS NOT NULL ORDER BY p.featured DESC, p.published_at DESC LIMIT 3000`, [orgId]);
}

export async function extrasRoutes(app: FastifyInstance) {
  // ---------- proposta pelo site ----------
  app.post('/api/public/proposals', rl(5, '1 hour'), async (req, reply) => {
    const b = z.object({
      code: z.string().regex(/^[a-z0-9]{6,12}$/), token: z.string().max(200), name: z.string().trim().min(2, 'Informe seu nome.').max(120),
      phone: z.string().trim().max(30).optional(), email: z.string().trim().toLowerCase().email('E-mail inválido.').max(200).optional(),
      purpose: z.enum(['venda', 'aluguel']).default('venda'), amount: z.number({ message: 'Informe o valor da proposta.' }).positive('Informe o valor da proposta.').max(1e10),
      payment: z.enum(Object.keys(PAYMENT) as [string, ...string[]]), down_payment: z.number().min(0).max(1e10).optional(),
      valid_days: z.number().int().min(1).max(60).default(7), message: z.string().trim().max(1000).optional(),
      consent: z.literal(true, { message: 'É preciso autorizar o contato.' }), website: z.string().max(200).default(''),
    }).parse(req.body);
    if (b.website) return reply.code(201).send({ ok: true });
    if (!tokenOk(b.code, b.token)) return reply.code(400).send({ error: 'Formulário expirado. Recarregue a página e tente de novo.' });
    if (!b.phone && !b.email) return reply.code(400).send({ error: 'Informe telefone ou e-mail para retornarmos.' });
    if (b.phone && !isValidPhone(b.phone)) return reply.code(400).send({ error: 'Telefone inválido. Use DDD + número.' });
    const p = await q1<any>(`SELECT id,org_id,purposes,price_sale,price_rent,show_price FROM properties WHERE public_code=$1 AND published_at IS NOT NULL AND status='disponivel'`, [b.code]);
    if (!p) return reply.code(404).send({ error: 'Anúncio não encontrado.' });
    if (!p.purposes.includes(b.purpose)) return reply.code(400).send({ error: b.purpose === 'venda' ? 'Este imóvel não está à venda.' : 'Este imóvel não está para alugar.' });
    const asked = Number(b.purpose === 'venda' ? p.price_sale : p.price_rent) || null;
    if (b.down_payment != null && b.down_payment > b.amount) return reply.code(400).send({ error: 'A entrada não pode ser maior que o valor da proposta.' });
    const phone = b.phone ? normalizePhone(b.phone) : null;
    const dup = await q1(`SELECT 1 FROM portal_leads WHERE property_id=$1 AND kind='proposta' AND created_at > now() - interval '10 minutes' AND ((phone IS NOT NULL AND phone=$2) OR (email IS NOT NULL AND email=$3))`, [p.id, phone, b.email ?? null]);
    if (!dup) {
      const details = { proposal: { purpose: b.purpose, amount: b.amount, payment: b.payment, down_payment: b.down_payment ?? null, valid_until: new Date(Date.now() + b.valid_days * 86400000).toISOString().slice(0, 10), asked: p.show_price ? asked : null } };
      await q(`INSERT INTO portal_leads(org_id,property_id,kind,details,name,phone,email,message,consent_text,ref,ip_hash) VALUES ($1,$2,'proposta',$3,$4,$5,$6,$7,$8,'vitrine',$9)`,
        [p.org_id, p.id, JSON.stringify(details), b.name, phone, b.email ?? null, b.message ?? null, CONSENT_TEXT, ipHash(req.ip)]);
      await bump(p.org_id, p.id, 'lead');
    }
    return reply.code(201).send({ ok: true });
  });

  // ---------- o que tem perto (OpenStreetMap), em cache por 30 dias ----------
  const inflight = new Map<string, Promise<Nearby | null>>();
  app.get('/api/public/p/:code/nearby', rl(60, '1 minute'), async (req, reply) => {
    const code = String((req.params as any).code);
    const p = /^[a-z0-9]{6,12}$/.test(code) ? await q1<any>(`SELECT id,org_id,latitude,longitude,show_exact_location FROM properties WHERE public_code=$1 AND published_at IS NOT NULL AND status<>'arquivado'`, [code]) : null;
    if (!p) return reply.code(404).send({ error: 'Anúncio não encontrado.' });
    const m = mapPoint(p);
    if (!m) return { exact: false, cats: [] };
    const c = await q1<any>(`SELECT data FROM property_nearby WHERE property_id=$1 AND lat=$2 AND lng=$3 AND fetched_at > now() - interval '30 days'`, [p.id, m.lat, m.lng]);
    let data: Nearby | null = c?.data ?? null;
    if (!data) {
      const k = `${m.lat},${m.lng}`;
      if (!inflight.has(k)) inflight.set(k, fetchNearby(m.lat, m.lng).catch(() => null).finally(() => inflight.delete(k)));
      data = await inflight.get(k)!;
      if (!data) return reply.header('cache-control', 'no-store').send({ exact: m.exact, cats: [], unavailable: true });
      await q(`INSERT INTO property_nearby(property_id,org_id,lat,lng,data,fetched_at) VALUES ($1,$2,$3,$4,$5,now()) ON CONFLICT (property_id) DO UPDATE SET lat=$3,lng=$4,data=$5,fetched_at=now()`, [p.id, p.org_id, m.lat, m.lng, JSON.stringify(data)]);
    }
    // Sem localização exata, não mostramos distâncias (o ponto é aproximado).
    const cats = data.cats.map((x) => ({ ...x, items: x.items.map((i) => ({ name: i.name, dist: m.exact ? i.dist : null })) }));
    return reply.header('cache-control', 'public, max-age=3600').send({ exact: m.exact, radius: data.radius, cats });
  });

  // ---------- feed XML para portais (VRSync) ----------
  app.get('/api/public/feed/:slug/:token', rl(30, '1 minute'), async (req, reply) => {
    const { slug, token } = req.params as any;
    const t = String(token).replace(/\.xml$/, '');
    const org = /^[a-z0-9-]{2,80}$/.test(String(slug)) ? await q1<any>('SELECT id,name,public_name,public_whatsapp,site FROM organizations WHERE slug=$1', [slug]) : null;
    if (!org || !/^[0-9a-f]{32}$/.test(t) || !same(t, feedToken(org.id))) return reply.code(404).type('text/plain').send('Não encontrado.');
    const rows = await feedRows(org.id);
    const contact = org.site?.contact ?? {};
    const { xml } = vrsync({ name: org.public_name || org.name, email: contact.email || null, phone: contact.phone || org.public_whatsapp || null, base: base(), slug }, rows.filter((r) => r.show_price));
    return reply.header('cache-control', 'public, max-age=900').header('x-robots-tag', 'noindex').type('application/xml; charset=utf-8').send(xml);
  });

  app.get('/api/portal-feed', { preHandler: requirePerm('org.manage') }, async (req) => {
    const org = await q1<any>('SELECT slug FROM organizations WHERE id=$1', [req.user!.orgId]);
    const rows = await feedRows(req.user!.orgId);
    const shown = rows.filter((r) => r.show_price);
    const { count } = vrsync({ name: '', base: base(), slug: org.slug }, shown);
    return { url: `${base()}/api/public/feed/${org.slug}/${feedToken(req.user!.orgId)}.xml`, count, hidden_price: rows.length - shown.length, no_price: shown.length - count, no_photo: shown.filter((r) => !r.photo_ids.length).length };
  });

  // ---------- horários de atendimento do próprio corretor ----------
  app.get('/api/visit-hours', { preHandler: requireAuth }, async (req) => {
    const u = await q1<any>('SELECT visit_hours FROM users WHERE id=$1', [req.user!.id]);
    return visitHoursOf(u?.visit_hours);
  });
  app.put('/api/visit-hours', { preHandler: requireAuth }, async (req, reply) => {
    const T = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Horário inválido (use HH:MM).');
    const b = z.object({
      enabled: z.boolean(), duration: z.union([z.literal(30), z.literal(45), z.literal(60), z.literal(90)]), notice: z.number().int().min(0).max(72), gap: z.number().int().min(0).max(60),
      days: z.record(z.string().regex(/^[0-6]$/), z.tuple([T, T]).nullable()),
    }).parse(req.body);
    for (const [d, v] of Object.entries(b.days)) if (v && v[1] <= v[0]) return reply.code(400).send({ error: `No dia ${['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][Number(d)]}, o fim precisa ser depois do início.` });
    const clean = visitHoursOf(b);
    await q('UPDATE users SET visit_hours=$2 WHERE id=$1', [req.user!.id, JSON.stringify(clean)]);
    await audit(req, 'user.visit_hours', 'user', req.user!.id);
    return clean;
  });

  // ---------- tour virtual 360° ----------
  app.put('/api/properties/:id/tour', { preHandler: requirePerm('properties.write') }, async (req, reply) => {
    const id = z.string().uuid().safeParse((req.params as any).id);
    const { url } = z.object({ url: z.string().trim().max(2500).nullable() }).parse(req.body);
    if (url && !tourEmbed(url)) return reply.code(400).send({ error: 'Link não reconhecido. Use o link de compartilhamento do Matterport, Kuula ou Momento360, ou o código de incorporação do Google Maps (Street View).' });
    const row = id.success ? await q1<any>('UPDATE properties SET tour_url=$3, updated_at=now() WHERE id=$1 AND org_id=$2 RETURNING id,tour_url', [id.data, req.user!.orgId, url || null]) : null;
    if (!row) return reply.code(404).send({ error: 'Imóvel não encontrado.' });
    await audit(req, 'property.tour', 'property', row.id);
    return { tour_url: row.tour_url, embed: row.tour_url ? tourEmbed(row.tour_url) : null };
  });
}
