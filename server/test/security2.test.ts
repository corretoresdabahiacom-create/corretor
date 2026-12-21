import { describe, it, expect, beforeAll } from 'vitest';
import { newApp, newOrg, addUser, Client } from './helpers.js';
import { q } from '../src/db/pool.js';
import { totp } from '../src/lib/mfa.js';
import { outbox } from '../src/lib/mailer.js';

process.env.LOCKOUT_TEST = '1';
let app: any;
beforeAll(async () => { app = await newApp(); });
const login = (c: Client, email: string, password: string, code?: string) => c.post('/api/auth/login', { email, password, ...(code ? { code } : {}) });

describe('Segurança — bloqueio progressivo, MFA e sessões', () => {
  it('bloqueia após 5 erros, não bloqueia o dono em outro IP/par e libera ao acertar depois', async () => {
    const { email } = await newOrg(app, 'Lock');
    const c = new Client(app);
    for (let i = 0; i < 5; i++) expect((await login(c, email, 'errada-errada-1')).status).toBe(401);
    const r = await login(c, email, 'senhaSegura123'); // mesmo com a senha certa, está bloqueado
    expect(r.status).toBe(429);
    expect(r.headers['retry-after']).toBeTruthy();
    // outro e-mail do mesmo IP continua podendo tentar (só o par e-mail+IP foi bloqueado)
    const o = await newOrg(app, 'Outro');
    expect((await login(new Client(app), o.email, 'senhaSegura123')).status).toBe(200);
    // simula passagem do tempo
    await q(`UPDATE login_attempts SET locked_until = now() - interval '1 second' WHERE key LIKE $1`, [`par:${email}|%`]);
    expect((await login(c, email, 'senhaSegura123')).status).toBe(200);
  });

  it('MFA: ativar, exigir código no login, recuperação de uso único, desativar', async () => {
    const { admin, email } = await newOrg(app, 'Mfa');
    const st = await admin.get('/api/auth/mfa');
    expect(st.body).toMatchObject({ enabled: false, required: true });
    const s = await admin.post('/api/auth/mfa/setup');
    expect(s.body.otpauth).toContain('otpauth://totp/');
    expect((await admin.post('/api/auth/mfa/enable', { code: '000000' })).status).toBe(400);
    const en = await admin.post('/api/auth/mfa/enable', { code: totp(s.body.secret) });
    expect(en.status).toBe(200);
    expect(en.body.recovery).toHaveLength(8);
    // segredo nunca fica em texto puro no banco
    const row = (await q<any>('SELECT secret_enc FROM user_mfa WHERE user_id=(SELECT id FROM users WHERE email=$1)', [email]))[0];
    expect(row.secret_enc).not.toContain(s.body.secret);
    // login sem código / com código errado / certo
    const c = new Client(app);
    const a = await login(c, email, 'senhaSegura123');
    expect(a.status).toBe(401); expect(a.body.code).toBe('mfa_required');
    expect((await login(c, email, 'senhaSegura123', '123456')).status).toBe(401);
    expect((await login(c, email, 'senhaSegura123', totp(s.body.secret))).status).toBe(200);
    // código de recuperação funciona uma vez
    const rec = en.body.recovery[0];
    expect((await login(new Client(app), email, 'senhaSegura123', rec)).status).toBe(200);
    expect((await login(new Client(app), email, 'senhaSegura123', rec)).status).toBe(401);
    // desativar exige senha + código
    expect((await admin.post('/api/auth/mfa/disable', { password: 'errada-errada-1', code: totp(s.body.secret) })).status).toBe(400);
    expect((await admin.post('/api/auth/mfa/disable', { password: 'senhaSegura123', code: totp(s.body.secret) })).status).toBe(200);
    expect((await login(new Client(app), email, 'senhaSegura123')).status).toBe(200);
  });

  it('sessões: listar, encerrar uma, encerrar as outras; alerta de novo acesso', async () => {
    const { admin, email } = await newOrg(app, 'Sess');
    const c2 = new Client(app); await login(c2, email, 'senhaSegura123');
    const list = await admin.get('/api/auth/sessions');
    expect(list.body.length).toBeGreaterThanOrEqual(2);
    expect(list.body.filter((x: any) => x.current)).toHaveLength(1);
    expect(JSON.stringify(list.body)).not.toMatch(/[a-f0-9]{40,}/); // nunca expõe o hash inteiro
    const other = list.body.find((x: any) => !x.current);
    expect((await admin.del('/api/auth/sessions/' + other.id)).status).toBe(200);
    expect((await c2.get('/api/auth/me')).status).toBe(401);
    const c3 = new Client(app); await login(c3, email, 'senhaSegura123');
    expect((await admin.post('/api/auth/sessions/revoke-others')).body.encerradas).toBeGreaterThanOrEqual(1);
    expect((await c3.get('/api/auth/me')).status).toBe(401);
    expect((await admin.get('/api/auth/me')).status).toBe(200);
    // novo IP depois de já haver histórico -> e-mail de alerta
    await q(`UPDATE audit_log SET ip='203.0.113.9' WHERE action='auth.login' AND user_id=(SELECT id FROM users WHERE email=$1)`, [email]);
    outbox.length = 0;
    await login(new Client(app), email, 'senhaSegura123');
    await new Promise((r) => setTimeout(r, 200));
    expect(outbox.some((m) => m.to === email && /Novo acesso/.test(m.subject))).toBe(true);
  });

  it('um usuário não encerra sessões de outro', async () => {
    const { admin } = await newOrg(app, 'A');
    const b = await newOrg(app, 'B');
    const sb = (await b.admin.get('/api/auth/sessions')).body[0];
    const cur = (await admin.get('/api/auth/sessions')).body[0];
    expect(cur.id).not.toBe(sb.id);
    expect((await admin.del('/api/auth/sessions/' + sb.id)).status).toBe(404);
    expect((await b.admin.get('/api/auth/me')).status).toBe(200);
  });
});
