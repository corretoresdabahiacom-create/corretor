// Autorização de publicidade e divulgação de imóvel: campos, validação, texto do contrato e geração do PDF (A4).
// MINUTA OPERACIONAL: deve ser revisada por profissional jurídico antes do uso comercial.
// Só entram no documento as cláusulas que as partes preencheram (exclusividade, comissão e condições adicionais
// não aparecem se não foram informadas). Nada de multa, irrevogabilidade ou responsabilidade extra.
import { PDFDocument, StandardFonts, LineCapStyle, rgb, degrees, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import { isValidCNPJ, isValidCPF } from './validators.js';
import { emblemPaths, splitWordmark } from './card.js';

export type AdData = Record<string, string | undefined> & { modalidades?: any };
export const MODALITIES = { venda: 'VENDA', locacao: 'LOCAÇÃO (ALUGUEL)', arrendamento: 'ARRENDAMENTO' } as const;
export type Modality = keyof typeof MODALITIES;
export const STATUS_LABEL: Record<string, string> = {
  rascunho: 'Rascunho', emitido: 'Emitido', aguardando_assinatura: 'Aguardando assinatura', assinado: 'Assinado e anexado', cancelado: 'Cancelado', vencido: 'Vencido',
};
export const GOVBR_SIGN_URL = 'https://www.gov.br/governodigital/pt-br/identidade/assinatura-eletronica';
export const ITI_VALIDATE_URL = 'https://validar.iti.gov.br';

// Campos (o formulário do app usa a mesma lista). Obrigatórios para EMITIR; o rascunho pode ficar incompleto.
export interface AdField { key: string; label: string; group: string; type: 'text' | 'textarea' | 'doc' | 'cpf' | 'phone' | 'email' | 'money' | 'date' | 'uf'; required?: boolean; hint?: string }
export const AD_FIELDS: AdField[] = [
  { key: 'c_nome', label: 'Nome completo', group: 'contratante', type: 'text', required: true },
  { key: 'c_doc', label: 'CPF/CNPJ', group: 'contratante', type: 'doc', required: true },
  { key: 'c_rg', label: 'RG', group: 'contratante', type: 'text' },
  { key: 'c_estado_civil', label: 'Estado civil', group: 'contratante', type: 'text' },
  { key: 'c_profissao', label: 'Profissão', group: 'contratante', type: 'text' },
  { key: 'c_endereco', label: 'Endereço', group: 'contratante', type: 'text', required: true },
  { key: 'c_telefone', label: 'Telefone', group: 'contratante', type: 'phone' },
  { key: 'c_email', label: 'E-mail', group: 'contratante', type: 'email' },
  { key: 'k_nome', label: 'Nome/Razão social', group: 'contratado', type: 'text', required: true },
  { key: 'k_doc', label: 'CPF/CNPJ', group: 'contratado', type: 'doc', required: true },
  { key: 'k_creci', label: 'CRECI', group: 'contratado', type: 'text', required: true },
  { key: 'k_endereco', label: 'Endereço profissional', group: 'contratado', type: 'text' },
  { key: 'k_telefone', label: 'Telefone', group: 'contratado', type: 'phone' },
  { key: 'k_email', label: 'E-mail', group: 'contratado', type: 'email' },
  { key: 'i_tipo', label: 'Tipo de imóvel', group: 'imovel', type: 'text', required: true },
  { key: 'i_endereco', label: 'Endereço completo', group: 'imovel', type: 'text', required: true },
  { key: 'i_bairro', label: 'Bairro', group: 'imovel', type: 'text' },
  { key: 'i_cidade_uf', label: 'Cidade/UF', group: 'imovel', type: 'text', required: true },
  { key: 'i_matricula', label: 'Matrícula do imóvel', group: 'imovel', type: 'text' },
  { key: 'i_cartorio', label: 'Cartório de registro', group: 'imovel', type: 'text' },
  { key: 'i_descricao', label: 'Descrição complementar', group: 'imovel', type: 'textarea' },
  { key: 'v_venda', label: 'Valor pretendido de venda (R$)', group: 'condicoes', type: 'money' },
  { key: 'v_aluguel', label: 'Valor mensal pretendido de aluguel (R$)', group: 'condicoes', type: 'money' },
  { key: 'v_arrendamento', label: 'Valor pretendido de arrendamento (R$)', group: 'condicoes', type: 'money', hint: 'Informe a periodicidade nas condições especiais (ex.: por ano, por safra).' },
  { key: 'condicoes', label: 'Condições especiais', group: 'condicoes', type: 'textarea' },
  { key: 'comissao', label: 'Comissão ou remuneração pela intermediação', group: 'condicoes', type: 'text', hint: 'Só entra no documento se for preenchida.' },
  { key: 'ex_prazo', label: 'Prazo da exclusividade', group: 'exclusividade', type: 'text', hint: 'Ex.: 90 (noventa) dias' },
  { key: 'ex_inicio', label: 'Data inicial da exclusividade', group: 'exclusividade', type: 'date' },
  { key: 'ex_fim', label: 'Data final da exclusividade', group: 'exclusividade', type: 'date' },
  { key: 'inicio', label: 'Data de início', group: 'prazo', type: 'date', required: true },
  { key: 'termino', label: 'Data de término', group: 'prazo', type: 'date', required: true },
  { key: 'local_cidade', label: 'Cidade', group: 'local', type: 'text', required: true },
  { key: 'local_uf', label: 'Estado (UF)', group: 'local', type: 'uf', required: true },
  { key: 'local_data', label: 'Data', group: 'local', type: 'date', required: true },
  { key: 't1_nome', label: 'Testemunha 1: nome', group: 'testemunhas', type: 'text' },
  { key: 't1_cpf', label: 'Testemunha 1: CPF', group: 'testemunhas', type: 'cpf' },
  { key: 't2_nome', label: 'Testemunha 2: nome', group: 'testemunhas', type: 'text' },
  { key: 't2_cpf', label: 'Testemunha 2: CPF', group: 'testemunhas', type: 'cpf' },
  { key: 'observacoes', label: 'Observações e cláusulas adicionais', group: 'adicionais', type: 'textarea', hint: 'Só o que as partes combinaram. Aparece como cláusula própria.' },
];
const FIELD = new Map(AD_FIELDS.map((f) => [f.key, f]));

const v = (d: AdData, k: string) => String(d[k] ?? '').trim();
const dig = (s: string) => s.replace(/\D/g, '');
export const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const dateBR = (iso?: string) => (iso && ISO.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const dateLong = (iso?: string) => (iso && ISO.test(iso) ? `${Number(iso.slice(8, 10))} de ${MES[Number(iso.slice(5, 7)) - 1]} de ${iso.slice(0, 4)}` : '');
export function fmtDocBR(s: string) {
  const d = dig(s);
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  return s.trim();
}
export const moneyBR = (s: string) => { const n = Number(s); return s && Number.isFinite(n) ? `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ''; };
export const modalitiesOf = (d: AdData): Modality[] => (Array.isArray(d.modalidades) ? d.modalidades : String(d.modalidades ?? '').split(',')).map((x: string) => x.trim()).filter((x: string): x is Modality => x in MODALITIES);

/** Limpa o que veio do formulário: só campos conhecidos, texto aparado, CPF/CNPJ e telefone formatados, valores numéricos. */
export function cleanData(raw: Record<string, unknown>): AdData {
  const out: AdData = {};
  for (const f of AD_FIELDS) {
    let s = String(raw[f.key] ?? '').trim().slice(0, f.type === 'textarea' ? 3000 : 300);
    if (!s) continue;
    if (f.type === 'doc' || f.type === 'cpf') s = fmtDocBR(s);
    if (f.type === 'money') { const n = Number(s.replace(/\s|R\$/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); s = Number.isFinite(n) && n >= 0 ? String(Math.round(n * 100) / 100) : ''; }
    if (f.type === 'uf') s = s.toUpperCase().slice(0, 2);
    if (f.type === 'email') s = s.toLowerCase();
    if (s) out[f.key] = s;
  }
  out.modalidades = modalitiesOf(raw as AdData).join(',');
  out.exclusivo = raw.exclusivo === 'sim' ? 'sim' : raw.exclusivo === 'nao' ? 'nao' : '';
  return out;
}

/** Problemas que impedem a EMISSÃO (o rascunho salva mesmo incompleto). */
export function issueErrors(d: AdData): string[] {
  const e: string[] = [];
  for (const f of AD_FIELDS) if (f.required && !v(d, f.key)) e.push(`Preencha: ${groupTitle(f.group)} — ${f.label}.`);
  const docOk = (s: string) => { const x = dig(s); return x.length === 11 ? isValidCPF(x) : x.length === 14 ? isValidCNPJ(x) : false; };
  if (v(d, 'c_doc') && !docOk(v(d, 'c_doc'))) e.push('CPF/CNPJ do contratante inválido.');
  if (v(d, 'k_doc') && !docOk(v(d, 'k_doc'))) e.push('CPF/CNPJ do contratado inválido.');
  for (const k of ['t1_cpf', 't2_cpf']) if (v(d, k) && !isValidCPF(dig(v(d, k)))) e.push(`${FIELD.get(k)!.label} inválido.`);
  for (const t of ['t1', 't2']) if (!!v(d, `${t}_nome`) !== !!v(d, `${t}_cpf`)) e.push(`${t === 't1' ? 'Testemunha 1' : 'Testemunha 2'}: informe nome e CPF, ou deixe os dois em branco.`);
  for (const k of ['c_email', 'k_email']) if (v(d, k) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v(d, k))) e.push(`${groupTitle(FIELD.get(k)!.group)} — e-mail inválido.`);
  for (const k of ['c_telefone', 'k_telefone']) if (v(d, k) && ![10, 11, 12, 13].includes(dig(v(d, k)).length)) e.push(`${groupTitle(FIELD.get(k)!.group)} — telefone inválido (use DDD + número).`);
  const mods = modalitiesOf(d);
  if (!mods.length) e.push('Selecione a finalidade: venda, locação ou arrendamento.');
  const val: Record<Modality, string> = { venda: 'v_venda', locacao: 'v_aluguel', arrendamento: 'v_arrendamento' };
  for (const m of mods) if (!(Number(v(d, val[m])) > 0)) e.push(`Informe o ${FIELD.get(val[m])!.label.replace(' (R$)', '').toLowerCase()}.`);
  if (!['sim', 'nao'].includes(v(d, 'exclusivo'))) e.push('Selecione se a autorização é com ou sem exclusividade.');
  if (v(d, 'exclusivo') === 'sim') {
    if (!v(d, 'ex_prazo')) e.push('Informe o prazo da exclusividade.');
    if (!ISO.test(v(d, 'ex_inicio')) || !ISO.test(v(d, 'ex_fim'))) e.push('Informe as datas inicial e final da exclusividade.');
    else if (v(d, 'ex_fim') <= v(d, 'ex_inicio')) e.push('A data final da exclusividade precisa ser depois da inicial.');
  }
  for (const k of ['inicio', 'termino', 'local_data', 'ex_inicio', 'ex_fim']) if (v(d, k) && !ISO.test(v(d, k))) e.push(`Data inválida: ${FIELD.get(k)!.label}.`);
  if (ISO.test(v(d, 'inicio')) && ISO.test(v(d, 'termino')) && v(d, 'termino') <= v(d, 'inicio')) e.push('A data de término precisa ser depois da data de início.');
  if (v(d, 'local_uf') && !/^[A-Z]{2}$/.test(v(d, 'local_uf'))) e.push('Estado (UF) inválido: use a sigla, ex.: BA.');
  return e;
}
export const GROUPS: Record<string, string> = {
  contratante: 'Contratante (proprietário ou representante legal)', contratado: 'Contratado (imobiliária ou corretor responsável)', imovel: 'Identificação do imóvel',
  condicoes: 'Condições comerciais', exclusividade: 'Exclusividade', prazo: 'Prazo da autorização', local: 'Local e data', testemunhas: 'Testemunhas (opcional)', adicionais: 'Observações e cláusulas adicionais (opcional)',
};
const groupTitle = (g: string) => (GROUPS[g] ?? g).replace(/ \(.*\)$/, '');

// ---------- texto do contrato (o mesmo conteúdo vai para a prévia e para o PDF) ----------
export type Block = { t: 'title' | 'h' | 'p' | 'kv' | 'li' | 'check' | 'sign' | 'center'; text?: string; k?: string; on?: boolean; lines?: string[] };
export function contractBlocks(d: AdData): Block[] {
  const b: Block[] = [];
  const kv = (k: string, key: string, fmt?: (s: string) => string) => { const s = v(d, key); if (s) b.push({ t: 'kv', k, text: fmt ? fmt(s) : s }); };
  const mods = modalitiesOf(d);
  b.push({ t: 'title', text: 'CONTRATO DE AUTORIZAÇÃO PARA PUBLICIDADE E DIVULGAÇÃO DE IMÓVEL' });
  b.push({ t: 'h', text: 'CONTRATANTE (PROPRIETÁRIO OU REPRESENTANTE LEGAL)' });
  kv('Nome completo', 'c_nome'); kv('CPF/CNPJ', 'c_doc'); kv('RG', 'c_rg'); kv('Estado civil', 'c_estado_civil'); kv('Profissão', 'c_profissao');
  kv('Endereço', 'c_endereco'); kv('Telefone', 'c_telefone'); kv('E-mail', 'c_email');
  b.push({ t: 'h', text: 'CONTRATADO (IMOBILIÁRIA OU CORRETOR RESPONSÁVEL)' });
  kv('Nome/Razão social', 'k_nome'); kv('CPF/CNPJ', 'k_doc'); kv('CRECI', 'k_creci'); kv('Endereço profissional', 'k_endereco'); kv('Telefone', 'k_telefone'); kv('E-mail', 'k_email');
  b.push({ t: 'h', text: 'IDENTIFICAÇÃO DO IMÓVEL' });
  kv('Tipo de imóvel', 'i_tipo'); kv('Endereço completo', 'i_endereco'); kv('Bairro', 'i_bairro'); kv('Cidade/UF', 'i_cidade_uf');
  kv('Matrícula do imóvel', 'i_matricula'); kv('Cartório de registro', 'i_cartorio'); kv('Descrição complementar', 'i_descricao');

  let n = 0; const cl = (title: string) => b.push({ t: 'h', text: `CLÁUSULA ${++n}ª — ${title}` });
  cl('FINALIDADE DA AUTORIZAÇÃO');
  b.push({ t: 'p', text: 'O CONTRATANTE autoriza o CONTRATADO a realizar publicidade, divulgação, promoção comercial e intermediação imobiliária do imóvel identificado neste instrumento, conforme a modalidade selecionada abaixo:' });
  for (const m of Object.keys(MODALITIES) as Modality[]) b.push({ t: 'check', on: mods.includes(m), text: MODALITIES[m] });
  b.push({ t: 'p', text: 'A autorização permite a divulgação do imóvel em meios físicos e digitais, incluindo:' });
  for (const s of ['Sites imobiliários.', 'Portais de anúncios imobiliários.', 'Redes sociais.', 'Instagram, Facebook e demais plataformas digitais.', 'WhatsApp e outros meios de comunicação.', 'Material publicitário impresso.', 'Fotografias, vídeos e visitas de interessados.']) b.push({ t: 'li', text: s });
  b.push({ t: 'p', text: 'A divulgação deverá respeitar as informações fornecidas pelo CONTRATANTE, a legislação aplicável e as condições estabelecidas neste instrumento.' });

  cl('CONDIÇÕES COMERCIAIS');
  if (mods.includes('venda')) kv('Valor pretendido de venda', 'v_venda', moneyBR);
  if (mods.includes('locacao')) kv('Valor mensal pretendido de aluguel', 'v_aluguel', moneyBR);
  if (mods.includes('arrendamento')) kv('Valor pretendido de arrendamento', 'v_arrendamento', moneyBR);
  kv('Condições especiais', 'condicoes'); kv('Comissão ou remuneração pela intermediação', 'comissao');
  b.push({ t: 'p', text: 'A comissão e as condições de pagamento deverão ser expressamente acordadas entre as partes, conforme instrumento contratual próprio ou cláusula específica.' });

  cl('EXCLUSIVIDADE');
  const ex = v(d, 'exclusivo') === 'sim';
  b.push({ t: 'check', on: !ex && v(d, 'exclusivo') === 'nao', text: 'AUTORIZAÇÃO SEM EXCLUSIVIDADE.' });
  b.push({ t: 'check', on: ex, text: 'AUTORIZAÇÃO COM EXCLUSIVIDADE.' });
  if (ex) { kv('Prazo da exclusividade', 'ex_prazo'); kv('Data inicial', 'ex_inicio', dateBR); kv('Data final', 'ex_fim', dateBR); b.push({ t: 'p', text: 'As condições da exclusividade deverão ser expressamente estabelecidas, observando a legislação aplicável.' }); }

  cl('PRAZO DA AUTORIZAÇÃO');
  kv('Data de início', 'inicio', dateBR); kv('Data de término', 'termino', dateBR);
  b.push({ t: 'p', text: 'A renovação, alteração ou encerramento da autorização deverá observar as condições acordadas entre as partes e a legislação aplicável.' });

  cl('DECLARAÇÕES DO CONTRATANTE');
  b.push({ t: 'p', text: 'O CONTRATANTE declara:' });
  for (const s of ['I. Ser proprietário do imóvel ou possuir poderes suficientes para autorizar sua divulgação e intermediação.', 'II. Que as informações fornecidas sobre o imóvel são verdadeiras, responsabilizando-se por sua exatidão.', 'III. Que autoriza a utilização das informações, fotografias e vídeos do imóvel para as finalidades de divulgação previstas neste instrumento.', 'IV. Que comunicará ao CONTRATADO eventuais alterações nas condições de comercialização ou disponibilidade do imóvel.', 'V. Que está ciente de que a autorização de publicidade não representa, por si só, a concretização de venda, locação ou arrendamento.']) b.push({ t: 'p', text: s });

  cl('PROTEÇÃO DE DADOS PESSOAIS');
  b.push({ t: 'p', text: 'As partes declaram estar cientes de que os dados pessoais fornecidos serão tratados para a execução desta autorização, cumprimento de obrigações legais e realização das atividades de divulgação e intermediação imobiliária, observadas as disposições da Lei nº 13.709/2018 (LGPD).' });
  b.push({ t: 'p', text: 'Os dados não deverão ser utilizados para finalidades incompatíveis com aquelas informadas neste instrumento.' });

  cl('DISPOSIÇÕES GERAIS');
  b.push({ t: 'p', text: 'Este instrumento formaliza a autorização para publicidade e divulgação do imóvel nas modalidades expressamente selecionadas.' });
  b.push({ t: 'p', text: 'A autorização não substitui contrato de corretagem, compromisso de compra e venda, contrato de locação ou contrato de arrendamento, quando estes forem necessários.' });
  b.push({ t: 'p', text: 'Eventuais condições adicionais deverão ser formalizadas por escrito e aceitas pelas partes.' });

  if (v(d, 'observacoes')) { cl('CONDIÇÕES ADICIONAIS'); for (const par of v(d, 'observacoes').split(/\n+/)) if (par.trim()) b.push({ t: 'p', text: par.trim() }); }

  b.push({ t: 'h', text: 'LOCAL E DATA' });
  const lugar = [v(d, 'local_cidade'), v(d, 'local_uf')].filter(Boolean).join('/');
  b.push({ t: 'p', text: [lugar, dateLong(v(d, 'local_data'))].filter(Boolean).join(', ') + '.' });

  b.push({ t: 'h', text: 'ASSINATURAS' });
  b.push({ t: 'sign', k: 'CONTRATANTE', lines: [`Nome: ${v(d, 'c_nome')}`, `CPF/CNPJ: ${v(d, 'c_doc')}`, 'Assinatura eletrônica ou digital.'] });
  b.push({ t: 'sign', k: 'CONTRATADO', lines: [`Nome: ${v(d, 'k_nome')}`, `CPF/CNPJ: ${v(d, 'k_doc')}`, `CRECI: ${v(d, 'k_creci')}`, 'Assinatura eletrônica ou digital.'] });
  for (const [t, label] of [['t1', 'TESTEMUNHA 1'], ['t2', 'TESTEMUNHA 2']] as const) if (v(d, `${t}_nome`)) b.push({ t: 'sign', k: label, lines: [`Nome: ${v(d, `${t}_nome`)}`, `CPF: ${v(d, `${t}_cpf`)}`] });
  return b;
}

/** Nome de arquivo padronizado: AUTORIZACAO_PUBLICIDADE_NOME_CLIENTE_AAAA-MM-DD.pdf (sem acento nem espaço). */
export function pdfFilename(d: AdData, date: string, suffix = '') {
  const name = v(d, 'c_nome').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 50) || 'CLIENTE';
  return `AUTORIZACAO_PUBLICIDADE_${name}_${date}${suffix}.pdf`;
}

/** O PDF traz assinatura digital embutida? (presença de /ByteRange + objeto de assinatura). Isto NÃO valida a assinatura. */
export function hasSignatureField(pdf: Buffer) {
  const s = pdf.toString('latin1');
  return /\/ByteRange\s*\[/.test(s) && /\/Type\s*\/Sig\b|\/SubFilter\s*\/(adbe\.pkcs7|ETSI\.CAdES)|\/FT\s*\/Sig\b/.test(s);
}

// ---------- PDF ----------
const hex = (h: string) => { const n = parseInt(/^#[0-9a-f]{6}$/i.test(h) ? h.slice(1) : '1f2a33', 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
export interface PdfOpts { number: string; orgName: string; logoName: string; primary: string; secondary: string; logo?: { data: Buffer; mime: string } | null; draft: boolean; generatedAt: string }

export async function renderAdPdf(d: AdData, o: PdfOpts): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.setTitle('Autorização para publicidade e divulgação de imóvel'); doc.setAuthor(o.orgName); doc.setCreator('ImobFlow'); doc.setProducer('ImobFlow'); doc.setLanguage('pt-BR');
  const reg = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const okChars = new Set(reg.getCharacterSet());
  const safe = (s: string) => [...s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\t/g, ' ')].map((ch) => (okChars.has(ch.codePointAt(0)!) ? ch : '?')).join('');
  let img: PDFImage | null = null;
  if (o.logo) { try { img = o.logo.mime === 'image/png' ? await doc.embedPng(o.logo.data) : o.logo.mime === 'image/jpeg' ? await doc.embedJpg(o.logo.data) : null; } catch { img = null; } }
  const P = hex(o.primary), S = hex(o.secondary), INK = rgb(0.12, 0.13, 0.15), MUTED = rgb(0.38, 0.4, 0.44), LINE = rgb(0.82, 0.84, 0.87);
  const W = 595.28, H = 841.89, M = 56, CW = W - 2 * M, TOP = H - 58, BOTTOM = 64;
  const pages: PDFPage[] = []; let page!: PDFPage; let y = 0;

  const wrap = (text: string, font: PDFFont, size: number, width: number) => {
    const out: string[] = [];
    for (const para of safe(text).split('\n')) {
      let line = '';
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const t = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(t, size) <= width) { line = t; continue; }
        if (line) out.push(line);
        let w = word; // palavra maior que a linha (ex.: e-mail longo): quebra por caractere
        while (font.widthOfTextAtSize(w, size) > width) { let i = w.length; while (i > 1 && font.widthOfTextAtSize(w.slice(0, i), size) > width) i--; out.push(w.slice(0, i)); w = w.slice(i); }
        line = w;
      }
      out.push(line);
    }
    return out;
  };
  const header = (p: PDFPage) => {
    let x = M;
    if (img) { const h = 34, w = Math.min(150, (img.width / img.height) * h); p.drawImage(img, { x, y: H - 30 - h, width: w, height: h }); x += w + 12; }
    else {
      // logomarca desenhada (emblema casa + infinito) e nome em duas cores
      const svg = emblemPaths(17, 15, 36, 'pdf');
      for (const m of svg.matchAll(/<path d="([^"]+)"(?: stroke-width="([\d.]+)")?/g)) p.drawSvgPath(m[1], { x, y: H - 26, borderColor: P, borderWidth: (m[2] ? Number(m[2]) / 4 : 1) * 2.2, borderLineCap: LineCapStyle.Round });
      x += 44;
      const [a, b] = splitWordmark(o.logoName || o.orgName);
      p.drawText(safe(a), { x, y: H - 50, size: 15, font: bold, color: P });
      p.drawText(safe(b), { x: x + bold.widthOfTextAtSize(safe(a), 15), y: H - 50, size: 15, font: bold, color: S });
    }
    const right = safe(o.number);
    p.drawText(right, { x: W - M - bold.widthOfTextAtSize(right, 9), y: H - 40, size: 9, font: bold, color: MUTED });
    const sub = safe('Autorização de publicidade de imóvel');
    p.drawText(sub, { x: W - M - reg.widthOfTextAtSize(sub, 8), y: H - 52, size: 8, font: reg, color: MUTED });
    p.drawRectangle({ x: M, y: H - 70, width: CW * 0.5, height: 1.6, color: P }); p.drawRectangle({ x: M + CW * 0.5, y: H - 70, width: CW * 0.5, height: 1.6, color: S });
    if (o.draft) p.drawText('RASCUNHO — SEM VALIDADE', { x: 120, y: 260, size: 46, font: bold, color: rgb(0.85, 0.2, 0.2), opacity: 0.12, rotate: degrees(40) });
  };
  const newPage = () => { page = doc.addPage([W, H]); pages.push(page); header(page); y = TOP - 36; };
  const need = (h: number) => { if (y - h < BOTTOM) newPage(); };
  newPage();

  for (const bl of contractBlocks(d)) {
    if (bl.t === 'title') {
      const lines = wrap(bl.text!, bold, 14, CW - 40); need(lines.length * 19 + 14);
      for (const l of lines) { page.drawText(l, { x: M + (CW - bold.widthOfTextAtSize(l, 14)) / 2, y, size: 14, font: bold, color: INK }); y -= 19; }
      y -= 10;
    } else if (bl.t === 'h') {
      const lines = wrap(bl.text!, bold, 10.5, CW); need(lines.length * 14 + 34);
      y -= 8; for (const l of lines) { page.drawText(l, { x: M, y, size: 10.5, font: bold, color: P }); y -= 14; }
      page.drawRectangle({ x: M, y: y + 9, width: CW, height: 0.6, color: LINE }); y -= 4;
    } else if (bl.t === 'kv') {
      const label = safe(`${bl.k}: `), lw = bold.widthOfTextAtSize(label, 10);
      const first = wrap(bl.text!, reg, 10, CW - lw), lines = first.length > 1 ? [first[0], ...wrap(first.slice(1).join(' '), reg, 10, CW)] : first;
      need(lines.length * 14);
      page.drawText(label, { x: M, y, size: 10, font: bold, color: INK });
      lines.forEach((l, i) => { page.drawText(l, { x: i ? M : M + lw, y, size: 10, font: reg, color: INK }); y -= 14; });
    } else if (bl.t === 'p' || bl.t === 'li') {
      const ind = bl.t === 'li' ? 14 : 0, lines = wrap(bl.text!, reg, 10, CW - ind); need(Math.min(lines.length, 3) * 14);
      if (bl.t === 'li') page.drawText('•', { x: M + 3, y, size: 10, font: reg, color: S });
      for (const l of lines) { need(14); page.drawText(l, { x: M + ind, y, size: 10, font: reg, color: INK }); y -= 14; }
      y -= 3;
    } else if (bl.t === 'check') {
      need(16);
      page.drawRectangle({ x: M + 2, y: y - 2, width: 10, height: 10, borderColor: INK, borderWidth: 0.8 });
      if (bl.on) page.drawText('X', { x: M + 4.1, y: y - 0.2, size: 9, font: bold, color: INK });
      page.drawText(safe(bl.text!), { x: M + 20, y, size: 10, font: bl.on ? bold : reg, color: INK }); y -= 16;
    } else if (bl.t === 'sign') {
      const h = 40 + bl.lines!.length * 13; need(h);
      y -= 26; page.drawRectangle({ x: M, y: y + 10, width: 260, height: 0.8, color: INK });
      page.drawText(safe(bl.k!), { x: M, y, size: 9.5, font: bold, color: INK }); y -= 13;
      for (const l of bl.lines!) { page.drawText(safe(l), { x: M, y, size: 9.5, font: l.startsWith('Assinatura') ? reg : reg, color: l.startsWith('Assinatura') ? MUTED : INK }); y -= 13; }
    }
  }
  const total = pages.length;
  pages.forEach((p, i) => {
    const t = safe(`Página ${i + 1} de ${total}`), g = safe(`${o.number} · gerado em ${o.generatedAt}${o.draft ? ' · RASCUNHO' : ''}`);
    p.drawRectangle({ x: M, y: 44, width: CW, height: 0.5, color: LINE });
    p.drawText(g, { x: M, y: 30, size: 8, font: reg, color: MUTED });
    p.drawText(t, { x: W - M - reg.widthOfTextAtSize(t, 8), y: 30, size: 8, font: reg, color: MUTED });
  });
  return Buffer.from(await doc.save());
}

/** Prévia em HTML com o mesmo conteúdo do PDF (para conferir antes de emitir). */
export function contractHtml(d: AdData): string {
  const e = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
  return contractBlocks(d).map((b) => {
    switch (b.t) {
      case 'title': return `<h1>${e(b.text)}</h1>`;
      case 'h': return `<h2>${e(b.text)}</h2>`;
      case 'kv': return `<p class="kv"><b>${e(b.k)}:</b> ${e(b.text)}</p>`;
      case 'li': return `<p class="li">• ${e(b.text)}</p>`;
      case 'check': return `<p class="ck"><span>${b.on ? 'X' : '&nbsp;'}</span> ${b.on ? `<b>${e(b.text)}</b>` : e(b.text)}</p>`;
      case 'sign': return `<div class="sg"><hr><b>${e(b.k)}</b>${b.lines!.map((l) => `<br>${e(l)}`).join('')}</div>`;
      default: return `<p>${e(b.text)}</p>`;
    }
  }).join('\n');
}
