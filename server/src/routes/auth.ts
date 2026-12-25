import type { FastifyInstance, FastifyRequest } from '../http/mini.js';
import { sendMail } from '../lib/mailer.js';
import { lockedFor, recordFail, recordSuccess } from '../lib/lockout.js';
import { mfaEnabled, checkSecondFactor } from '../lib/mfa.js';
import { limitProblem } from '../lib/plans.js';
import { z } from 'zod';
import { effectiveTheme } from '../lib/appTheme.js';
import { q, q1, tx } from '../db/pool.js';
import {
  audit, COOKIE, createSession, hashPassword, hashToken, newToken, passwordProblem,
  requireAuth, requirePerm, verifyPassword, burnPasswordCheck, canVerifyPassword, needsRehash,
} from '../lib/auth.js';
import { config } from '../lib/config.js';
import { ROLE_PERMISSIONS } from '../lib/permissions.js';
import { storage } from '../lib/storage.js';
import { TERMS_REQUIRED_MESSAGE, TERMS_VERSION } from '../lib/legal.js';

export const DEFAULT_STAGES = [
  ['novo_contato', 'Novo contato', 'aberta'],
  ['qualificacao', 'Qualificação', 'aberta'],
  ['imoveis_apresentados', 'Imóveis apresentados', 'aberta'],
  ['visita_agendada', 'Visita agendada', 'aberta'],
  ['visita_realizada', 'Visita realizada', 'aberta'],
  ['proposta', 'Proposta', 'aberta'],
  ['negociacao', 'Negociação', 'aberta'],
  ['fechado', 'Fechado', 'ganha'],
  ['perdido', 'Perdido', 'perdida'],
] as const;

// Limite de requisições por rota (desligável apenas nos testes automatizados)
const rl = (max: number, timeWindow: string) => ({ config: { rateLimit: (process.env.RATE_LIMIT_DISABLED === 'true' ? false : { max, timeWindow }) as false | { max: number; timeWindow: string } } });

const slugify = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const emailSchema = z.string().trim().toLowerCase().email('Informe um e-mail válido.');
// Aceite obrigatório dos Termos de Uso e da Política de Privacidade (checkbox no cadastro e no convite).
const acceptSchema = z.literal(true, { message: TERMS_REQUIRED_MESSAGE });
const passSchema = z.string().superRefine((p, ctx) => {
  const m = passwordProblem(p);
  if (m) ctx.addIssue({ code: 'custom', message: m });
});

// Avisa o titular por e-mail quando a senha muda (se não foi ele, precisa agir rápido). Falha de envio nunca derruba a operação.
async function notifyPasswordChanged(userId: string, how: string) {
  try {
    const u = await q1<{ email: string }>('SELECT email FROM users WHERE id=$1', [userId]);
    if (!u) return;
    await sendMail({ to: u.email, subject: 'Sua senha foi alterada', text: `Sua senha do ${config.appName ?? 'ImobFlow'} foi ${how} em ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.\n\nSe foi você, não precisa fazer nada.\nSe NÃO foi você, redefina a senha agora em ${config.publicOrigin}/esqueci-senha e avise o administrador da sua imobiliária.` });
  } catch { /* melhor esforço */ }
}

async function notifyNewLogin(email: string, req: FastifyRequest) {
  try {
    await sendMail({ to: email, subject: 'Novo acesso à sua conta', text: `Houve um acesso à sua conta do ${config.appName} em ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} a partir de um endereço que não usávamos antes (IP ${req.ip}).\n\nSe foi você, ignore. Se NÃO foi, troque a senha agora e encerre as sessões em Minha conta > Segurança: ${config.publicOrigin}/conta` });
  } catch { /* melhor esforço */ }
}

