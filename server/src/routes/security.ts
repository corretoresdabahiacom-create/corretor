import type { FastifyInstance } from '../http/mini.js';
import { z } from 'zod';
import { q, q1 } from '../db/pool.js';
import { audit, COOKIE, hashToken, requireAuth, verifyPassword } from '../lib/auth.js';
import { checkSecondFactor, encSecret, mfaEnabled, newRecoveryCodes, newSecret, otpauthUri, decSecret, verifyTotp } from '../lib/mfa.js';
import { config } from '../lib/config.js';
import { sendMail } from '../lib/mailer.js';

const rl = (max: number, timeWindow: string) => ({ config: { rateLimit: (process.env.RATE_LIMIT_DISABLED === 'true' ? false : { max, timeWindow }) as false | { max: number; timeWindow: string } } });
const tell = (userId: string, subject: string, text: string) =>
  q1<{ email: string }>('SELECT email FROM users WHERE id=$1', [userId]).then((u) => u && sendMail({ to: u.email, subject, text })).catch(() => {});

export async function securityRoutes(app: FastifyInstance) {
  app.get('/api/auth/mfa', { preHandler: requireAuth }, async (req) => ({
    enabled: await mfaEnabled(req.user!.id),
    required: req.user!.role === 'admin', // administradores devem ativar (aviso na tela; não bloqueia o acesso)
  }));

  // 1) gera o segredo (ainda inativo) e devolve o endereço para o app autenticador
  app.post('/api/auth/mfa/setup', { preHandler: requireAuth, ...rl(10, '15 minutes') }, async (req, reply) => {
    if (await mfaEnabled(req.user!.id)) return reply.code(409).send({ error: 'A verificação em duas etapas já está ativa.' });
    const secret = newSecret();
    await q(`INSERT INTO user_mfa(user_id,secret_enc) VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET secret_enc=$2, enabled_at=NULL, created_at=now()`, [req.user!.id, encSecret(secret)]);
    return { secret, otpauth: otpauthUri(req.user!.email, secret) };
  });

  // 2) confirma com um código do app; devolve os códigos de recuperação (aparecem UMA vez)
  app.post('/api/auth/mfa/enable', { preHandler: requireAuth, ...rl(10, '15 minutes') }, async (req, reply) => {
    const { code } = z.object({ code: z.string().max(20) }).parse(req.body);
    const m = await q1<{ secret_enc: string }>('SELECT secret_enc FROM user_mfa WHERE user_id=$1 AND enabled_at IS NULL', [req.user!.id]);
    if (!m || !verifyTotp(decSecret(m.secret_enc), code)) return reply.code(400).send({ error: 'Código inválido. Confira a hora do celular e tente de novo.' });
    await q('UPDATE user_mfa SET enabled_at=now() WHERE user_id=$1', [req.user!.id]);
    const recovery = await newRecoveryCodes(req.user!.id);
    await audit(req, 'auth.mfa.enable', 'user', req.user!.id);
    void tell(req.user!.id, 'Verificação em duas etapas ativada', `A verificação em duas etapas foi ativada na sua conta do ${config.appName}. Se não foi você, troque a senha agora: ${config.publicOrigin}/esqueci-senha`);
    return { ok: true, recovery };
  });

  app.post('/api/auth/mfa/disable', { preHandler: requireAuth, ...rl(5, '15 minutes') }, async (req, reply) => {
    const b = z.object({ password: z.string().min(1), code: z.string().min(1).max(40) }).parse(req.body);
    const me = await q1<any>('SELECT password_hash FROM users WHERE id=$1', [req.user!.id]);
    if (!me || !(await verifyPassword(me.password_hash, b.password)) || !(await checkSecondFactor(req.user!.id, b.code))) return reply.code(400).send({ error: 'Senha ou código incorretos.' });
    await q('DELETE FROM user_mfa WHERE user_id=$1', [req.user!.id]);
    await q('DELETE FROM mfa_recovery WHERE user_id=$1', [req.user!.id]);
    await audit(req, 'auth.mfa.disable', 'user', req.user!.id);
    void tell(req.user!.id, 'Verificação em duas etapas desativada', `A verificação em duas etapas foi DESATIVADA na sua conta do ${config.appName}. Se não foi você, troque a senha agora: ${config.publicOrigin}/esqueci-senha`);
    return { ok: true };
  });

  // ---- sessões / aparelhos ----
  app.get('/api/auth/sessions', { preHandler: requireAuth }, async (req) => {
    const cur = hashToken(req.cookies?.[COOKIE] ?? '');
    const rows = await q<any>('SELECT token_hash, ip, user_agent, created_at, last_seen_at FROM sessions WHERE user_id=$1 AND expires_at>now() ORDER BY last_seen_at DESC', [req.user!.id]);
    return rows.map((r) => ({ id: r.token_hash.slice(0, 16), current: r.token_hash === cur, ip: r.ip, device: String(r.user_agent ?? '').slice(0, 120), created_at: r.created_at, last_seen_at: r.last_seen_at }));
  });

  app.delete('/api/auth/sessions/:id', { preHandler: requireAuth }, async (req, reply) => {
    const id = z.string().regex(/^[a-f0-9]{16}$/).parse((req.params as any).id);
    const r = await q(`DELETE FROM sessions WHERE user_id=$1 AND left(token_hash,16)=$2 AND token_hash<>$3 RETURNING 1`, [req.user!.id, id, hashToken(req.cookies?.[COOKIE] ?? '')]);
    if (!r.length) return reply.code(404).send({ error: 'Sessão não encontrada.' });
    await audit(req, 'auth.session.revoke', 'user', req.user!.id);
    return { ok: true };
  });

  app.post('/api/auth/sessions/revoke-others', { preHandler: requireAuth }, async (req) => {
    const r = await q('DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2 RETURNING 1', [req.user!.id, hashToken(req.cookies?.[COOKIE] ?? '')]);
    await audit(req, 'auth.session.revoke_all', 'user', req.user!.id, { encerradas: r.length });
    return { ok: true, encerradas: r.length };
  });
}
