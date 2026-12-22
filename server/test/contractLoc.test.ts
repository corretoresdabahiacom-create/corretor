// Contrato de locação residencial com caução (19 cláusulas) + aparência editável (logo, cores, marca d'água, rodapé).
import { describe, it, expect, beforeAll } from 'vitest';
import { newApp, newOrg, CPF_OK } from './helpers.js';
import { TEMPLATES, defaults } from '../src/lib/docTemplates.js';

let app: any;
beforeAll(async () => { app = await newApp(); });
const T = () => TEMPLATES.find((t) => t.key === 'locacao_residencial_caucao')!;

describe('modelo locação residencial com caução', () => {
  it('está na biblioteca de locação e tem as 19 cláusulas, sem dados do exemplo', () => {
    const t = T(); expect(t.category).toBe('locacao');
    const txt = t.build(defaults(t, { a_nome: 'Fulano', inicio: '2027-01-10', valor_aluguel: '2300', caucao_valor: '4600', caucao_p1: '2300', caucao_p2: '2300', caucao_venc2: '2027-02-10', corretores: 'ANA | CRECI 1 | PIX 2 | 50%' }));
    expect(txt).not.toMatch(/undefined|NaN|\[object/);
    for (let i = 1; i <= 19; i++) expect(txt).toContain(`CLÁUSULA ${i}ª —`);
    expect(txt).toContain('GOV.BR'); expect(txt).not.toMatch(/ZAPSIGN|Isabela|Alagoinhas/i);
    expect(t.fields.some((f) => f.key === 'lay_cor1')).toBe(true);
  });
  it('/print aplica cores, rodapé, CRECI, marca d\'água e escapa HTML', async () => {
    const { admin: c } = await newOrg(app, 'Loc');
    const p = (await c.post('/api/people', { kind: 'fisica', name: 'Maria Silva', document: CPF_OK, phones: ['71991234567'], roles: ['proprietario'] })).body;
    const r = await c.post(`/api/people/${p.id}/contract-docs`, { template_key: 'locacao_residencial_caucao', data: { a_nome: 'Fulano <b>x</b>', lay_cor1: '#123456', lay_cor2: '#abcdef', lay_rodape: 'Tel (71) 3000-0000', lay_creci: 'JOÃO | CRECI 99', lay_marca: 'texto', lay_marca_txt: 'MINHA MARCA', lay_sub: 'Consultoria' } });
    expect(r.status).toBe(201);
    const h = await c.get(`/api/contract-docs/${r.body.id}/print`);
    expect(h.status).toBe(200);
    const html = String(h.body);
    for (const s of ['#123456', '#abcdef', 'Tel (71) 3000-0000', 'CRECI 99', 'MINHA MARCA', 'Consultoria', 'CLÁUSULA 19ª']) expect(html).toContain(s);
    expect(html).not.toContain('<b>x</b>');
  });
});

import { creciLabel } from '../src/lib/card.js';
describe('creciLabel', () => {
  it('formata CRECI/UF nº', () => {
    expect(creciLabel('31.262', 'BA')).toBe('CRECI/BA nº 31.262'); expect(creciLabel('CRECI/BA 31.262')).toBe('CRECI/BA nº 31.262');
    expect(creciLabel('BA 31.262')).toBe('CRECI/BA nº 31.262'); expect(creciLabel('', 'BA')).toBe('');
  });
});