export async function authRoutes(app: FastifyInstance) {
  // Criar imobiliária + administrador
  app.post('/api/auth/register', rl(10, '1 hour'), async (req, reply) => {
    const body = z
      .object({ orgName: z.string().trim().min(2, 'Informe o nome da imobiliária.'), name: z.string().trim().min(2), email: emailSchema, password: passSchema, ref: z.string().max(80).optional(), acceptTerms: acceptSchema })
      .parse(req.body);
    if (await q1('SELECT 1 FROM users WHERE email=$1', [body.email])) {
      return reply.code(409).send({ error: 'Este e-mail já está cadastrado.' });
    }
    const result = await tx(async (c) => {
      let slug = slugify(body.orgName) || 'imobiliaria';
      const exists = await c.query('SELECT 1 FROM organizations WHERE slug=$1', [slug]);
      if (exists.rowCount) slug += '-' + Math.random().toString(36).slice(2, 6);
      const org = (await c.query('INSERT INTO organizations(name,slug,referred_by_org) VALUES ($1,$2,(SELECT id FROM organizations WHERE slug=$3)) RETURNING id', [body.orgName, slug, body.ref ?? null])).rows[0];
      const user = (
        await c.query('INSERT INTO users(org_id,email,name,password_hash,role,terms_accepted_at,terms_version) VALUES ($1,$2,$3,$4,$5,now(),$6) RETURNING id', [
          org.id, body.email, body.name, await hashPassword(body.password), 'admin', TERMS_VERSION,
        ])
      ).rows[0];
      for (let i = 0; i < DEFAULT_STAGES.length; i++) {
        const [key, label, kind] = DEFAULT_STAGES[i];
        await c.query('INSERT INTO pipeline_stages(org_id,key,label,position,kind) VALUES ($1,$2,$3,$4,$5)', [org.id, key, label, i, kind]);
      }
      return { orgId: org.id, userId: user.id };
    });
    await createSession(result.userId, reply, req);
    req.user = { id: result.userId, orgId: result.orgId, email: body.email, name: body.name, role: 'admin' };
    await audit(req, 'org.create', 'organization', result.orgId);
    return reply.code(201).send({ ok: true });
  });

  app.post('/api/auth/login', rl(10, '15 minutes'), async (req, reply) => {
    const body = z.object({ email: emailSchema, password: z.string().min(1), code: z.string().max(40).optional() }).parse(req.body);
    const wait = await lockedFor(body.email, req.ip);
    if (wait > 0) return reply.code(429).header('retry-after', String(wait)).send({ error: `Muitas tentativas. Tente de novo em ${Math.ceil(wait / 60)} min.` });
    const fail = async () => { await recordFail(body.email, req.ip); return reply.code(401).send({ error: 'E-mail ou senha incorretos.' }); };
    const u = await q1('SELECT id, org_id, password_hash, active FROM users WHERE email=$1', [body.email]);
    // mensagem genérica: não revela se o e-mail existe (e o tempo de resposta também não: conferência falsa)
    if (!u || !u.active) { await burnPasswordCheck(body.password); return fail(); }
    if (!(await canVerifyPassword(u.password_hash))) {
      // Conta criada antes da mudança para o Cloudflare (senha argon2): sem isto, a pessoa via só "senha incorreta" para sempre.
      return reply.code(409).send({ error: 'Esta conta foi criada antes da mudança de servidor e precisa de uma nova senha. Peça ao responsável pelo sistema para redefini-la.', code: 'senha_legada' });
    }
    if (!(await verifyPassword(u.password_hash, body.password))) return fail();
    if (await mfaEnabled(u.id)) {
      if (!body.code) return reply.code(401).send({ error: 'Informe o código de verificação em duas etapas.', code: 'mfa_required' });
      if (!(await checkSecondFactor(u.id, body.code))) { await recordFail(body.email, req.ip); return reply.code(401).send({ error: 'Código de verificação inválido.', code: 'mfa_required' }); }
    }
    await recordSuccess(body.email, req.ip);
    if (needsRehash(u.password_hash)) await q('UPDATE users SET password_hash=$2 WHERE id=$1', [u.id, await hashPassword(body.password)]);
    // Novo acesso: nenhum login anterior deste IP nos últimos 90 dias (e já houve algum login antes) -> avisa o titular.
    const known = await q1(`SELECT COUNT(*) FILTER (WHERE ip=$2) AS same, COUNT(*) AS total FROM audit_log WHERE user_id=$1 AND action='auth.login' AND created_at > now() - interval '90 days'`, [u.id, req.ip]);
    await createSession(u.id, reply, req);
    req.user = { id: u.id, orgId: u.org_id, email: body.email, name: '', role: 'consulta' };
    await audit(req, 'auth.login', 'user', u.id);
    if (Number(known?.total) > 0 && Number(known?.same) === 0) void notifyNewLogin(body.email, req);
    return { ok: true };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    const t = req.cookies?.[COOKIE];
    if (t) await q('DELETE FROM sessions WHERE token_hash=$1', [hashToken(t)]);
    reply.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/api/auth/me', { preHandler: requireAuth }, async (req) => {
    const o = await q1<any>('SELECT id,name,slug,plan,settings,app_theme,site,brand FROM organizations WHERE id=$1', [req.user!.orgId]);
    const { app_theme, site, brand, ...org } = o;
    const t = await q1<any>('SELECT terms_accepted_at, terms_version FROM users WHERE id=$1', [req.user!.id]);
    const terms = { accepted_at: t?.terms_accepted_at ?? null, version: t?.terms_version ?? null, current: TERMS_VERSION };
    return { user: req.user, org, permissions: ROLE_PERMISSIONS[req.user!.role], appName: config.appName, theme: effectiveTheme(o), terms };
  });

  // Aceite (ou novo aceite) dos Termos e da Política pela própria pessoa logada — contas criadas antes do checkbox ou após mudança de versão.
  app.post('/api/auth/accept-terms', { preHandler: requireAuth, ...rl(20, '15 minutes') }, async (req) => {
    z.object({ acceptTerms: acceptSchema }).parse(req.body);
    await q('UPDATE users SET terms_accepted_at=now(), terms_version=$2 WHERE id=$1', [req.user!.id, TERMS_VERSION]);
    await audit(req, 'auth.terms.accept', 'user', req.user!.id, { version: TERMS_VERSION });
    return { ok: true, version: TERMS_VERSION };
  });

  // Recuperação de senha. Sem serviço de e-mail integrado, o link só é devolvido em modo desenvolvimento.
  app.post('/api/auth/forgot', rl(5, '15 minutes'), async (req) => {
    const { email } = z.object({ email: emailSchema }).parse(req.body);
    const u = await q1('SELECT id FROM users WHERE email=$1 AND active', [email]);
    const out: Record<string, unknown> = { ok: true, message: 'Se o e-mail existir, enviaremos as instruções.' };
    if (u) {
      const token = newToken();
      await q('INSERT INTO password_resets(token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval \'1 hour\')', [hashToken(token), u.id]);
      await sendMail({ to: email, subject: 'Redefinir sua senha', text: `Use este link em até 1 hora para criar uma nova senha:\n${config.publicOrigin}/redefinir/${token}\n\nSe não foi você, ignore este e-mail.` });
      if (config.devExposeTokens) out.devToken = token; // MODO DESENVOLVIMENTO
    }
    return out;
  });

  app.post('/api/auth/reset', rl(10, '15 minutes'), async (req, reply) => {
    const body = z.object({ token: z.string().min(10), password: passSchema }).parse(req.body);
    const r = await q1('SELECT user_id FROM password_resets WHERE token_hash=$1 AND used_at IS NULL AND expires_at>now()', [hashToken(body.token)]);
    if (!r) return reply.code(400).send({ error: 'Link inválido ou expirado.' });
    await tx(async (c) => {
      await c.query('UPDATE users SET password_hash=$1, updated_at=now() WHERE id=$2', [await hashPassword(body.password), r.user_id]);
      await c.query('UPDATE password_resets SET used_at=now() WHERE token_hash=$1', [hashToken(body.token)]);
      await c.query('DELETE FROM sessions WHERE user_id=$1', [r.user_id]); // encerra sessões antigas
    });
    await notifyPasswordChanged(r.user_id, 'redefinida pelo link de recuperação');
    return { ok: true };
  });

  // ---- Trocar a própria senha (logado) ----
  // Pede a senha atual; encerra as OUTRAS sessões (outros aparelhos) e mantém esta.
  app.post('/api/auth/password', { preHandler: requireAuth, ...rl(5, '15 minutes') }, async (req, reply) => {
    const body = z.object({ current: z.string().min(1, 'Informe a senha atual.'), password: z.string() }).parse(req.body);
    const problem = passwordProblem(body.password);
    if (problem) return reply.code(400).send({ error: problem });
    if (body.password === body.current) return reply.code(400).send({ error: 'A nova senha precisa ser diferente da atual.' });
    const me = await q1<any>('SELECT id, password_hash FROM users WHERE id=$1', [req.user!.id]);
    if (!me || !(await verifyPassword(me.password_hash, body.current))) return reply.code(400).send({ error: 'Senha atual incorreta.' });
    await q('UPDATE users SET password_hash=$2 WHERE id=$1', [me.id, await hashPassword(body.password)]);
    await q('DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2', [me.id, hashToken(req.cookies[COOKIE] ?? '')]);
    await audit(req, 'auth.password.change', 'user', me.id);
    await notifyPasswordChanged(me.id, 'alterada na sua conta');
    return { ok: true };
  });

  // ---- Excluir a própria conta ----
  // Admin: apaga a imobiliária inteira e todos os dados (irreversível). Demais papéis: desativa e anonimiza só a própria conta.
  app.post('/api/auth/account/delete', { preHandler: requireAuth, ...rl(5, '15 minutes') }, async (req, reply) => {
    const body = z.object({ password: z.string().min(1, 'Informe sua senha.'), confirm: z.string() }).parse(req.body);
    if (body.confirm.trim().toUpperCase() !== 'EXCLUIR') return reply.code(400).send({ error: 'Digite EXCLUIR para confirmar.' });
    const me = await q1<any>('SELECT id, org_id, role, password_hash FROM users WHERE id=$1', [req.user!.id]);
    if (!me || !(await verifyPassword(me.password_hash, body.password))) return reply.code(400).send({ error: 'Senha incorreta.' });
    if (me.role === 'admin') {
      const keys = (await q<any>(
        `SELECT storage_key FROM files WHERE org_id=$1 UNION ALL SELECT storage_key FROM site_images WHERE org_id=$1 UNION ALL SELECT storage_key FROM org_assets WHERE org_id=$1`, [me.org_id])).map((r) => r.storage_key as string);
      await tx(async (c) => {
        await c.query('UPDATE organizations SET referred_by_org=NULL WHERE referred_by_org=$1', [me.org_id]);
        await c.query('DELETE FROM organizations WHERE id=$1', [me.org_id]); // apaga em cascata usuários, pessoas, imóveis, funil, arquivos…
      });
      for (const k of keys) await storage().del(k).catch((e) => req.log.warn({ err: String(e) }, 'falha ao apagar arquivo ao excluir conta'));
      // a organização não existe mais: registra sem org_id (FK) e sem dados pessoais
      await q(`INSERT INTO audit_log(org_id,user_id,action,entity,detail,ip) VALUES (NULL,NULL,'org.delete','organization',$1,$2)`, [JSON.stringify({ users_org: 'removida' }), req.ip]);
    } else {
      await tx(async (c) => {
        await c.query(`UPDATE users SET email=$2, name='Usuário excluído', password_hash=$3, active=false, calendar_token_hash=NULL, card_profile='{}'::jsonb, updated_at=now() WHERE id=$1`,
          [me.id, `excluido-${me.id}@excluido.invalid`, await hashPassword(newToken() + 'aA1')]);
        await c.query('DELETE FROM sessions WHERE user_id=$1', [me.id]);
        await c.query('DELETE FROM password_resets WHERE user_id=$1', [me.id]);
      });
      await audit(req, 'user.delete_self', 'user', me.id);
    }
    reply.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  });

  // ---- Usuários e convites ----
  app.get('/api/users', { preHandler: requireAuth }, async (req) => {
    return q('SELECT id,name,email,role,active,created_at FROM users WHERE org_id=$1 ORDER BY name', [req.user!.orgId]);
  });

  app.patch('/api/users/:id', { preHandler: requirePerm('users.manage') }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = z.object({ role: z.enum(['gestor', 'corretor', 'assistente', 'consulta']).optional(), active: z.boolean().optional() }).parse(req.body);
    const target = await q1('SELECT id, role FROM users WHERE id=$1 AND org_id=$2', [id, req.user!.orgId]);
    if (!target) return reply.code(404).send({ error: 'Usuário não encontrado.' });
    if (target.role === 'admin') return reply.code(400).send({ error: 'O administrador não pode ser alterado aqui.' });
    await q('UPDATE users SET role=coalesce($1,role), active=coalesce($2,active), updated_at=now() WHERE id=$3', [body.role ?? null, body.active ?? null, id]);
    if (body.active === false) await q('DELETE FROM sessions WHERE user_id=$1', [id]);
    await audit(req, 'user.update', 'user', id, body);
    return { ok: true };
  });

  app.post('/api/invites', { preHandler: requirePerm('users.manage') }, async (req, reply) => {
    const body = z
      .object({ email: emailSchema, role: z.enum(['gestor', 'corretor', 'assistente', 'consulta']), days: z.number().int().min(1).max(30).default(7) })
      .parse(req.body);
    if (await q1('SELECT 1 FROM users WHERE email=$1', [body.email])) return reply.code(409).send({ error: 'Este e-mail já tem conta.' });
    const lim = await limitProblem(req.user!.orgId, 'users');
    if (lim) return reply.code(402).send({ error: lim, code: 'PLAN_LIMIT' });
    const token = newToken();
    const inv = await q1(
      `INSERT INTO invites(org_id,email,role,token_hash,expires_at,created_by) VALUES ($1,$2,$3,$4, now() + ($5 || ' days')::interval, $6) RETURNING id, expires_at`,
      [req.user!.orgId, body.email, body.role, hashToken(token), String(body.days), req.user!.id],
    );
    await audit(req, 'invite.create', 'invite', inv.id, { role: body.role });
    const link = `${config.publicOrigin}/convite/${token}`;
    const org = await q1<any>('SELECT name FROM organizations WHERE id=$1', [req.user!.orgId]);
    const emailed = await sendMail({ to: body.email, subject: `Convite para ${org?.name ?? 'a equipe'}`, text: `Você foi convidado(a) para ${org?.name ?? 'uma imobiliária'} como ${body.role}.\nAceite em até ${body.days} dia(s):\n${link}` });
    // O link continua visível para o administrador (útil se o e-mail estiver desligado ou cair no spam).
    return reply.code(201).send({ id: inv.id, expires_at: inv.expires_at, link, emailed });
  });

  app.get('/api/invites', { preHandler: requirePerm('users.manage') }, async (req) =>
    q(`SELECT id,email,role,expires_at,accepted_at,revoked_at,created_at FROM invites WHERE org_id=$1 ORDER BY created_at DESC`, [req.user!.orgId]),
  );

  app.delete('/api/invites/:id', { preHandler: requirePerm('users.manage') }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const r = await q('UPDATE invites SET revoked_at=now() WHERE id=$1 AND org_id=$2 AND accepted_at IS NULL RETURNING id', [id, req.user!.orgId]);
    if (!r.length) return reply.code(404).send({ error: 'Convite não encontrado.' });
    await audit(req, 'invite.revoke', 'invite', id);
    return { ok: true };
  });

  app.get('/api/invites/preview/:token', rl(30, '15 minutes'), async (req, reply) => {
    const { token } = req.params as { token: string };
    const inv = await q1(
      `SELECT i.email, i.role, o.name AS org_name FROM invites i JOIN organizations o ON o.id=i.org_id
        WHERE i.token_hash=$1 AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at>now()`,
      [hashToken(token)],
    );
    if (!inv) return reply.code(404).send({ error: 'Convite inválido, expirado ou revogado.' });
    return inv;
  });

  app.post('/api/invites/accept', rl(10, '1 hour'), async (req, reply) => {
    const body = z.object({ token: z.string().min(10), name: z.string().trim().min(2), password: passSchema, acceptTerms: acceptSchema }).parse(req.body);
    const inv = await q1(
      `SELECT id, org_id, email, role FROM invites WHERE token_hash=$1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>now()`,
      [hashToken(body.token)],
    );
    if (!inv) return reply.code(400).send({ error: 'Convite inválido, expirado ou revogado.' });
    if (await q1('SELECT 1 FROM users WHERE email=$1', [inv.email])) return reply.code(409).send({ error: 'Este e-mail já tem conta.' });
    const user = await tx(async (c) => {
      const u = (
        await c.query('INSERT INTO users(org_id,email,name,password_hash,role,terms_accepted_at,terms_version) VALUES ($1,$2,$3,$4,$5,now(),$6) RETURNING id', [
          inv.org_id, inv.email, body.name, await hashPassword(body.password), inv.role, TERMS_VERSION,
        ])
      ).rows[0];
      await c.query('UPDATE invites SET accepted_at=now() WHERE id=$1', [inv.id]);
      return u;
    });
    await createSession(user.id, reply, req);
    return reply.code(201).send({ ok: true });
  });
}
