import crypto from 'node:crypto';
import type { FastifyReply, FastifyRequest } from '../http/mini.js';
import { q, q1 } from '../db/pool.js';
import { config } from './config.js';
import { can, type Permission, type Role } from './permissions.js';

export const COOKIE = 'imobflow_sid';

export interface AuthUser {
  id: string;
  orgId: string;
  email: string;
  name: string;
  role: Role;
}

declare module '../http/mini.js' {
  interface HttpRequest {
    user?: AuthUser;
  }
}

export const hashToken = (t: string) => crypto.createHash('sha256').update(t).digest('hex');
export const newToken = () => crypto.randomBytes(32).toString('base64url');

// Senhas: PBKDF2-HMAC-SHA512 via WebCrypto (roda em Node e em Cloudflare Workers, que limita PBKDF2 a 100.000 iterações).
// Hashes antigos (argon2id) continuam válidos apenas quando rodando em Node; no Worker use `npm -w server run reset-password`.
const PBKDF2_ITER = Math.min(100_000, Number(process.env.PBKDF2_ITERATIONS ?? 100_000));
const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64');
async function pbkdf2(pw: string, salt: Uint8Array<ArrayBuffer>, iter: number) {
  const key = await crypto.webcrypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.webcrypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-512', salt, iterations: iter }, key, 512));
}
export async function hashPassword(p: string) {
  const salt = new Uint8Array(crypto.randomBytes(16));
  return `pbkdf2$sha512$${PBKDF2_ITER}$${b64(salt)}$${b64(await pbkdf2(p, salt, PBKDF2_ITER))}`;
}
export async function verifyPassword(hash: string, p: string): Promise<boolean> {
  try {
    if (hash.startsWith('pbkdf2$')) {
      const [, , iter, salt, want] = hash.split('$');
      const got = Buffer.from(await pbkdf2(p, new Uint8Array(Buffer.from(salt, 'base64')), Number(iter)));
      const w = Buffer.from(want, 'base64');
      return got.length === w.length && crypto.timingSafeEqual(got, w);
    }
    if (hash.startsWith('$argon2')) { const argon2 = (await import('argon2')).default; return await argon2.verify(hash, p); }
  } catch { /* hash legado indisponível neste ambiente */ }
  return false;
}

/** Hash que este ambiente consegue conferir? (argon2 antigo não roda no Cloudflare Workers.) */
export async function canVerifyPassword(hash: string): Promise<boolean> {
  if (hash.startsWith('pbkdf2$')) return true;
  if (hash.startsWith('$argon2')) return import('argon2').then(() => true, () => false);
  return false;
}

/** Hash antigo ou mais fraco que o atual: regravar no próximo login correto. */
export const needsRehash = (hash: string) => !hash.startsWith('pbkdf2$') || Number(hash.split('$')[2]) < PBKDF2_ITER;

// Conferência falsa para e-mails inexistentes: mesmo custo de uma senha real, para o tempo de resposta não revelar quem tem conta.
const DUMMY_HASH = `pbkdf2$sha512$${PBKDF2_ITER}$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(64).toString('base64')}`;
export const burnPasswordCheck = (p: string) => verifyPassword(DUMMY_HASH, p);

// Senhas muito comuns (lista curta, só as mais usadas no Brasil e no mundo que já passariam pela regra de tamanho/letras/números).
const COMMON_PASSWORDS = new Set([
  '1234567890', '12345678910', '123456789a', 'abc1234567', 'abcd123456', 'abcd1234', 'senha12345', 'senha123456', 'senha@123', 'senha1234',
  'password123', 'password1234', 'password12', 'passw0rd123', 'qwerty1234', 'qwerty12345', 'qwertyuiop1', 'q1w2e3r4t5', 'q1w2e3r4t5y6',
  'brasil12345', 'brasil2020', 'brasil2024', 'brasil2025', 'brasil2026', 'mudar12345', 'mudar@123', 'admin12345', 'admin@12345', 'imobflow123',
  'imobiliaria1', 'corretor123', 'corretor1234', 'iloveyou123', 'welcome123', 'letmein123', 'flamengo123', 'corinthians1', 'palmeiras1',
]);
const norm = (p: string) => p.toLowerCase().replace(/[^a-z0-9]/g, '');

