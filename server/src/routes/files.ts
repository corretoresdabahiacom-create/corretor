import { thumb as makeThumb } from '../lib/image.js';
import { ByteCache, defaultCacheBytes } from '../lib/byteCache.js';
import type { FastifyInstance, FastifyRequest } from '../http/mini.js';
import crypto from 'node:crypto';
import { z } from 'zod';
import { q, q1, tx } from '../db/pool.js';
import { audit, requireAuth, requirePerm } from '../lib/auth.js';
import { can, type Permission } from '../lib/permissions.js';
import { config } from '../lib/config.js';
import { storage, sniffMime, sniffVideo } from '../lib/storage.js';
import { sendMedia } from '../lib/media.js';

const MAX_PHOTOS = 40;
const MAX_VIDEOS = 3;
const DOC_TYPES = ['matricula', 'ccir', 'itr', 'car', 'escritura', 'iptu', 'contrato', 'procuracao', 'laudo', 'identidade', 'comprovante', 'outro'];
type Owner = { column: 'property_id' | 'person_id' | 'contract_id'; id: string };

/** Permissão necessária para LER um arquivo, conforme a quem ele pertence e a categoria. */
function readPerm(f: { category: string; property_id: string | null; person_id: string | null }): Permission {
  if (f.person_id) return 'people.document';
  if (f.property_id) return f.category !== 'documento' ? 'properties.read' : 'properties.internal';
  return 'contracts.read';
}
function writePerm(owner: Owner, category: string): Permission[] {
  if (owner.column === 'person_id') return ['people.document', 'people.write'];
  if (owner.column === 'contract_id') return ['contracts.write'];
  return category !== 'documento' ? ['properties.write'] : ['properties.write', 'properties.internal'];
}

async function ownerExists(orgId: string, o: Owner) {
  const table = { property_id: 'properties', person_id: 'people', contract_id: 'contracts' }[o.column];
  return !!(await q1(`SELECT 1 FROM ${table} WHERE id=$1 AND org_id=$2`, [o.id, orgId]));
}

const pub = (f: any) => ({
  id: f.id, category: f.category, doc_type: f.doc_type, visibility: f.visibility, filename: f.filename, mime: f.mime,
  size_bytes: f.size_bytes, caption: f.caption, position: f.position, is_cover: f.is_cover, created_at: f.created_at,
  url: `/api/files/${f.id}/download`,
});

