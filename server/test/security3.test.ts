import { describe, it, expect, beforeAll } from 'vitest';
import { newApp, newOrg, Client, uniq } from './helpers.js';

let app: any;
beforeAll(async () => { app = await newApp(); });

// Varredura de isolamento entre imobiliárias (IDOR/BOLA): a organização B tenta ler/alterar/apagar, por ID,
// tudo o que a organização A criou, em TODAS as rotas autenticadas com parâmetro de caminho.
describe('Segurança — isolamento entre imobiliárias em todas as rotas com :id', () => {
  it('org B nunca lê nem altera dados da org A', async () => {
    const A = (await newOrg(app, 'A')).admin, B = (await newOrg(app, 'B')).admin;
    const mark = 'SEGREDO' + uniq();
    const person = (await A.post('/api/people', { kind: 'fisica', name: mark, phones: [], emails: [`${mark.toLowerCase()}@x.dev`], roles: ['proprietario'] })).body;
    const prop = (await A.post('/api/properties', { title: mark, kind: 'urbano', subtype: 'casa', purposes: ['venda'], price_sale: 300000, status: 'disponivel' })).body;
    const deal = (await A.post('/api/deals', { person_id: person.id, property_ids: [prop.id], purpose: 'venda', estimated_value: 1, source: mark })).body;
    const at = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
    const ev = (await A.post('/api/events', { type: 'visita', title: mark, starts_at: at(1), ends_at: at(2), person_id: person.id })).body;
    const ids = [person.id, prop.id, deal.id, ev.id].filter(Boolean);
    expect(ids.length).toBe(4);

    const routes = (app as any).routes as { method: string; pattern: string; keys: string[] }[];
    const anon = new Client(app);
    let checked = 0; const leaks: string[] = [];
    for (const r of routes) {
      if (!r.pattern.startsWith('/api/') || !r.keys.length || r.pattern.startsWith('/api/auth') || r.pattern.startsWith('/api/public')) continue;
      for (const id of ids) {
        const url = r.pattern.replace(/:(\w+)/g, (_m, k) => (k === 'id' ? id : '00000000-0000-4000-8000-000000000000'));
        const m = r.method.toUpperCase();
        if ((await anon.req(m, url, m === 'GET' ? undefined : {})).status !== 401) continue; // rota pública: fora desta varredura
        const res = await B.req(m, url, m === 'GET' || m === 'DELETE' ? undefined : {});
        checked++;
        if (res.status < 300 && JSON.stringify(res.body).includes(mark)) leaks.push(`${m} ${url} -> ${res.status} (vazou dado)`);
        // DELETEs idempotentes já filtrados por usuário/organização na própria consulta (não tocam dados de A): favorito, busca salva, token iCal
        const scoped = /\/favorite$|\/api\/saved-searches\/|\/ical-token$/.test(url);
        if (res.status < 300 && m !== 'GET' && m !== 'POST' && !scoped) leaks.push(`${m} ${url} -> ${res.status} (alterou?)`);
      }
    }
    expect(checked).toBeGreaterThan(40);
    expect(leaks).toEqual([]);
    // nada de A foi alterado/apagado
    expect((await A.get('/api/people/' + person.id)).status).toBe(200);
    expect((await A.get('/api/properties/' + prop.id)).status).toBe(200);
    expect((await A.get('/api/deals/' + deal.id)).status).toBe(200);
  });
});