export function passwordProblem(p: string, context: string[] = []): string | null {
  if (p.length < 10) return 'A senha precisa ter pelo menos 10 caracteres.';
  if (p.length > 200) return 'A senha é longa demais (máximo 200 caracteres).';
  if (!/[a-zA-Z]/.test(p) || !/\d/.test(p)) return 'Use letras e números na senha.';
  const n = norm(p);
  if (COMMON_PASSWORDS.has(p.toLowerCase()) || COMMON_PASSWORDS.has(n) || /^(.)\1+$/.test(n) || /^(0123456789|1234567890|abcdefghij)/.test(n))
    return 'Essa senha é muito comum. Escolha uma senha menos previsível.';
  for (const c of context) { const k = norm(c); if (k.length >= 4 && n.includes(k)) return 'A senha não deve conter seu nome ou e-mail.'; }
  return null;
}

export async function createSession(userId: string, reply: FastifyReply, req?: FastifyRequest) {
  const token = newToken();
  const expires = new Date(Date.now() + config.sessionDays * 86400_000);
  const ua = String(req?.headers['user-agent'] ?? '').slice(0, 200) || null;
  await q('INSERT INTO sessions(token_hash,user_id,expires_at,ip,user_agent) VALUES ($1,$2,$3,$4,$5)', [hashToken(token), userId, expires, req?.ip ?? null, ua]);
  reply.setCookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
    expires,
  });
}

export async function loadUser(req: FastifyRequest): Promise<AuthUser | null> {
  const token = req.cookies?.[COOKIE];
  if (!token) return null;
  const row = await q1(
    `SELECT u.id, u.org_id, u.email, u.name, u.role, (s.last_seen_at < now() - interval '10 minutes') AS stale
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND u.active`,
    [hashToken(token)],
  );
  if (row?.stale) await q('UPDATE sessions SET last_seen_at=now() WHERE token_hash=$1', [hashToken(token)]);
  return row ? { id: row.id, orgId: row.org_id, email: row.email, name: row.name, role: row.role } : null;
}

/** Origin igual ao próprio host da requisição é a mesma origem (o navegador não deixa outro site forjar o Host).
 * Evita bloquear o app quando ele é aberto por outro endereço (domínio próprio, workers.dev) que não o PUBLIC_ORIGIN. */
function sameHost(origin: string, host: string | undefined) {
  if (!host) return false;
  try { const u = new URL(origin); return u.host === host && (u.protocol === 'https:' || !config.isProd); } catch { return false; }
}

/** Exige login. Em mutações, também exige JSON e Origin confiável (proteção CSRF além do SameSite). */
export async function requireAuth(req: FastifyRequest, reply: FastifyReply) {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const origin = req.headers.origin;
    const devOrigin = !config.isProd && (origin?.startsWith('http://127.0.0.1') || origin?.startsWith('http://localhost'));
    if (origin && origin !== config.publicOrigin && !devOrigin && !sameHost(origin, req.headers.host)) {
      return reply.code(403).send({ error: 'Origem não permitida.' });
    }
  }
  const user = await loadUser(req);
  if (!user) return reply.code(401).send({ error: 'Sessão expirada. Entre novamente.' });
  req.user = user;
}

export function requirePerm(perm: Permission) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    await requireAuth(req, reply);
    if (reply.sent) return;
    if (!can(req.user!.role, perm)) {
      return reply.code(403).send({ error: 'Você não tem permissão para esta ação.' });
    }
  };
}

export async function audit(
  req: FastifyRequest,
  action: string,
  entity?: string,
  entityId?: string,
  detail: Record<string, unknown> = {},
) {
  await q('INSERT INTO audit_log(org_id,user_id,action,entity,entity_id,detail,ip) VALUES ($1,$2,$3,$4,$5,$6,$7)', [
    req.user?.orgId ?? null,
    req.user?.id ?? null,
    action,
    entity ?? null,
    entityId ?? null,
    JSON.stringify(detail),
    req.ip,
  ]);
}
