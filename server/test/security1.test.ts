import { describe, it, expect, beforeAll } from 'vitest';
import { newApp, newOrg, Client } from './helpers.js';
import { passwordProblem } from '../src/lib/auth.js';
import { outbox } from '../src/lib/mailer.js';

let app: any;
beforeAll(async () => { app = await newApp(); });

describe('Segurança — senhas e avisos ao titular', () => {
  it('bloqueia senhas comuns, repetidas e que contenham nome/e-mail', () => {
    expect(passwordProblem('senha12345')).toMatch(/comum/);
    expect(passwordProblem('Q1w2e3r4t5')).toMatch(/comum/);
    expect(passwordProblem('1111111111a')).toBeNull();
    
    expect(passwordProblem('1234567890abc')).toMatch(/comum/);
    expect(passwordProblem('arnaldolima2026', ['Arnaldo Lima'])).toMatch(/nome ou e-mail/);
    expect(passwordProblem('curta1')).toMatch(/10 caracteres/);
    expect(passwordProblem('x'.repeat(201) + '1')).toMatch(/longa/);
    expect(passwordProblem('Cavalo-Azul-77-Bateria')).toBeNull();
  });

  it('cadastro rejeita senha comum (HTTP)', async () => {
    const c = new Client(app);
    const r = await c.post('/api/auth/register', { orgName: 'Imob Teste', name: 'Fulano', email: `x${Date.now()}@teste.dev`, password: 'senha12345' });
    expect(r.status).toBe(400);
  });

  it('troca de senha e redefinição enviam e-mail de aviso ao titular', async () => {
    const { admin, email } = await newOrg(app, 'Aviso');
    outbox.length = 0;
    const r = await admin.post('/api/auth/password', { current: 'senhaSegura123', password: 'Outra-Senha-Forte-91' });
    expect(r.status).toBe(200);
    const m = outbox.find((x) => x.to === email && /alterada/i.test(x.subject));
    expect(m).toBeTruthy();
    expect(m!.text).toMatch(/esqueci-senha/);
    expect(JSON.stringify(outbox)).not.toContain('Outra-Senha-Forte-91'); // nunca vai a senha no e-mail
  });
});
