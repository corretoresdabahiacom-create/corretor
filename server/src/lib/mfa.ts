import crypto from 'node:crypto';
import { q, q1 } from '../db/pool.js';
import { config } from './config.js';
import { hashToken } from './auth.js';

// TOTP (RFC 6238: HMAC-SHA1, 6 dígitos, passo de 30 s) sem dependência externa.
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const b32enc = (b: Buffer) => { let bits = 0, v = 0, o = ''; for (const x of b) { v = (v << 8) | x; bits += 8; while (bits >= 5) { o += B32[(v >>> (bits - 5)) & 31]; bits -= 5; } } return bits ? o + B32[(v << (5 - bits)) & 31] : o; };
const b32dec = (s: string) => { let bits = 0, v = 0; const o: number[] = []; for (const c of s.replace(/=+$/, '')) { v = (v << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { o.push((v >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(o); };

export const newSecret = () => b32enc(crypto.randomBytes(20));
export function totp(secret: string, t = Date.now()) {
  const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(Math.floor(t / 30000)));
  const h = crypto.createHmac('sha1', b32dec(secret)).update(c).digest();
  const o = h[19] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000)).padStart(6, '0');
}
export function verifyTotp(secret: string, code: string) {
  const c = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return false;
  return [-1, 0, 1].some((d) => { const a = Buffer.from(totp(secret, Date.now() + d * 30000)), b = Buffer.from(c); return crypto.timingSafeEqual(a, b); });
}

const key = () => crypto.createHash('sha256').update('mfa|' + config.formSecret).digest();
export function encSecret(s: string) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([c.update(s, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), ct].map((x) => x.toString('base64')).join('.');
}
export function decSecret(e: string) {
  const [iv, tag, ct] = e.split('.').map((x) => Buffer.from(x, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key(), iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]).toString('utf8');
}

export const otpauthUri = (email: string, secret: string) =>
  `otpauth://totp/${encodeURIComponent(config.appName)}:${encodeURIComponent(email)}?secret=${secret}&issuer=${encodeURIComponent(config.appName)}&digits=6&period=30`;

export const mfaEnabled = async (userId: string) => !!(await q1('SELECT 1 FROM user_mfa WHERE user_id=$1 AND enabled_at IS NOT NULL', [userId]));

export async function newRecoveryCodes(userId: string) {
  const codes = Array.from({ length: 8 }, () => crypto.randomBytes(5).toString('hex').replace(/(.{5})(.{5})/, '$1-$2'));
  await q('DELETE FROM mfa_recovery WHERE user_id=$1', [userId]);
  for (const c of codes) await q('INSERT INTO mfa_recovery(user_id,code_hash) VALUES ($1,$2)', [userId, hashToken(c)]);
  return codes;
}

/** Confere código do app OU código de recuperação (uso único). */
export async function checkSecondFactor(userId: string, code: string): Promise<boolean> {
  const m = await q1<{ secret_enc: string }>('SELECT secret_enc FROM user_mfa WHERE user_id=$1 AND enabled_at IS NOT NULL', [userId]);
  if (!m) return true;
  if (verifyTotp(decSecret(m.secret_enc), code)) return true;
  const r = await q('UPDATE mfa_recovery SET used_at=now() WHERE user_id=$1 AND code_hash=$2 AND used_at IS NULL RETURNING 1', [userId, hashToken(code.trim().toLowerCase())]);
  return r.length > 0;
}
