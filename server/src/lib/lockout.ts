import { q, q1 } from '../db/pool.js';

// Bloqueio progressivo de login. A chave é o PAR e-mail+IP: quem erra a senha de outra pessoa só bloqueia a si mesmo
// (o dono da conta, de outro IP, não é afetado). Há também um contador por IP para quem testa muitos e-mails.
// 5 erros: 1 min, depois dobra (2, 4, 8 ... até 30 min). Acerto zera o par.
const FREE = 5, MAX_MIN = 30, IP_FREE = 30;
const keys = (email: string, ip: string) => [`par:${email}|${ip}`, `ip:${ip}`];
// Os testes automatizados compartilham um IP e desligam o limite (RATE_LIMIT_DISABLED); o teste do bloqueio liga de volta com LOCKOUT_TEST=1.
const off = () => process.env.RATE_LIMIT_DISABLED === 'true' && process.env.LOCKOUT_TEST !== '1';
const lockMin = (fails: number, free: number) => Math.min(MAX_MIN, 2 ** (fails - free));

/** Segundos restantes de bloqueio (0 = liberado). */
export async function lockedFor(email: string, ip: string): Promise<number> {
  if (off()) return 0;
  const r = await q1<{ s: number }>(`SELECT COALESCE(MAX(EXTRACT(EPOCH FROM locked_until - now())),0)::int AS s FROM login_attempts WHERE key = ANY($1) AND locked_until > now()`, [keys(email, ip)]);
  return r?.s ?? 0;
}
export async function recordFail(email: string, ip: string) {
  if (off()) return;
  const [par, ipk] = keys(email, ip);
  for (const [k, free] of [[par, FREE], [ipk, IP_FREE]] as const) {
    const r = await q1<{ fails: number }>(
      `INSERT INTO login_attempts(key,fails) VALUES ($1,1) ON CONFLICT (key) DO UPDATE SET fails = CASE WHEN login_attempts.updated_at < now() - interval '1 hour' THEN 1 ELSE login_attempts.fails + 1 END, updated_at = now() RETURNING fails`, [k]);
    if (r && r.fails >= free) await q(`UPDATE login_attempts SET locked_until = now() + ($2 || ' minutes')::interval WHERE key=$1`, [k, String(lockMin(r.fails, free))]);
  }
}
export const recordSuccess = (email: string, ip: string) => q('DELETE FROM login_attempts WHERE key=$1', [keys(email, ip)[0]]);
