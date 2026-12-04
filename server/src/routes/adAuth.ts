// Autorizações de publicidade de imóveis (Documentos). Permissão `docs.contracts` (administrador, gestor e corretor),
// sempre restrita à própria imobiliária (org_id). Arquivos ficam no armazenamento privado e só saem por rota autenticada
// ou por link temporário (hash no banco, com validade e revogável) para o cliente baixar o PDF emitido.
// A assinatura acontece no serviço oficial do gov.br: o sistema NÃO simula envio nem assinatura e NUNCA diz que uma assinatura foi validada.
import type { FastifyInstance } from '../http/mini.js';
import crypto from 'node:crypto';
import { z } from 'zod';
import { q, q1, tx } from '../db/pool.js';
import { audit, hashToken, newToken, requirePerm } from '../lib/auth.js';
import { config } from '../lib/config.js';
import { storage, sniffMime } from '../lib/storage.js';
import { brandOf, logoNameOf } from '../lib/brand.js';
import { SUBTYPE } from '../lib/siteRender.js';
import { AD_FIELDS, GOVBR_SIGN_URL, GROUPS, ITI_VALIDATE_URL, MODALITIES, STATUS_LABEL, cleanData, contractHtml, fmtDocBR, hasSignatureField, issueErrors, modalitiesOf, pdfFilename, renderAdPdf, type AdData } from '../lib/adAuth.js';

