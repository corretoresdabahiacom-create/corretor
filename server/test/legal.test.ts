import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { newApp, newOrg, Client, uniq } from './helpers.js';
import { q, q1 } from '../src/db/pool.js';
import { TERMS_VERSION } from '../src/lib/legal.js';

// Termos de Uso e Política de Privacidade: aceite obrigatório no cadastro e no convite, registro da versão,
// novo aceite pelo aviso do app e link de privacidade nos sites públicos.
let app: any;
beforeAll(async () => { app = await newApp(); });
const root = path.resolve(__dirname, '..', '..');

describe('aceite dos termos', () => {
  it('a versão do servidor é a mesma exibida no app web (web/src/legal.ts)', () => {
    const web = fs.readFileSync(path.join(root, 'web/src/legal.ts'), 'utf8');
    expect(web).toContain(`versao: '${TERMS_VERSION}'`);
  });

  it('cadastro sem marcar o aceite é recusado e não cria conta', async () => {
    const email = `semaceite-${uniq()}@t.dev`;
    const base = { orgName: 'Sem Aceite ' + uniq(), name: 'A B', email, password: 'senhaSegura123' };
    const r1 = await new Client(app).post('/api/auth/register', base);
    expect(r1.status).toBe(400);
    expect(r1.body.error).toMatch(/Termos de Uso/);
    expect((await new Client(app).post('/api/auth/register', { ...base, acceptTerms: false })).status).toBe(400);
    expect(await q1('SELECT 1 FROM users WHERE email=$1', [email])).toBeNull();
  });

  it('cadastro com aceite grava data e versão e o /me informa', async () => {
    const { admin, email } = await newOrg(app, 'Aceite');
    const u = await q1<any>('SELECT terms_accepted_at, terms_version FROM users WHERE email=$1', [email]);
    expect(u.terms_accepted_at).toBeTruthy();
    expect(u.terms_version).toBe(TERMS_VERSION);
    const me = await admin.get('/api/auth/me');
    expect(me.body.terms.version).toBe(TERMS_VERSION);
    expect(me.body.terms.current).toBe(TERMS_VERSION);
  });

  it('convite exige o aceite e grava a versão', async () => {
    const { admin } = await newOrg(app, 'Convite');
    const email = `conv-${uniq()}@t.dev`;
    const token = (await admin.post('/api/invites', { email, role: 'corretor' })).body.link.split('/convite/')[1];
    expect((await new Client(app).post('/api/invites/accept', { token, name: 'Fulano', password: 'senhaSegura123' })).status).toBe(400);
    expect((await new Client(app).post('/api/invites/accept', { token, name: 'Fulano', password: 'senhaSegura123', acceptTerms: true })).status).toBe(201);
    expect((await q1<any>('SELECT terms_version FROM users WHERE email=$1', [email])).terms_version).toBe(TERMS_VERSION);
  });

  it('conta antiga (sem aceite) vê pendência e aceita pelo aviso; fica na auditoria', async () => {
    const { admin, email } = await newOrg(app, 'Antiga');
    await q('UPDATE users SET terms_accepted_at=NULL, terms_version=NULL WHERE email=$1', [email]);
    const before = await admin.get('/api/auth/me');
    expect(before.body.terms.version).toBeNull();
    expect((await admin.post('/api/auth/accept-terms', {})).status).toBe(400);
    expect((await new Client(app).post('/api/auth/accept-terms', { acceptTerms: true })).status).toBe(401);
    const ok = await admin.post('/api/auth/accept-terms', { acceptTerms: true });
    expect(ok.status).toBe(200);
    expect((await admin.get('/api/auth/me')).body.terms.version).toBe(TERMS_VERSION);
    const log = await q1<any>(`SELECT a.detail FROM audit_log a JOIN users u ON u.id=a.user_id WHERE u.email=$1 AND a.action='auth.terms.accept'`, [email]);
    expect(log?.detail?.version).toBe(TERMS_VERSION);
  });
});

describe('sites públicos', () => {
  it('o rodapé do site do corretor tem o link de privacidade para visitantes', async () => {
    const { admin } = await newOrg(app, 'Site');
    const slug = (await admin.get('/api/brand')).body.vitrine_url.split('/v/')[1].replace(/\?.*/, '');
    const r = await app.inject({ method: 'GET', url: `/v/${slug}`, headers: { 'user-agent': 'Mozilla/5.0' } });
    expect(r.statusCode).toBe(200);
    expect(r.body).toContain('/privacidade#visitantes');
  });
});