export async function fileRoutes(app: FastifyInstance) {
  async function upload(req: FastifyRequest, reply: any, owner: Owner) {
    const user = req.user!;
    if (!(await ownerExists(user.orgId, owner))) return reply.code(404).send({ error: 'Registro não encontrado.' });
    const part = await req.file({ limits: { fileSize: config.maxVideoBytes } }); // vídeo é maior; os demais tipos são limitados abaixo
    if (!part) return reply.code(400).send({ error: 'Envie um arquivo.' });
    const fields = Object.fromEntries(Object.entries(part.fields).filter(([, v]: any) => v && 'value' in v).map(([k, v]: any) => [k, v.value]));
    const meta = z
      .object({
        category: z.enum(['foto', 'documento', 'video']).default(owner.column === 'property_id' ? 'foto' : 'documento'),
        doc_type: z.enum(DOC_TYPES as [string, ...string[]]).optional(),
        visibility: z.enum(['privado', 'publico']).default('privado'),
        caption: z.string().max(200).optional(),
      })
      .parse(fields);
    if ((meta.category === 'foto' || meta.category === 'video') && owner.column !== 'property_id') return reply.code(400).send({ error: 'Fotos e vídeos só podem ser anexados a imóveis.' });
    if (!writePerm(owner, meta.category).every((p) => can(user.role, p))) return reply.code(403).send({ error: 'Você não tem permissão para esta ação.' });
    if (meta.category === 'documento') meta.visibility = 'privado'; // documentos nunca são públicos

    const isVideo = meta.category === 'video';
    const limit = isVideo ? config.maxVideoBytes : config.maxUploadBytes;
    const tooBig = () => reply.code(413).send({ error: `Arquivo maior que ${Math.round(limit / 1024 / 1024)} MB.` });
    let buf: Buffer;
    try { buf = await part.toBuffer(); } catch { return tooBig(); }
    if (part.file.truncated || buf.length > limit) return tooBig();
    const mime = isVideo ? sniffVideo(buf) : sniffMime(buf);
    if (!mime || (meta.category === 'foto' && mime === 'application/pdf')) {
      return reply.code(415).send({ error: isVideo ? 'Vídeo deve ser MP4 (H.264) ou WebM.' : meta.category === 'foto' ? 'Foto deve ser JPG, PNG ou WebP.' : 'Documento deve ser PDF, JPG, PNG ou WebP.' });
    }
    if (isVideo) {
      const n = await q1<{ n: number; total: string }>(`SELECT count(*)::int n, COALESCE(sum(size_bytes) FILTER (WHERE true),0)::text total FROM files WHERE org_id=$1 AND category='video' AND property_id=$2`, [user.orgId, owner.id]);
      if ((n?.n ?? 0) >= MAX_VIDEOS) return reply.code(409).send({ error: `Limite de ${MAX_VIDEOS} vídeos por imóvel.` });
      const org = await q1<{ total: string }>(`SELECT COALESCE(sum(size_bytes),0)::text total FROM files WHERE org_id=$1 AND category='video'`, [user.orgId]);
      if (Number(org?.total ?? 0) + buf.length > config.maxOrgVideoBytes) return reply.code(409).send({ error: `Limite de ${Math.round(config.maxOrgVideoBytes / 1024 / 1024)} MB em vídeos por imobiliária atingido. Exclua algum vídeo ou use um link do YouTube/Vimeo.` });
    }
    if (meta.category === 'foto') {
      const n = await q1<{ n: number }>(`SELECT count(*)::int n FROM files WHERE org_id=$1 AND property_id=$2 AND category='foto'`, [user.orgId, owner.id]);
      if ((n?.n ?? 0) >= MAX_PHOTOS) return reply.code(409).send({ error: `Limite de ${MAX_PHOTOS} fotos por imóvel.` });
    }
    const id = crypto.randomUUID();
    const key = `${user.orgId}/${id}`;
    await storage().put(key, buf, mime);
    const filename = (part.filename || 'arquivo').replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 120);
    try {
      const row = await tx(async (c) => {
        let cover = false;
        if (meta.category === 'foto') {
          cover = !(await c.query(`SELECT 1 FROM files WHERE org_id=$1 AND property_id=$2 AND category='foto' AND is_cover`, [user.orgId, owner.id])).rowCount;
        }
        const pos = (await c.query(`SELECT COALESCE(max(position),-1)+1 AS p FROM files WHERE org_id=$1 AND ${owner.column}=$2`, [user.orgId, owner.id])).rows[0].p;
        return (await c.query(
          `INSERT INTO files(id,org_id,${owner.column},category,doc_type,visibility,filename,mime,size_bytes,sha256,storage_key,caption,position,is_cover,uploaded_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
          [id, user.orgId, owner.id, meta.category, meta.doc_type ?? null, meta.visibility, filename, mime, buf.length, crypto.createHash('sha256').update(buf).digest('hex'), key, meta.caption ?? null, pos, cover, user.id],
        )).rows[0];
      });
      await audit(req, 'file.upload', 'file', id, { category: meta.category, owner: owner.column });
      return reply.code(201).send(pub(row));
    } catch (e) { await storage().del(key).catch(() => {}); throw e; }
  }

  const mk = (col: Owner['column'], base: string, perm: Permission) => {
    app.post(`${base}/:id/files`, { preHandler: requirePerm(perm) }, async (req, reply) => upload(req, reply, { column: col, id: z.string().uuid().parse((req.params as any).id) }));
    app.get(`${base}/:id/files`, { preHandler: requirePerm(perm) }, async (req, reply) => {
      const id = z.string().uuid().parse((req.params as any).id);
      if (!(await ownerExists(req.user!.orgId, { column: col, id }))) return reply.code(404).send({ error: 'Registro não encontrado.' });
      const canDocs = col !== 'property_id' || can(req.user!.role, 'properties.internal');
      const rows = await q(`SELECT * FROM files WHERE org_id=$1 AND ${col}=$2 ${canDocs ? '' : `AND category='foto'`} ORDER BY category, position, created_at`, [req.user!.orgId, id]);
      return rows.map(pub);
    });
  };
  mk('property_id', '/api/properties', 'properties.read');
  mk('person_id', '/api/people', 'people.document');
  mk('contract_id', '/api/contracts', 'contracts.read');

  // Reordenar as fotos do imóvel: recebe os ids na ordem desejada. Fotos não citadas ficam depois, na ordem atual.
  app.put('/api/properties/:id/files/order', { preHandler: requirePerm('properties.write') }, async (req, reply) => {
    const id = z.string().uuid().parse((req.params as any).id);
    const { ids } = z.object({ ids: z.array(z.string().uuid()).min(1).max(MAX_PHOTOS) }).parse(req.body);
    if (new Set(ids).size !== ids.length) return reply.code(400).send({ error: 'Lista de fotos com itens repetidos.' });
    if (!(await ownerExists(req.user!.orgId, { column: 'property_id', id }))) return reply.code(404).send({ error: 'Imóvel não encontrado.' });
    const out = await tx(async (c) => {
      const cur = (await c.query(`SELECT id FROM files WHERE org_id=$1 AND property_id=$2 AND category='foto' ORDER BY position, created_at FOR UPDATE`, [req.user!.orgId, id])).rows.map((r) => r.id as string);
      if (ids.some((x) => !cur.includes(x))) return false;
      const order = [...ids, ...cur.filter((x) => !ids.includes(x))];
      await c.query(`UPDATE files f SET position=o.pos FROM unnest($1::uuid[]) WITH ORDINALITY AS o(id,pos) WHERE f.id=o.id AND f.org_id=$2`, [order, req.user!.orgId]);
      return true;
    });
    if (!out) return reply.code(400).send({ error: 'Alguma foto não pertence a este imóvel.' });
    await audit(req, 'file.reorder', 'property', id, { fotos: ids.length });
    return { ok: true };
  });

  async function loadFile(req: FastifyRequest, reply: any) {
    const id = z.string().uuid().safeParse((req.params as any).id);
    const f = id.success ? await q1<any>('SELECT * FROM files WHERE id=$1 AND org_id=$2', [id.data, req.user!.orgId]) : null;
    if (!f) { reply.code(404).send({ error: 'Arquivo não encontrado.' }); return null; }
    if (!can(req.user!.role, readPerm(f))) { reply.code(403).send({ error: 'Você não tem permissão para esta ação.' }); return null; }
    return f;
  }

  app.get('/api/files/:id/download', { preHandler: requireAuth }, async (req, reply) => {
    const f = await loadFile(req, reply); if (!f) return;
    if (f.category === 'video') return sendMedia(req, reply, f, 'private, no-store');
    const data = await storage().get(f.storage_key);
    await audit(req, 'file.download', 'file', f.id);
    return reply
      .header('content-type', f.mime)
      .header('content-disposition', `${f.category === 'foto' ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.filename)}`)
      .header('cache-control', 'private, no-store')
      .header('x-content-type-options', 'nosniff')
      .send(data);
  });

  // Miniatura de foto para listas do app (mesma permissão do download; sem registro de auditoria a cada exibição).
  const thumbs = new ByteCache<{ data: Buffer; mime: string }>(defaultCacheBytes());
  app.get('/api/files/:id/thumb', { preHandler: requireAuth }, async (req, reply) => {
    const f = await loadFile(req, reply); if (!f) return;
    if (f.category !== 'foto') return reply.code(400).send({ error: 'Só fotos têm miniatura.' });
    const w = [320, 480, 800].includes(Number((req.query as any).w)) ? Number((req.query as any).w) : 480;
    const ck = `${f.id}:${w}`; let out = thumbs.get(ck);
    if (!out) { out = await makeThumb(await storage().get(f.storage_key), w, 76); thumbs.set(ck, out); }
    return reply.header('content-type', out.mime).header('cache-control', 'private, max-age=300').header('x-content-type-options', 'nosniff').send(out.data);
  });

  app.patch('/api/files/:id', { preHandler: requireAuth }, async (req, reply) => {
    const f = await loadFile(req, reply); if (!f) return;
    const owner: Owner = f.property_id ? { column: 'property_id', id: f.property_id } : f.person_id ? { column: 'person_id', id: f.person_id } : { column: 'contract_id', id: f.contract_id };
    if (!writePerm(owner, f.category).every((p) => can(req.user!.role, p))) return reply.code(403).send({ error: 'Você não tem permissão para esta ação.' });
    const b = z.object({ caption: z.string().max(200).nullable().optional(), position: z.number().int().min(0).optional(), is_cover: z.literal(true).optional(), visibility: z.enum(['privado', 'publico']).optional(), plan: z.boolean().optional() }).parse(req.body);
    if (b.plan !== undefined && f.category !== 'foto') return reply.code(400).send({ error: 'Só fotos podem ser marcadas como planta baixa.' });
    if (b.plan && (f.is_cover || b.is_cover)) return reply.code(400).send({ error: 'A capa não pode ser planta baixa. Escolha outra foto como capa antes.' });
    if (b.is_cover && f.doc_type === 'planta') return reply.code(400).send({ error: 'Planta baixa não pode ser capa.' });
    if (b.visibility === 'publico' && f.category === 'documento') return reply.code(400).send({ error: 'Somente fotos e vídeos podem ser públicos.' });
    if (b.is_cover && f.category !== 'foto') return reply.code(400).send({ error: 'Somente fotos podem ser capa.' });
    const row = await tx(async (c) => {
      if (b.is_cover) await c.query(`UPDATE files SET is_cover=false WHERE org_id=$1 AND property_id=$2`, [req.user!.orgId, f.property_id]);
      return (await c.query(`UPDATE files SET caption=COALESCE($3,caption), position=COALESCE($4,position), is_cover=COALESCE($5,is_cover), visibility=COALESCE($6,visibility), doc_type=CASE WHEN $7::boolean IS NULL THEN doc_type WHEN $7 THEN 'planta' ELSE NULL END WHERE id=$1 AND org_id=$2 RETURNING *`, [f.id, req.user!.orgId, b.caption === undefined ? null : b.caption, b.position ?? null, b.is_cover ?? null, b.visibility ?? null, b.plan ?? null])).rows[0];
    });
    await audit(req, 'file.update', 'file', f.id, b);
    return pub(row);
  });

  app.delete('/api/files/:id', { preHandler: requireAuth }, async (req, reply) => {
    const f = await loadFile(req, reply); if (!f) return;
    const owner: Owner = f.property_id ? { column: 'property_id', id: f.property_id } : f.person_id ? { column: 'person_id', id: f.person_id } : { column: 'contract_id', id: f.contract_id };
    if (!writePerm(owner, f.category).every((p) => can(req.user!.role, p))) return reply.code(403).send({ error: 'Você não tem permissão para esta ação.' });
    await tx(async (c) => {
      await c.query('DELETE FROM files WHERE id=$1 AND org_id=$2', [f.id, req.user!.orgId]);
      if (f.is_cover) await c.query(`UPDATE files SET is_cover=true WHERE id=(SELECT id FROM files WHERE org_id=$1 AND property_id=$2 AND category='foto' AND doc_type IS DISTINCT FROM 'planta' ORDER BY position LIMIT 1)`, [req.user!.orgId, f.property_id]);
    });
    await storage().del(f.storage_key).catch(() => {});
    await audit(req, 'file.delete', 'file', f.id);
    return { ok: true };
  });
}