const rl = (max: number, timeWindow: string) => ({ config: { rateLimit: process.env.RATE_LIMIT_DISABLED === 'true' ? false : { max, timeWindow } } });
const MAX_SIGNED_BYTES = 10 * 1024 * 1024;
const today = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const nowBR = () => { const d = new Date(Date.now() - 3 * 3600_000).toISOString(); return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)} ${d.slice(11, 16)}`; };
const numberOf = (n: number) => `AP-${String(n).padStart(4, '0')}`;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const addr = (a: any) => [a?.logradouro && `${a.logradouro}${a.numero ? ', ' + a.numero : ''}`, a?.complemento, a?.bairro, a?.cidade && `${a.cidade}${a.uf ? '/' + a.uf : ''}`, a?.cep && `CEP ${a.cep}`].filter(Boolean).join(', ');
const phoneFmt = (t?: string) => { const d = String(t ?? '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, ''); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : String(t ?? ''); };
const asDate = (d: any) => (d instanceof Date ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : d ? String(d).slice(0, 10) : null); // DATE chega como meia-noite local

/** Situação exibida: "vencido" quando o prazo acabou (emitida, aguardando ou assinada); o status gravado continua no histórico. */
export function situationOf(r: { status: string; valid_until: any }) {
  const until = asDate(r.valid_until);
  if (['emitido', 'aguardando_assinatura', 'assinado'].includes(r.status) && until && until < today()) return 'vencido';
  return r.status;
}
const pub = (r: any) => ({
  id: r.id, number: numberOf(r.number), person_id: r.person_id, property_id: r.property_id, status: r.status, situation: situationOf(r),
  modalities: r.modalities, exclusive: r.exclusive, valid_from: asDate(r.valid_from), valid_until: asDate(r.valid_until), replaces_id: r.replaces_id,
  issued_at: r.issued_at, sent_at: r.sent_at, signed_received_at: r.signed_received_at, cancelled_at: r.cancelled_at, cancel_reason: r.cancel_reason,
  created_at: r.created_at, updated_at: r.updated_at,
  person_name: r.person_name ?? undefined, property_code: r.property_code ?? undefined, property_title: r.property_title ?? undefined,
  created_by_name: r.created_by_name ?? undefined, client_name: r.data?.c_nome ?? null,
});

async function logEvent(c: { query: (s: string, p: any[]) => Promise<any> } | null, org: string, id: string, action: string, user: string | null, detail: Record<string, unknown> = {}) {
  const sql = 'INSERT INTO ad_authorization_events(org_id,auth_id,action,detail,user_id) VALUES ($1,$2,$3,$4,$5)';
  const args = [org, id, action, JSON.stringify(detail), user];
  if (c) await c.query(sql, args); else await q(sql, args);
}

/** Dados que o sistema já conhece: cliente (contratante), corretor/imobiliária (contratado) e imóvel. */
async function prefill(orgId: string, userId: string, personId: string, propertyId?: string | null): Promise<AdData> {
  const person = await q1<any>('SELECT * FROM people WHERE id=$1 AND org_id=$2', [personId, orgId]);
  if (!person) throw Object.assign(new Error('Cliente não encontrado.'), { statusCode: 404 });
  const org = await q1<any>('SELECT name, public_name, site FROM organizations WHERE id=$1', [orgId]);
  const u = await q1<any>('SELECT name, email, card_profile FROM users WHERE id=$1', [userId]);
  const cp = u?.card_profile ?? {}, contact = org?.site?.contact ?? {};
  const raw: Record<string, unknown> = {
    c_nome: person.name, c_doc: person.document ?? '', c_endereco: addr(person.address), c_telefone: phoneFmt(person.phones?.[0]), c_email: person.emails?.[0] ?? '',
    c_rg: person.profile?.rg ?? '', c_estado_civil: person.profile?.estado_civil ?? '', c_profissao: person.profile?.profissao ?? '',
    k_nome: u?.name ?? '', k_creci: cp.creci ?? '', k_telefone: phoneFmt(cp.whatsapp || cp.phone || contact.phone), k_email: cp.card_email || u?.email || '',
    k_endereco: contact.address ?? '',
    local_data: today(), inicio: today(),
  };
  if (propertyId) {
    const p = await q1<any>('SELECT * FROM properties WHERE id=$1 AND org_id=$2', [propertyId, orgId]);
    if (!p) throw Object.assign(new Error('Imóvel não encontrado.'), { statusCode: 404 });
    const a = p.address ?? {};
    Object.assign(raw, {
      i_tipo: SUBTYPE[p.subtype] ?? p.subtype, i_endereco: [a.logradouro && `${a.logradouro}${a.numero ? ', ' + a.numero : ''}`, a.complemento, a.cep && `CEP ${a.cep}`].filter(Boolean).join(', '),
      i_bairro: a.bairro ?? '', i_cidade_uf: [p.city ?? a.cidade, a.uf].filter(Boolean).join('/'), local_cidade: p.city ?? a.cidade ?? '', local_uf: a.uf ?? '',
      v_venda: p.price_sale ?? '', v_aluguel: p.price_rent ?? '', v_arrendamento: p.price_lease ?? '',
      modalidades: (p.purposes ?? []).map((x: string) => (x === 'aluguel' ? 'locacao' : x)).filter((x: string) => x in MODALITIES),
    });
  }
  return cleanData(raw);
}

export async function adAuthRoutes(app: FastifyInstance) {
  const perm = requirePerm('docs.contracts');
  const idOf = (req: any, k = 'id') => z.string().uuid().parse(req.params[k]);
  const load = (org: string, id: string) => q1<any>('SELECT * FROM ad_authorizations WHERE id=$1 AND org_id=$2', [id, org]);
  const notFound = (reply: any) => reply.code(404).send({ error: 'Autorização não encontrada.' });
  const dataSchema = z.record(z.string(), z.union([z.string().max(3000), z.array(z.string().max(20)).max(3)]));

  app.get('/api/ad-auth/meta', { preHandler: perm }, async () => ({
    fields: AD_FIELDS, groups: GROUPS, modalities: MODALITIES, status: STATUS_LABEL, govbr_url: GOVBR_SIGN_URL, validate_url: ITI_VALIDATE_URL, max_signed_mb: MAX_SIGNED_BYTES / 1024 / 1024,
    aviso: 'Minuta operacional: revise o modelo com um profissional jurídico antes do uso comercial (Código Civil, Lei 6.530/1978, normas do COFECI/CRECI, LGPD e legislação de assinatura eletrônica).',
  }));

  // Lista (menu Documentos e pasta do cliente). Filtros: situation=pendentes|assinadas|rascunho|vencidas|canceladas, person_id, property_id.
  app.get('/api/ad-auth', { preHandler: perm }, async (req) => {
    const f = z.object({ situation: z.string().max(20).optional(), person_id: z.string().uuid().optional(), property_id: z.string().uuid().optional() }).parse(req.query);
    const rows = await q<any>(`SELECT a.*, pe.name AS person_name, pr.code AS property_code, pr.title AS property_title, u.name AS created_by_name
      FROM ad_authorizations a JOIN people pe ON pe.id=a.person_id LEFT JOIN properties pr ON pr.id=a.property_id LEFT JOIN users u ON u.id=a.created_by
      WHERE a.org_id=$1 AND ($2::uuid IS NULL OR a.person_id=$2) AND ($3::uuid IS NULL OR a.property_id=$3) ORDER BY a.updated_at DESC LIMIT 500`, [req.user!.orgId, f.person_id ?? null, f.property_id ?? null]);
    const all = rows.map(pub);
    const counts = { rascunho: 0, pendentes: 0, assinadas: 0, vencidas: 0, canceladas: 0, total: all.length };
    for (const r of all) {
      if (r.situation === 'rascunho') counts.rascunho++; else if (r.situation === 'emitido' || r.situation === 'aguardando_assinatura') counts.pendentes++;
      else if (r.situation === 'assinado') counts.assinadas++; else if (r.situation === 'vencido') counts.vencidas++; else if (r.situation === 'cancelado') counts.canceladas++;
    }
    const pick: Record<string, (r: any) => boolean> = {
      rascunho: (r) => r.situation === 'rascunho', pendentes: (r) => r.situation === 'emitido' || r.situation === 'aguardando_assinatura', assinadas: (r) => r.situation === 'assinado',
      vencidas: (r) => r.situation === 'vencido', canceladas: (r) => r.situation === 'cancelado',
    };
    return { items: f.situation && pick[f.situation] ? all.filter(pick[f.situation]) : all, counts };
  });

  app.get('/api/ad-auth/prefill', { preHandler: perm }, async (req, reply) => {
    const f = z.object({ person_id: z.string().uuid(), property_id: z.string().uuid().optional() }).parse(req.query);
    try { return { data: await prefill(req.user!.orgId, req.user!.id, f.person_id, f.property_id) }; } catch (e: any) { if (e.statusCode) return reply.code(e.statusCode).send({ error: e.message }); throw e; }
  });

  // Criar rascunho (com os dados enviados por cima do que o sistema já sabe).
  app.post('/api/ad-auth', { preHandler: perm }, async (req, reply) => {
    const b = z.object({ person_id: z.string().uuid(), property_id: z.string().uuid().nullish(), data: dataSchema.default({}) }).parse(req.body);
    const org = req.user!.orgId;
    let base: AdData;
    try { base = await prefill(org, req.user!.id, b.person_id, b.property_id); } catch (e: any) { if (e.statusCode) return reply.code(e.statusCode).send({ error: e.message }); throw e; }
    const data = cleanData({ ...base, ...b.data });
    const row = await tx(async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`adauth:${org}`]);
      const n = (await c.query('SELECT COALESCE(max(number),0)+1 AS n FROM ad_authorizations WHERE org_id=$1', [org])).rows[0].n;
      const r = (await c.query(`INSERT INTO ad_authorizations(org_id,number,person_id,property_id,data,modalities,exclusive,valid_from,valid_until,created_by,updated_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10) RETURNING *`,
        [org, n, b.person_id, b.property_id ?? null, JSON.stringify(data), modalitiesOf(data), data.exclusivo === 'sim', data.inicio || null, data.termino || null, req.user!.id])).rows[0];
      await logEvent(c, org, r.id, 'criado', req.user!.id);
      return r;
    });
    await audit(req, 'adauth.create', 'ad_authorization', row.id);
    return reply.code(201).send({ ...pub(row), data, errors: issueErrors(data) });
  });

  app.get('/api/ad-auth/:id', { preHandler: perm }, async (req, reply) => {
    const id = idOf(req), org = req.user!.orgId;
    const r = await q1<any>(`SELECT a.*, pe.name AS person_name, pr.code AS property_code, pr.title AS property_title, u.name AS created_by_name FROM ad_authorizations a JOIN people pe ON pe.id=a.person_id LEFT JOIN properties pr ON pr.id=a.property_id LEFT JOIN users u ON u.id=a.created_by WHERE a.id=$1 AND a.org_id=$2`, [id, org]);
    if (!r) return notFound(reply);
    const files = await q<any>(`SELECT f.id,f.kind,f.filename,f.mime,f.size_bytes,f.sha256,f.has_signature_field,f.check_status,f.checked_at,f.created_at,u.name AS uploaded_by_name,cu.name AS checked_by_name
      FROM ad_authorization_files f LEFT JOIN users u ON u.id=f.uploaded_by LEFT JOIN users cu ON cu.id=f.checked_by WHERE f.auth_id=$1 AND f.org_id=$2 ORDER BY f.created_at`, [id, org]);
    const events = await q<any>(`SELECT e.action,e.detail,e.created_at,u.name AS user_name FROM ad_authorization_events e LEFT JOIN users u ON u.id=e.user_id WHERE e.auth_id=$1 AND e.org_id=$2 ORDER BY e.created_at DESC LIMIT 200`, [id, org]);
    const shares = await q<any>('SELECT id,expires_at,revoked_at,views,created_at FROM ad_authorization_shares WHERE auth_id=$1 AND org_id=$2 ORDER BY created_at DESC LIMIT 20', [id, org]);
    const replacedBy = await q1<any>('SELECT id, number FROM ad_authorizations WHERE replaces_id=$1 AND org_id=$2 ORDER BY created_at DESC LIMIT 1', [id, org]);
    const replaces = r.replaces_id ? await q1<any>('SELECT id, number FROM ad_authorizations WHERE id=$1 AND org_id=$2', [r.replaces_id, org]) : null;
    return { ...pub(r), data: r.data, errors: issueErrors(r.data), files, events, shares,
      replaced_by: replacedBy ? { id: replacedBy.id, number: numberOf(replacedBy.number) } : null, replaces: replaces ? { id: replaces.id, number: numberOf(replaces.number) } : null };
  });

  // Editar: só rascunho. Documento emitido não muda: gere uma nova versão.
  app.patch('/api/ad-auth/:id', { preHandler: perm }, async (req, reply) => {
    const id = idOf(req), org = req.user!.orgId;
    const b = z.object({ data: dataSchema.optional(), property_id: z.string().uuid().nullish() }).parse(req.body);
    const out = await tx(async (c) => {
      const cur = (await c.query('SELECT * FROM ad_authorizations WHERE id=$1 AND org_id=$2 FOR UPDATE', [id, org])).rows[0];
      if (!cur) return { code: 404, error: 'Autorização não encontrada.' };
      if (cur.status !== 'rascunho') return { code: 409, error: 'Esta autorização já foi emitida e não pode ser alterada. Use “Nova versão” para corrigir.' };
      if (b.property_id && !(await c.query('SELECT 1 FROM properties WHERE id=$1 AND org_id=$2', [b.property_id, org])).rowCount) return { code: 404, error: 'Imóvel não encontrado.' };
      const data = b.data ? cleanData(b.data) : cur.data;
      const changed = AD_FIELDS.map((f) => f.key).concat(['modalidades', 'exclusivo']).filter((k) => String(cur.data?.[k] ?? '') !== String(data[k] ?? ''));
      const prop = b.property_id === undefined ? cur.property_id : b.property_id;
      const row = (await c.query(`UPDATE ad_authorizations SET data=$3, property_id=$4, modalities=$5, exclusive=$6, valid_from=$7, valid_until=$8, updated_by=$9, updated_at=now() WHERE id=$1 AND org_id=$2 RETURNING *`,
        [id, org, JSON.stringify(data), prop, modalitiesOf(data), data.exclusivo === 'sim', data.inicio || null, data.termino || null, req.user!.id])).rows[0];
      if (changed.length || prop !== cur.property_id) await logEvent(c, org, id, 'editado', req.user!.id, { campos: changed.slice(0, 40), imovel: prop !== cur.property_id || undefined });
      return { code: 200, row };
    });
    if (out.code !== 200) return reply.code(out.code).send({ error: out.error });
    return { ...pub(out.row), data: out.row.data, errors: issueErrors(out.row.data) };
  });

  // Excluir: só rascunho que nunca foi emitido.
  app.delete('/api/ad-auth/:id', { preHandler: perm }, async (req, reply) => {
    const id = idOf(req), org = req.user!.orgId;
    const r = await load(org, id); if (!r) return notFound(reply);
    if (r.status !== 'rascunho') return reply.code(409).send({ error: 'Documento emitido não pode ser excluído. Você pode cancelá-lo; o histórico é mantido.' });
    await q('DELETE FROM ad_authorizations WHERE id=$1 AND org_id=$2 AND status=$3', [id, org, 'rascunho']);
    await audit(req, 'adauth.delete_draft', 'ad_authorization', id);
    return { ok: true };
  });

  // Prévia (HTML) do texto, a partir dos dados SALVOS.
  app.get('/api/ad-auth/:id/preview', { preHandler: perm }, async (req, reply) => {
    const r = await load(req.user!.orgId, idOf(req)); if (!r) return notFound(reply);
    return { html: contractHtml(r.data), errors: issueErrors(r.data) };
  });

  const pdfOpts = async (orgId: string, number: number, draft: boolean) => {
    const o = await q1<any>('SELECT name, public_name, brand FROM organizations WHERE id=$1', [orgId]);
    const brand = brandOf(o?.brand); const orgName = o?.public_name || o?.name || '';
    const a = await q1<any>(`SELECT storage_key FROM org_assets WHERE org_id=$1 AND kind='logo'`, [orgId]);
    const buf = a ? await storage().get(a.storage_key).catch(() => null) : null;
    const mime = buf ? sniffMime(buf) : null;
    return { number: numberOf(number), orgName, logoName: logoNameOf(brand, orgName), primary: brand.primary, secondary: brand.secondary, logo: buf && mime ? { data: buf, mime } : null, draft, generatedAt: nowBR() };
  };
  const sendPdf = (reply: any, pdf: Buffer, filename: string, inline: boolean) => reply
    .header('content-type', 'application/pdf').header('content-disposition', `${inline ? 'inline' : 'attachment'}; filename="${filename}"`)
    .header('cache-control', 'private, no-store').header('x-content-type-options', 'nosniff').header('x-robots-tag', 'noindex').send(pdf);

  // PDF de conferência do rascunho (marca d'água RASCUNHO; não fica guardado).
  app.get('/api/ad-auth/:id/draft.pdf', { preHandler: perm, ...rl(30, '1 minute') }, async (req, reply) => {
    const r = await load(req.user!.orgId, idOf(req)); if (!r) return notFound(reply);
    const pdf = await renderAdPdf(r.data, await pdfOpts(req.user!.orgId, r.number, true));
    return sendPdf(reply, pdf, pdfFilename(r.data, today(), '_RASCUNHO'), true);
  });

  // Emitir: valida, gera o PDF a partir dos dados salvos e guarda o arquivo (não muda mais).
  app.post('/api/ad-auth/:id/issue', { preHandler: perm, ...rl(20, '1 minute') }, async (req, reply) => {
    const id = idOf(req), org = req.user!.orgId;
    const r = await load(org, id); if (!r) return notFound(reply);
    if (r.status !== 'rascunho') return reply.code(409).send({ error: 'Esta autorização já foi emitida.' });
    const errors = issueErrors(r.data);
    if (errors.length) return reply.code(400).send({ error: 'Corrija os campos antes de emitir.', errors });
    const pdf = await renderAdPdf(r.data, await pdfOpts(org, r.number, false));
    const fid = crypto.randomUUID(), key = `${org}/${fid}`, filename = pdfFilename(r.data, today());
    await storage().put(key, pdf, 'application/pdf');
    try {
      const out = await tx(async (c) => {
        const cur = (await c.query('SELECT status FROM ad_authorizations WHERE id=$1 AND org_id=$2 FOR UPDATE', [id, org])).rows[0];
        if (!cur || cur.status !== 'rascunho') return null;
        await c.query(`INSERT INTO ad_authorization_files(id,org_id,auth_id,kind,filename,mime,size_bytes,sha256,storage_key,uploaded_by) VALUES ($1,$2,$3,'emitido',$4,'application/pdf',$5,$6,$7,$8)`,
          [fid, org, id, filename, pdf.length, crypto.createHash('sha256').update(pdf).digest('hex'), key, req.user!.id]);
        const row = (await c.query(`UPDATE ad_authorizations SET status='emitido', issued_at=now(), issued_by=$3, updated_by=$3, updated_at=now() WHERE id=$1 AND org_id=$2 RETURNING *`, [id, org, req.user!.id])).rows[0];
        await logEvent(c, org, id, 'emitido', req.user!.id, { arquivo: filename });
        return row;
      });
      if (!out) { await storage().del(key).catch(() => {}); return reply.code(409).send({ error: 'Esta autorização já foi emitida.' }); }
      await audit(req, 'adauth.issue', 'ad_authorization', id);
      return { ...pub(out), file_id: fid, filename };
    } catch (e) { await storage().del(key).catch(() => {}); throw e; }
  });

  // Registrar que o documento foi enviado ao cliente (o envio em si é feito pelo usuário: WhatsApp, e-mail, compartilhamento).
  app.post('/api/ad-auth/:id/sent', { preHandler: perm }, async (req, reply) => {
    const id = idOf(req), org = req.user!.orgId;
    const b = z.object({ via: z.enum(['whatsapp', 'email', 'compartilhamento', 'link', 'manual']) }).parse(req.body);
    const out = await tx(async (c) => {
      const cur = (await c.query('SELECT * FROM ad_authorizations WHERE id=$1 AND org_id=$2 FOR UPDATE', [id, org])).rows[0];
      if (!cur) return { code: 404, error: 'Autorização não encontrada.' };
      if (!['emitido', 'aguardando_assinatura'].includes(cur.status)) return { code: 409, error: cur.status === 'rascunho' ? 'Emita o PDF antes de enviar.' : 'Esta autorização não está aguardando assinatura.' };
      const row = (await c.query(`UPDATE ad_authorizations SET status='aguardando_assinatura', sent_at=now(), updated_at=now(), updated_by=$3 WHERE id=$1 AND org_id=$2 RETURNING *`, [id, org, req.user!.id])).rows[0];
      await logEvent(c, org, id, 'enviado', req.user!.id, { via: b.via });
      return { code: 200, row };
    });
    if (out.code !== 200) return reply.code(out.code).send({ error: out.error });
    return pub(out.row);
  });

  // Link temporário para o cliente baixar o PDF emitido (padrão 7 dias, máx. 30). O link completo aparece uma única vez.
  app.post('/api/ad-auth/:id/shares', { preHandler: perm }, async (req, reply) => {
    const id = idOf(req), org = req.user!.orgId;
    const b = z.object({ days: z.number().int().min(1).max(30).default(7) }).parse(req.body ?? {});
    const r = await load(org, id); if (!r) return notFound(reply);
    if (!['emitido', 'aguardando_assinatura'].includes(r.status)) return reply.code(409).send({ error: 'Só é possível compartilhar uma autorização emitida que aguarda assinatura.' });
    const token = newToken();
    const s = (await q<any>(`INSERT INTO ad_authorization_shares(org_id,auth_id,token_hash,expires_at,created_by) VALUES ($1,$2,$3, now() + ($4::int * interval '1 day'), $5) RETURNING id, expires_at`, [org, id, hashToken(token), b.days, req.user!.id]))[0];
    await logEvent(null, org, id, 'link_criado', req.user!.id, { dias: b.days });
    await audit(req, 'adauth.share', 'ad_authorization', id, { days: b.days });
    return reply.code(201).send({ id: s.id, expires_at: s.expires_at, url: `${config.publicOrigin.replace(/\/$/, '')}/a/${token}` });
  });
  app.delete('/api/ad-auth/:id/shares/:sid', { preHandler: perm }, async (req, reply) => {
    const id = idOf(req), sid = idOf(req, 'sid'), org = req.user!.orgId;
    const r = await q('UPDATE ad_authorization_shares SET revoked_at=now() WHERE id=$1 AND auth_id=$2 AND org_id=$3 AND revoked_at IS NULL RETURNING id', [sid, id, org]);
    if (!r.length) return reply.code(404).send({ error: 'Link não encontrado.' });
    await logEvent(null, org, id, 'link_revogado', req.user!.id);
    return { ok: true };
  });

  // Anexar o PDF assinado devolvido pelo cliente. Cada envio é guardado (nada é substituído).
  app.post('/api/ad-auth/:id/signed', { preHandler: perm, ...rl(20, '1 minute') }, async (req, reply) => {
    const id = idOf(req), org = req.user!.orgId;
    const r = await load(org, id); if (!r) return notFound(reply);
    if (!['emitido', 'aguardando_assinatura', 'assinado'].includes(r.status)) return reply.code(409).send({ error: r.status === 'rascunho' ? 'Emita a autorização antes de anexar o documento assinado.' : 'Autorização cancelada: não é possível anexar.' });
    const part = await req.file({ limits: { fileSize: MAX_SIGNED_BYTES } });
    if (!part) return reply.code(400).send({ error: 'Selecione o PDF assinado.' });
    let buf: Buffer;
    try { buf = await part.toBuffer(); } catch { return reply.code(413).send({ error: `Arquivo maior que ${MAX_SIGNED_BYTES / 1024 / 1024} MB.` }); }
    if (part.file.truncated || buf.length > MAX_SIGNED_BYTES) return reply.code(413).send({ error: `Arquivo maior que ${MAX_SIGNED_BYTES / 1024 / 1024} MB.` });
    if (sniffMime(buf) !== 'application/pdf' || !buf.subarray(Math.max(0, buf.length - 2048)).toString('latin1').includes('%%EOF')) return reply.code(415).send({ error: 'O arquivo precisa ser um PDF válido (o documento assinado baixado do gov.br).' });
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    const dup = await q1<any>(`SELECT filename FROM ad_authorization_files WHERE auth_id=$1 AND org_id=$2 AND sha256=$3`, [id, org, sha]);
    if (dup) return reply.code(409).send({ error: `Este mesmo arquivo já está anexado (${dup.filename}).` });
    const sig = hasSignatureField(buf);
    const fid = crypto.randomUUID(), key = `${org}/${fid}`;
    const orig = (part.filename || 'assinado.pdf').replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 120);
    const filename = /\.pdf$/i.test(orig) ? orig : `${orig}.pdf`;
    await storage().put(key, buf, 'application/pdf');
    try {
      const row = await tx(async (c) => {
        await c.query(`INSERT INTO ad_authorization_files(id,org_id,auth_id,kind,filename,mime,size_bytes,sha256,storage_key,has_signature_field,uploaded_by) VALUES ($1,$2,$3,'assinado',$4,'application/pdf',$5,$6,$7,$8,$9)`,
          [fid, org, id, filename, buf.length, sha, key, sig, req.user!.id]);
        const row = (await c.query(`UPDATE ad_authorizations SET status='assinado', signed_received_at=COALESCE(signed_received_at, now()), updated_at=now(), updated_by=$3 WHERE id=$1 AND org_id=$2 RETURNING *`, [id, org, req.user!.id])).rows[0];
        await c.query('UPDATE ad_authorization_shares SET revoked_at=now() WHERE auth_id=$1 AND revoked_at IS NULL', [id]);
        await logEvent(c, org, id, 'assinado_anexado', req.user!.id, { arquivo: filename, assinatura_embutida: sig, verificacao: 'pendente' });
        return row;
      });
      await audit(req, 'adauth.signed_upload', 'ad_authorization', id, { file: fid });
      return reply.code(201).send({ ...pub(row), file_id: fid, has_signature_field: sig, check_status: 'nao_verificada' });
    } catch (e) { await storage().del(key).catch(() => {}); throw e; }
  });

  // O usuário registra que conferiu a assinatura no validador oficial (ITI). Fica registrado quem e quando — o sistema não valida.
  app.post('/api/ad-auth/:id/files/:fid/checked', { preHandler: perm }, async (req, reply) => {
    const id = idOf(req), fid = idOf(req, 'fid'), org = req.user!.orgId;
    z.object({ confirm: z.literal(true, { message: 'Confirme que conferiu no validador oficial.' }) }).parse(req.body);
    const r = await q<any>(`UPDATE ad_authorization_files SET check_status='conferida_manual', checked_by=$4, checked_at=now() WHERE id=$1 AND auth_id=$2 AND org_id=$3 AND kind='assinado' RETURNING filename`, [fid, id, org, req.user!.id]);
    if (!r.length) return reply.code(404).send({ error: 'Arquivo não encontrado.' });
    await logEvent(null, org, id, 'assinatura_conferida_manual', req.user!.id, { arquivo: r[0].filename, onde: ITI_VALIDATE_URL });
    return { ok: true };
  });

  app.get('/api/ad-auth/:id/files/:fid', { preHandler: perm }, async (req, reply) => {
    const id = idOf(req), fid = idOf(req, 'fid'), org = req.user!.orgId;
    const f = await q1<any>('SELECT * FROM ad_authorization_files WHERE id=$1 AND auth_id=$2 AND org_id=$3', [fid, id, org]);
    if (!f) return reply.code(404).send({ error: 'Arquivo não encontrado.' });
    const data = await storage().get(f.storage_key);
    await audit(req, 'adauth.download', 'ad_authorization', id, { file: fid });
    const inline = (req.query as any)?.inline === '1';
    return reply.header('content-type', 'application/pdf').header('content-disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.filename)}`)
      .header('cache-control', 'private, no-store').header('x-content-type-options', 'nosniff').send(data);
  });

  app.post('/api/ad-auth/:id/cancel', { preHandler: perm }, async (req, reply) => {
    const id = idOf(req), org = req.user!.orgId;
    const b = z.object({ reason: z.string().trim().min(3, 'Informe o motivo do cancelamento.').max(500) }).parse(req.body);
    const out = await tx(async (c) => {
      const cur = (await c.query('SELECT * FROM ad_authorizations WHERE id=$1 AND org_id=$2 FOR UPDATE', [id, org])).rows[0];
      if (!cur) return { code: 404, error: 'Autorização não encontrada.' };
      if (cur.status === 'cancelado') return { code: 409, error: 'Esta autorização já está cancelada.' };
      if (cur.status === 'rascunho') return { code: 409, error: 'Rascunho não precisa ser cancelado: exclua-o.' };
      const row = (await c.query(`UPDATE ad_authorizations SET status='cancelado', cancelled_at=now(), cancel_reason=$3, updated_at=now(), updated_by=$4 WHERE id=$1 AND org_id=$2 RETURNING *`, [id, org, b.reason, req.user!.id])).rows[0];
      await c.query('UPDATE ad_authorization_shares SET revoked_at=now() WHERE auth_id=$1 AND revoked_at IS NULL', [id]);
      await logEvent(c, org, id, 'cancelado', req.user!.id, { motivo: b.reason, status_anterior: cur.status });
      return { code: 200, row };
    });
    if (out.code !== 200) return reply.code(out.code).send({ error: out.error });
    await audit(req, 'adauth.cancel', 'ad_authorization', id);
    return pub(out.row);
  });

  // Nova versão: copia os dados para um novo rascunho (o documento emitido continua como está).
  app.post('/api/ad-auth/:id/new-version', { preHandler: perm }, async (req, reply) => {
    const id = idOf(req), org = req.user!.orgId;
    const r = await load(org, id); if (!r) return notFound(reply);
    if (r.status === 'rascunho') return reply.code(409).send({ error: 'Este documento ainda é rascunho: edite-o diretamente.' });
    const row = await tx(async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`adauth:${org}`]);
      const n = (await c.query('SELECT COALESCE(max(number),0)+1 AS n FROM ad_authorizations WHERE org_id=$1', [org])).rows[0].n;
      const data = { ...r.data, local_data: today() };
      const nr = (await c.query(`INSERT INTO ad_authorizations(org_id,number,person_id,property_id,data,modalities,exclusive,valid_from,valid_until,replaces_id,created_by,updated_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11) RETURNING *`,
        [org, n, r.person_id, r.property_id, JSON.stringify(data), r.modalities, r.exclusive, r.valid_from, r.valid_until, id, req.user!.id])).rows[0];
      await logEvent(c, org, nr.id, 'criado', req.user!.id, { nova_versao_de: numberOf(r.number) });
      await logEvent(c, org, id, 'nova_versao_criada', req.user!.id, { nova: numberOf(n) });
      return nr;
    });
    await audit(req, 'adauth.new_version', 'ad_authorization', row.id, { from: id });
    return reply.code(201).send(pub(row));
  });

  // ---------- página do cliente (link temporário): instruções + PDF emitido ----------
  const shareOf = async (token: string) => token.length < 20 || token.length > 100 ? null : q1<any>(`SELECT s.id, s.auth_id, s.org_id, s.expires_at, a.number, a.data, a.status, o.name AS org, o.public_name,
      (SELECT f.id FROM ad_authorization_files f WHERE f.auth_id=a.id AND f.kind='emitido' ORDER BY f.created_at DESC LIMIT 1) AS file_id
    FROM ad_authorization_shares s JOIN ad_authorizations a ON a.id=s.auth_id JOIN organizations o ON o.id=s.org_id
    WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at > now() AND a.status IN ('emitido','aguardando_assinatura')`, [hashToken(token)]);
  const gone = (reply: any) => reply.code(404).header('cache-control', 'no-store').header('x-robots-tag', 'noindex').type('text/html; charset=utf-8')
    .send('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Link indisponível</title><p style="font:16px system-ui;padding:2rem">Este link expirou ou foi cancelado. Peça um novo ao seu corretor.</p>');

  app.get('/a/:token', rl(60, '1 minute'), async (req, reply) => {
    const token = String((req.params as any).token ?? ''); const s = await shareOf(token);
    if (!s || !s.file_id) return gone(reply);
    if (!/bot|crawl|spider|preview|facebookexternalhit|whatsapp|slack|telegram/i.test(String(req.headers['user-agent'] ?? ''))) await q('UPDATE ad_authorization_shares SET views=views+1 WHERE id=$1', [s.id]);
    const from = s.public_name || s.org, until = new Date(s.expires_at).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Autorização de publicidade — ${esc(from)}</title>
<style>body{font:16px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0;background:#f3f4f6;color:#111827}main{max-width:620px;margin:0 auto;padding:20px 16px 40px}.c{background:#fff;border-radius:16px;padding:20px;box-shadow:0 1px 4px #0001;margin-top:14px}h1{font-size:1.3rem;margin:0 0 4px}ol{padding-left:1.2rem}li{margin:.45rem 0}.b{display:block;text-align:center;padding:14px;border-radius:12px;font-weight:700;text-decoration:none;margin-top:10px}.p{background:#0f766e;color:#fff}.s{background:#fff;color:#0f766e;border:2px solid #0f766e}.m{color:#6b7280;font-size:.9rem}</style></head>
<body><main><div class="c"><h1>Autorização de publicidade de imóvel</h1><p class="m">${esc(from)} · ${esc(numberOf(s.number))} · link válido até ${esc(until)}</p>
<a class="b p" href="/a/${esc(token)}/pdf" download>1. Baixar o documento (PDF)</a><a class="b s" href="${GOVBR_SIGN_URL}" target="_blank" rel="noopener noreferrer">2. Abrir a assinatura eletrônica do gov.br</a></div>
<div class="c"><b>Como assinar</b><ol><li>Baixe o documento em PDF (botão 1).</li><li>Acesse o serviço oficial de assinatura eletrônica do gov.br (botão 2) e entre com a sua conta gov.br.</li><li>Envie o PDF e faça a assinatura eletrônica.</li><li>Baixe o documento assinado.</li><li>Envie o PDF assinado de volta para ${esc(from)} (WhatsApp ou e-mail).</li></ol>
<p class="m">A assinatura é feita no site oficial do governo. Este link não pede senha nem dados do gov.br.</p></div></main></body></html>`;
    return reply.header('cache-control', 'no-store').header('x-robots-tag', 'noindex, nofollow').header('referrer-policy', 'no-referrer').type('text/html; charset=utf-8').send(html);
  });
  app.get('/a/:token/pdf', rl(30, '1 minute'), async (req, reply) => {
    const s = await shareOf(String((req.params as any).token ?? ''));
    if (!s || !s.file_id) return gone(reply);
    const f = await q1<any>('SELECT * FROM ad_authorization_files WHERE id=$1', [s.file_id]);
    const data = await storage().get(f.storage_key);
    await logEvent(null, s.org_id, s.auth_id, 'pdf_baixado_pelo_link', null);
    return reply.header('content-type', 'application/pdf').header('content-disposition', `attachment; filename="${f.filename}"`).header('cache-control', 'no-store')
      .header('x-robots-tag', 'noindex').header('referrer-policy', 'no-referrer').header('x-content-type-options', 'nosniff').send(data);
  });
}
