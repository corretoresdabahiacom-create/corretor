import { describe, it, expect, beforeAll } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { newApp, newOrg, addUser, CPF_OK, CPF_OK_2, uniq } from './helpers.js';
import { cleanData, contractBlocks, hasSignatureField, issueErrors, pdfFilename } from '../src/lib/adAuth.js';
import { q } from '../src/db/pool.js';

let app: any;
beforeAll(async () => { app = await newApp(); });

function multipart(file: Buffer, filename: string) {
  const b = '----t' + Math.random().toString(16).slice(2);
  return { payload: Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/pdf\r\n\r\n`), file, Buffer.from(`\r\n--${b}--\r\n`)]), headers: { 'content-type': `multipart/form-data; boundary=${b}` } };
}
async function up(c: any, url: string, file: Buffer, name = 'assinado.pdf') {
  const m = multipart(file, name);
  const r = await app.inject({ method: 'POST', url, payload: m.payload, headers: { ...m.headers, cookie: c.cookie } });
  let body: any = r.body; try { body = JSON.parse(r.body); } catch { /* */ }
  return { status: r.statusCode, body };
}
const raw = async (c: any, url: string) => app.inject({ method: 'GET', url, headers: { cookie: c.cookie } });
// PDF "assinado" de teste: tem os marcadores de uma assinatura digital, mas o sistema não deve dizer que ela foi validada.
const SIGNED = Buffer.from('%PDF-1.7\n1 0 obj << /Type /Sig /Filter /Adobe.PPKLite /SubFilter /adbe.pkcs7.detached /ByteRange [0 10 20 30] /Contents <00> >> endobj\ntrailer << >>\n%%EOF\n');
const PLAIN = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');

const full = (extra: Record<string, unknown> = {}) => ({
  c_nome: 'Maria José da Silva', c_doc: CPF_OK, c_endereco: 'Rua das Flores, 123, Centro, Feira de Santana/BA', c_telefone: '75999991234', c_email: 'maria@exemplo.com',
  k_nome: 'Arnaldo Lima', k_doc: CPF_OK_2, k_creci: '31.262', i_tipo: 'Casa', i_endereco: 'Rua A, 45', i_bairro: 'Centro', i_cidade_uf: 'Feira de Santana/BA',
  modalidades: ['venda'], v_venda: '450.000,00', exclusivo: 'nao', inicio: '2026-12-04', termino: '2099-06-04', local_cidade: 'Feira de Santana', local_uf: 'ba', local_data: '2026-12-04', ...extra,
});
async function setup() {
  const { admin } = await newOrg(app, 'Docs');
  const person = (await admin.post('/api/people', { name: 'Maria José da Silva', document: CPF_OK, phones: ['(75) 99999-1234'], emails: ['maria@exemplo.com'], address: { logradouro: 'Rua das Flores', numero: '123', bairro: 'Centro', cidade: 'Feira de Santana', uf: 'BA' } })).body;
  const prop = (await admin.post('/api/properties', { title: 'Casa ' + uniq(), kind: 'urbano', subtype: 'casa', status: 'disponivel', purposes: ['venda', 'aluguel'], price_sale: 450000, price_rent: 2500, owner_person_id: person.id, address: { logradouro: 'Rua A', numero: '45', bairro: 'Centro', cidade: 'Feira de Santana', uf: 'BA' } })).body;
  return { admin, person, prop };
}

describe('Fase 30 — modelo e validação da autorização de publicidade', () => {
  it('venda, aluguel e arrendamento; com e sem exclusividade; nada de cláusula não preenchida', () => {
    for (const m of ['venda', 'locacao', 'arrendamento']) {
      const val = { venda: { v_venda: '450000' }, locacao: { v_aluguel: '2500' }, arrendamento: { v_arrendamento: '30000' } }[m]!;
      const d = cleanData(full({ modalidades: [m], v_venda: '', ...val }));
      expect(issueErrors(d)).toEqual([]);
      const txt = JSON.stringify(contractBlocks(d));
      expect(txt).toContain('"on":true,"text":"' + { venda: 'VENDA', locacao: 'LOCAÇÃO (ALUGUEL)', arrendamento: 'ARRENDAMENTO' }[m]);
      expect(txt).not.toContain('Comissão ou remuneração'); // não preenchida = não entra
      expect(txt).not.toContain('CONDIÇÕES ADICIONAIS');
      expect(txt).not.toContain('TESTEMUNHA');
    }
    // valor obrigatório para cada modalidade marcada
    expect(issueErrors(cleanData(full({ modalidades: ['venda', 'locacao'] })))).toContain('Informe o valor mensal pretendido de aluguel.');
    // exclusividade exige prazo e datas
    const ex = cleanData(full({ exclusivo: 'sim' }));
    expect(issueErrors(ex)).toEqual(expect.arrayContaining(['Informe o prazo da exclusividade.', 'Informe as datas inicial e final da exclusividade.']));
    const exOk = cleanData(full({ exclusivo: 'sim', ex_prazo: '90 dias', ex_inicio: '2026-12-04', ex_fim: '2027-03-03', comissao: '6%' }));
    expect(issueErrors(exOk)).toEqual([]);
    const t = JSON.stringify(contractBlocks(exOk));
    expect(t).toContain('"on":true,"text":"AUTORIZAÇÃO COM EXCLUSIVIDADE."'); expect(t).toContain('03/03/2027'); expect(t).toContain('Comissão ou remuneração');
    // obrigatórios, CPF inválido, datas invertidas, testemunha incompleta
    const bad = cleanData(full({ c_doc: '123.456.789-00', termino: '2026-01-01', t1_nome: 'Fulano', modalidades: [] }));
    expect(issueErrors(bad)).toEqual(expect.arrayContaining(['CPF/CNPJ do contratante inválido.', 'A data de término precisa ser depois da data de início.', 'Selecione a finalidade: venda, locação ou arrendamento.', 'Testemunha 1: informe nome e CPF, ou deixe os dois em branco.']));
    expect(issueErrors(cleanData({}))).toContain('Preencha: Contratante — Nome completo.');
    // máscaras e nome do arquivo
    expect(cleanData(full()).c_doc).toBe('529.982.247-25'); expect(cleanData(full()).v_venda).toBe('450000'); expect(cleanData(full()).local_uf).toBe('BA');
    expect(pdfFilename(cleanData(full()), '2026-12-04')).toBe('AUTORIZACAO_PUBLICIDADE_MARIA_JOSE_DA_SILVA_2026-12-04.pdf');
    expect(hasSignatureField(SIGNED)).toBe(true); expect(hasSignatureField(PLAIN)).toBe(false);
  });
});

describe('Fase 30 — fluxo completo: rascunho → PDF → envio → assinado anexado', () => {
  it('cria pela pasta do cliente com dados já preenchidos, emite, compartilha e anexa o assinado', async () => {
    const { admin, person, prop } = await setup();
    const pre = (await admin.get(`/api/ad-auth/prefill?person_id=${person.id}&property_id=${prop.id}`)).body.data;
    expect(pre.c_nome).toBe('Maria José da Silva'); expect(pre.c_doc).toBe('529.982.247-25'); expect(pre.i_tipo).toBe('Casa'); expect(pre.modalidades).toBe('venda,locacao'); expect(pre.v_aluguel).toBe('2500');
    const cr = await admin.post('/api/ad-auth', { person_id: person.id, property_id: prop.id, data: { ...pre, modalidades: ['venda'], k_doc: CPF_OK_2, k_creci: '31.262', exclusivo: 'nao', termino: '2099-01-01', c_endereco: 'Rua das Flores, 123' } });
    expect(cr.status).toBe(201); expect(cr.body.number).toMatch(/^AP-\d{4}$/); expect(cr.body.status).toBe('rascunho');
    const id = cr.body.id;
    // rascunho: pode editar e ver prévia
    expect((await admin.patch(`/api/ad-auth/${id}`, { data: { ...pre, modalidades: ['venda'], k_doc: CPF_OK_2, k_creci: '31.262', exclusivo: 'nao', termino: '2099-01-01', c_endereco: 'Rua das Flores, 123', comissao: '6% sobre o valor da venda' } })).status).toBe(200);
    const pv = (await admin.get(`/api/ad-auth/${id}/preview`)).body;
    expect(pv.errors).toEqual([]); expect(pv.html).toContain('6% sobre o valor da venda');
    const draft = await raw(admin, `/api/ad-auth/${id}/draft.pdf`);
    expect(draft.statusCode).toBe(200); expect(draft.headers['content-type']).toBe('application/pdf');
    // não envia nem anexa antes de emitir
    expect((await admin.post(`/api/ad-auth/${id}/sent`, { via: 'whatsapp' })).status).toBe(409);
    expect((await up(admin, `/api/ad-auth/${id}/signed`, SIGNED)).status).toBe(409);
    // emitir: PDF guardado, A4, com nome padronizado
    const is = await admin.post(`/api/ad-auth/${id}/issue`);
    expect(is.status).toBe(200); expect(is.body.status).toBe('emitido'); expect(is.body.filename).toMatch(/^AUTORIZACAO_PUBLICIDADE_MARIA_JOSE_DA_SILVA_\d{4}-\d{2}-\d{2}\.pdf$/);
    const pdfRes = await raw(admin, `/api/ad-auth/${id}/files/${is.body.file_id}`);
    const pdf = await PDFDocument.load(pdfRes.rawPayload ?? Buffer.from(pdfRes.body, 'latin1'));
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(2);
    expect(Math.round(pdf.getPage(0).getWidth())).toBe(595); expect(Math.round(pdf.getPage(0).getHeight())).toBe(842);
    // emitido não muda e não pode ser excluído; emitir de novo é recusado
    expect((await admin.patch(`/api/ad-auth/${id}`, { data: { c_nome: 'Outro' } })).status).toBe(409);
    expect((await admin.del(`/api/ad-auth/${id}`)).status).toBe(409);
    expect((await admin.post(`/api/ad-auth/${id}/issue`)).status).toBe(409);
    // link temporário para o cliente
    const sh = await admin.post(`/api/ad-auth/${id}/shares`, { days: 7 });
    expect(sh.status).toBe(201);
    const token = sh.body.url.split('/a/')[1];
    const page = await app.inject({ method: 'GET', url: `/a/${token}` });
    expect(page.statusCode).toBe(200); expect(page.body).toContain('gov.br/governodigital/pt-br/identidade/assinatura-eletronica'); expect(page.body).toContain('noindex');
    expect(page.body).not.toContain('529.982.247-25'); // a página não expõe dados pessoais
    const pdfPub = await app.inject({ method: 'GET', url: `/a/${token}/pdf` });
    expect(pdfPub.statusCode).toBe(200); expect(pdfPub.headers['content-type']).toBe('application/pdf');
    expect((await app.inject({ method: 'GET', url: `/a/${token}x` })).statusCode).toBe(404);
    // envio registrado pelo usuário
    expect((await admin.post(`/api/ad-auth/${id}/sent`, { via: 'whatsapp' })).body.status).toBe('aguardando_assinatura');
    // anexar: só PDF de verdade
    expect((await up(admin, `/api/ad-auth/${id}/signed`, Buffer.from('não é pdf'), 'x.pdf')).status).toBe(415);
    const s1 = await up(admin, `/api/ad-auth/${id}/signed`, SIGNED, 'Autorizacao assinada.pdf');
    expect(s1.status).toBe(201); expect(s1.body.status).toBe('assinado'); expect(s1.body.has_signature_field).toBe(true); expect(s1.body.check_status).toBe('nao_verificada');
    expect((await up(admin, `/api/ad-auth/${id}/signed`, SIGNED)).status).toBe(409); // mesmo arquivo duas vezes
    const s2 = await up(admin, `/api/ad-auth/${id}/signed`, PLAIN, 'segunda via.pdf');
    expect(s2.status).toBe(201); expect(s2.body.has_signature_field).toBe(false);
    // o link do cliente deixa de funcionar depois de assinado
    expect((await app.inject({ method: 'GET', url: `/a/${token}` })).statusCode).toBe(404);
    const det = (await admin.get(`/api/ad-auth/${id}`)).body;
    expect(det.person_id).toBe(person.id); expect(det.property_id).toBe(prop.id);
    expect(det.files.map((f: any) => f.kind)).toEqual(['emitido', 'assinado', 'assinado']); // nada foi substituído
    expect(det.signed_received_at).toBeTruthy();
    expect(det.events.map((e: any) => e.action)).toEqual(expect.arrayContaining(['criado', 'editado', 'emitido', 'link_criado', 'enviado', 'assinado_anexado', 'pdf_baixado_pelo_link']));
    // conferência manual no validador oficial fica registrada com usuário e data
    const signedId = det.files.find((f: any) => f.kind === 'assinado').id;
    expect((await admin.post(`/api/ad-auth/${id}/files/${signedId}/checked`, {})).status).toBe(400);
    expect((await admin.post(`/api/ad-auth/${id}/files/${signedId}/checked`, { confirm: true })).status).toBe(200);
    expect((await admin.get(`/api/ad-auth/${id}`)).body.files.find((f: any) => f.id === signedId).check_status).toBe('conferida_manual');
    // listas do menu Documentos e da pasta do cliente
    const list = (await admin.get('/api/ad-auth?situation=assinadas')).body;
    expect(list.items.map((i: any) => i.id)).toContain(id); expect(list.counts.assinadas).toBe(1);
    expect((await admin.get(`/api/ad-auth?person_id=${person.id}`)).body.items).toHaveLength(1);
    // nova versão: o emitido continua; o novo nasce rascunho ligado ao anterior
    const nv = await admin.post(`/api/ad-auth/${id}/new-version`);
    expect(nv.status).toBe(201); expect(nv.body.status).toBe('rascunho'); expect(nv.body.replaces_id).toBe(id);
    expect((await admin.get(`/api/ad-auth/${id}`)).body.replaced_by.id).toBe(nv.body.id);
    // cancelar exige motivo e mantém o histórico
    expect((await admin.post(`/api/ad-auth/${id}/cancel`, { reason: '' })).status).toBe(400);
    expect((await admin.post(`/api/ad-auth/${id}/cancel`, { reason: 'Proprietário desistiu da venda' })).body.status).toBe('cancelado');
    expect((await up(admin, `/api/ad-auth/${id}/signed`, Buffer.concat([PLAIN, Buffer.from(' ')]))).status).toBe(409);
    expect((await admin.del(`/api/ad-auth/${nv.body.id}`)).status).toBe(200); // rascunho pode ser excluído
  });

  it('vencida quando o prazo acabou; rascunho incompleto não emite', async () => {
    const { admin, person } = await setup();
    const id = (await admin.post('/api/ad-auth', { person_id: person.id, data: full({ termino: '2026-12-31' }) })).body.id;
    expect((await admin.post(`/api/ad-auth/${id}/issue`)).status).toBe(200);
    await q(`UPDATE ad_authorizations SET valid_from='2020-01-01', valid_until='2020-06-01' WHERE id=$1`, [id]);
    const d = (await admin.get(`/api/ad-auth/${id}`)).body;
    expect(d.status).toBe('emitido'); expect(d.situation).toBe('vencido');
    expect((await admin.get('/api/ad-auth?situation=vencidas')).body.items.map((i: any) => i.id)).toContain(id);
    const inc = (await admin.post('/api/ad-auth', { person_id: person.id, data: { c_nome: 'Só nome' } })).body;
    const r = await admin.post(`/api/ad-auth/${inc.id}/issue`);
    expect(r.status).toBe(400); expect(r.body.errors.length).toBeGreaterThan(3);
  });
});

describe('Fase 30 — acesso: perfis, outra imobiliária e LGPD', () => {
  it('só quem tem permissão e só dentro da própria imobiliária', async () => {
    const { admin, person } = await setup();
    const id = (await admin.post('/api/ad-auth', { person_id: person.id, data: full() })).body.id;
    const fid = (await admin.post(`/api/ad-auth/${id}/issue`)).body.file_id;
    const corretor = await addUser(app, admin, 'corretor');
    expect((await corretor.get(`/api/ad-auth/${id}`)).status).toBe(200);
    for (const role of ['assistente', 'consulta'] as const) {
      const u = await addUser(app, admin, role);
      expect((await u.get('/api/ad-auth')).status).toBe(403);
      expect((await u.get(`/api/ad-auth/${id}`)).status).toBe(403);
      expect((await raw(u, `/api/ad-auth/${id}/files/${fid}`)).statusCode).toBe(403);
    }
    const other = (await newOrg(app, 'Outra')).admin;
    expect((await other.get(`/api/ad-auth/${id}`)).status).toBe(404);
    expect((await raw(other, `/api/ad-auth/${id}/files/${fid}`)).statusCode).toBe(404);
    expect((await other.post('/api/ad-auth', { person_id: person.id, data: {} })).status).toBe(404); // cliente de outra imobiliária
    expect((await other.get('/api/ad-auth')).body.items).toHaveLength(0);
    expect((await app.inject({ method: 'GET', url: `/api/ad-auth/${id}/files/${fid}` })).statusCode).toBe(401); // sem login
    // exportação e anonimização do titular incluem as autorizações
    const exp = await admin.get(`/api/people/${person.id}/export`);
    expect(JSON.stringify(exp.body.autorizacoes_de_publicidade)).toContain('AUTORIZACAO_PUBLICIDADE_MARIA');
    expect((await admin.post(`/api/people/${person.id}/anonymize`, { confirm: 'ANONIMIZAR' })).status).toBe(200);
    expect((await admin.get(`/api/ad-auth/${id}`)).status).toBe(404);
  });
});
