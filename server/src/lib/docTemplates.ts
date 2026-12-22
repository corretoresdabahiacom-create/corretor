// Modelos de contrato (texto próprio, simples, na estrutura de cláusulas dos modelos publicados pelos Conselhos de Corretores de Imóveis).
// IMPORTANTE: são MODELOS. Não substituem a análise de advogado nem os modelos oficiais do seu CRECI; revise antes de assinar.
// Fontes consultadas em 18/11/2026: CRECI-PB (Canal do Corretor > Modelos de Contratos) e kit do CRECI-MS. Nenhum conselho publica modelo de avaliação:
// o de avaliação foi escrito aqui, com base no Parecer Técnico de Avaliação Mercadológica (PTAM) do sistema COFECI/CRECI.
export type FieldType = 'text' | 'textarea' | 'money' | 'number' | 'date' | 'select';
export interface Field { key: string; label: string; type: FieldType; group: string; options?: [string, string][]; default?: string; hint?: string; required?: boolean }
export type Category = 'corretagem' | 'locacao' | 'venda' | 'arrendamento' | 'avaliacao';
export interface Template { key: string; title: string; category: Category; version: number; summary: string; sides: { a: string; b: string }; fields: Field[]; warnings: string[]; build: (d: Data) => string }
export type Data = Record<string, string | undefined>;

export const SOURCES = [
  { name: 'CRECI-PB — Canal do Corretor > Modelos de Contratos/Documentos', url: 'https://creci-pb.gov.br/canal-do-corretor/modelos-de-contratos/' },
  { name: 'CRECI-MS — Kit do Corretor de Imóveis', url: 'https://crecims.gov.br/docs/modelosdecontratos/kit_do_corretor.pdf' },
];
export const SOURCE_CHECKED = '2026-11-18';

// ---------- formatação ----------
const U = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const T = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const H = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
function ate999(n: number): string {
  if (n === 0) return ''; if (n === 100) return 'cem';
  const c = Math.floor(n / 100), r = n % 100, parts: string[] = [];
  if (c) parts.push(H[c]);
  if (r) parts.push(r < 20 ? U[r] : T[Math.floor(r / 10)] + (r % 10 ? ' e ' + U[r % 10] : ''));
  return parts.join(' e ');
}
export function numeroExtenso(n: number): string {
  if (n === 0) return 'zero';
  const g: [number, string, string][] = [[1e9, 'bilhão', 'bilhões'], [1e6, 'milhão', 'milhões'], [1e3, 'mil', 'mil']];
  const parts: { txt: string; q: number }[] = []; let rest = n;
  for (const [v, sg, pl] of g) { const q = Math.floor(rest / v); if (q) { parts.push({ txt: v === 1e3 && q === 1 ? 'mil' : `${ate999(q)} ${q === 1 ? sg : pl}`, q }); rest %= v; } }
  if (rest) parts.push({ txt: ate999(rest), q: rest });
  // "e" antes da última parte quando ela é menor que 100 ou centena redonda: "mil e um", "um milhão e duzentos mil"
  return parts.map((p, i) => (i > 0 && i === parts.length - 1 && (p.q < 100 || p.q % 100 === 0) ? 'e ' : '') + p.txt).join(' ');
}
export function reaisExtenso(v: number): string {
  const cents = Math.round(v * 100), r = Math.floor(cents / 100), c = cents % 100;
  const reais = r ? `${numeroExtenso(r)} ${r === 1 ? 'real' : (r % 1e6 === 0 ? 'de reais' : 'reais')}` : '';
  const cent = c ? `${numeroExtenso(c)} ${c === 1 ? 'centavo' : 'centavos'}` : '';
  return [reais, cent].filter(Boolean).join(' e ') || 'zero real';
}
const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export function dataExtenso(iso?: string) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? ''); return m ? `${Number(m[3])} de ${MES[Number(m[2]) - 1]} de ${m[1]}` : '____ de ____________ de ______'; }
const BL = '________________';
function addMonthsISO(iso: string | undefined, n: number) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? ''); if (!m || !Number.isFinite(n)) return undefined;
  const t = new Date(Date.UTC(+m[1], +m[2] - 1 + n, +m[3])); // fim = dia anterior ao aniversário
  t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10);
}
const s = (d: Data, k: string) => (d[k]?.trim() ? d[k]!.trim() : BL);
const has = (d: Data, k: string) => !!d[k]?.trim();
export function money(d: Data, k: string) { const n = Number(d[k]); return Number.isFinite(n) && has(d, k) ? `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (${reaisExtenso(n)})` : `R$ ${BL}`; }
const pct = (d: Data, k: string) => { const n = Number(d[k]); return Number.isFinite(n) && has(d, k) ? `${n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% (${numeroExtenso(Math.trunc(n))}${n % 1 ? ' vírgula ' + String(n.toFixed(2).split('.')[1]).replace(/0+$/, '') : ''} por cento)` : `____%`; };
const dt = (d: Data, k: string) => dataExtenso(d[k]);

function party(d: Data, p: string, papel: string) {
  return `${s(d, p + '_nome').toUpperCase()}, ${has(d, p + '_qualif') ? d[p + '_qualif']!.trim() + ', ' : ''}inscrito(a) no CPF/CNPJ sob o nº ${s(d, p + '_doc')}, residente/sediado(a) em ${s(d, p + '_end')}${has(d, p + '_contato') ? `, contato: ${d[p + '_contato']}` : ''}, doravante denominado(a) ${papel}`;
}
const corretor = (d: Data) => `${s(d, 'corretor_nome').toUpperCase()}, corretor(a) de imóveis inscrito(a) no CRECI sob o nº ${s(d, 'corretor_creci')}${has(d, 'imob_nome') ? `, vinculado(a) à ${d.imob_nome}${has(d, 'imob_cnpj') ? `, CNPJ ${d.imob_cnpj}` : ''}` : ''}, doravante denominado(a) CORRETOR(A)`;
const foro = (d: Data) => `As partes elegem o foro da comarca de ${s(d, 'foro')} para dirimir qualquer dúvida deste contrato, com renúncia a qualquer outro, por mais privilegiado que seja.`;

function compose(titulo: string, preambulo: string, clauses: [string, string][], d: Data, assinaturas: string[], testemunhas = true) {
  const body = clauses.map(([t, x], i) => `CLÁUSULA ${i + 1}ª — ${t.toUpperCase()}\n${x.trim()}`).join('\n\n');
  const sign = assinaturas.map((a) => `\n\n______________________________________\n${a}`).join('');
  const wit = testemunhas ? `\n\nTestemunhas:\n\n1) ______________________________  CPF: ______________\n\n2) ______________________________  CPF: ______________` : '';
  return `${titulo.toUpperCase()}\n\n${preambulo.trim()}\n\n${body}\n\nE, por estarem de acordo, as partes assinam este contrato em 2 (duas) vias de igual teor, na presença das testemunhas.\n\n${s(d, 'cidade')}, ${dt(d, 'data')}.${sign}${wit}\n`;
}

// ---------- campos reutilizáveis ----------
const partyFields = (p: string, label: string, group = label): Field[] => [
  { key: `${p}_nome`, label: `${label}: nome completo / razão social`, type: 'text', group, required: true },
  { key: `${p}_doc`, label: `${label}: CPF / CNPJ`, type: 'text', group, required: true },
  { key: `${p}_qualif`, label: `${label}: nacionalidade, estado civil e profissão`, type: 'text', group, hint: 'Ex.: brasileiro, casado, empresário' },
  { key: `${p}_end`, label: `${label}: endereço completo`, type: 'text', group },
  { key: `${p}_contato`, label: `${label}: telefone / e-mail`, type: 'text', group },
];
const corretorFields: Field[] = [
  { key: 'corretor_nome', label: 'Corretor(a): nome', type: 'text', group: 'Corretor', required: true },
  { key: 'corretor_creci', label: 'Corretor(a): CRECI', type: 'text', group: 'Corretor', required: true },
  { key: 'imob_nome', label: 'Imobiliária (se houver)', type: 'text', group: 'Corretor' },
  { key: 'imob_cnpj', label: 'CNPJ da imobiliária', type: 'text', group: 'Corretor' },
];
const fechamento: Field[] = [
  { key: 'cidade', label: 'Cidade de assinatura', type: 'text', group: 'Fechamento' },
  { key: 'data', label: 'Data de assinatura', type: 'date', group: 'Fechamento' },
  { key: 'foro', label: 'Foro (comarca)', type: 'text', group: 'Fechamento' },
];
const imovelFields: Field[] = [
  { key: 'imovel_desc', label: 'Descrição e endereço do imóvel', type: 'textarea', group: 'Imóvel', required: true },
  { key: 'matricula', label: 'Matrícula nº / cartório de registro', type: 'text', group: 'Imóvel' },
  { key: 'inscricao', label: 'Inscrição municipal (IPTU) / ITR', type: 'text', group: 'Imóvel' },
];
const sn: [string, string][] = [['sim', 'Sim'], ['nao', 'Não']];
const imovelTxt = (d: Data) => `${s(d, 'imovel_desc')}${has(d, 'matricula') ? `, matrícula/cartório: ${d.matricula}` : ''}${has(d, 'inscricao') ? `, inscrição: ${d.inscricao}` : ''}`;

// ---------- corretagem (autorização + prestação de serviço) ----------
type Fin = 'venda' | 'locacao' | 'arrendamento';
const FIN: Record<Fin, { titulo: string; verbo: string; preco: string; precoLabel: string; comLabel: string; comTxt: (d: Data) => string }> = {
  venda: { titulo: 'Contrato de Prestação de Serviços de Corretagem Imobiliária — Venda', verbo: 'venda', preco: 'valor_pedido', precoLabel: 'Preço de venda pedido (R$)',
    comLabel: 'Comissão (% sobre o preço efetivo da venda)', comTxt: (d) => `Pelo resultado útil da intermediação, o CONTRATANTE pagará ao CORRETOR(A) comissão de ${pct(d, 'comissao')} sobre o valor efetivamente praticado na venda, devida quando for assinada a promessa ou escritura de compra e venda, ou recebido o sinal, e paga ${s(d, 'pagamento_comissao')}.` },
  locacao: { titulo: 'Contrato de Prestação de Serviços de Corretagem Imobiliária — Locação', verbo: 'locação', preco: 'valor_pedido', precoLabel: 'Aluguel mensal pedido (R$)',
    comLabel: 'Comissão (% sobre o aluguel, ou nº de aluguéis)', comTxt: (d) => `Pela intermediação que resultar em contrato de locação assinado, o CONTRATANTE pagará ao CORRETOR(A) comissão de ${s(d, 'comissao')}, devida na assinatura do contrato de locação e paga ${s(d, 'pagamento_comissao')}.` },
  arrendamento: { titulo: 'Contrato de Prestação de Serviços de Corretagem Imobiliária — Arrendamento', verbo: 'arrendamento', preco: 'valor_pedido', precoLabel: 'Renda de arrendamento pedida (R$ por ano)',
    comLabel: 'Comissão (% sobre a renda ou valor fixo)', comTxt: (d) => `Pela intermediação que resultar em contrato de arrendamento assinado, o CONTRATANTE pagará ao CORRETOR(A) comissão de ${s(d, 'comissao')}, devida na assinatura do contrato de arrendamento e paga ${s(d, 'pagamento_comissao')}.` },
};
function corretagem(kind: Fin): Template {
  const f = FIN[kind];
  return {
    key: `corretagem_${kind}`, title: f.titulo, category: 'corretagem', version: 1,
    summary: `Autoriza o corretor a intermediar a ${f.verbo}, com prazo, comissão, exclusividade opcional e permissão para anunciar em sites e redes sociais.`,
    sides: { a: 'Contratante (proprietário)', b: 'Contratante (proprietário)' },
    warnings: ['Para anunciar publicamente o imóvel é preciso autorização por escrito do proprietário (Lei 6.530/78): a cláusula de divulgação cumpre isso.', 'Se o imóvel tem mais de um proprietário (ou cônjuge), todos devem assinar.'],
    fields: [
      ...partyFields('a', 'Contratante'), ...corretorFields, ...imovelFields,
      { key: 'valor_pedido', label: f.precoLabel, type: 'money', group: 'Condições', required: true },
      { key: 'condicoes', label: 'Condições aceitas (financiamento, permuta, FGTS…)', type: 'text', group: 'Condições' },
      { key: 'comissao', label: f.comLabel, type: 'text', group: 'Condições', required: true },
      { key: 'pagamento_comissao', label: 'Forma de pagamento da comissão', type: 'text', group: 'Condições', default: 'à vista, por PIX ou transferência bancária' },
      { key: 'prazo_dias', label: 'Prazo da autorização (dias)', type: 'number', group: 'Condições', default: '90' },
      { key: 'prazo_renova', label: 'Renovar sozinha ao fim do prazo?', type: 'select', group: 'Condições', options: sn, default: 'nao' },
      { key: 'exclusividade', label: 'Exclusividade', type: 'select', group: 'Condições', options: [['nao', 'Sem exclusividade'], ['sim', 'Com exclusividade']], default: 'nao' },
      { key: 'protecao_dias', label: 'Proteção após o prazo (dias)', type: 'number', group: 'Condições', default: '180', hint: 'Comissão se fechar com cliente apresentado pelo corretor.' },
      { key: 'divulgar_endereco', label: 'Divulgar o endereço exato nos anúncios?', type: 'select', group: 'Divulgação', options: sn, default: 'nao' },
      { key: 'divulgar_valor', label: 'Divulgar o valor nos anúncios?', type: 'select', group: 'Divulgação', options: sn, default: 'sim' },
      { key: 'divulgar_placa', label: 'Colocar placa no imóvel?', type: 'select', group: 'Divulgação', options: sn, default: 'sim' },
      ...fechamento,
    ],
    build: (d) => compose(f.titulo,
      `Pelo presente instrumento particular, de um lado ${party(d, 'a', 'CONTRATANTE')}; e, de outro, ${corretor(d)}, têm entre si justo e contratado o seguinte:`,
      [
        ['Objeto', `O CONTRATANTE autoriza o(a) CORRETOR(A) a intermediar a ${f.verbo} do imóvel: ${imovelTxt(d)}, declarando ser o legítimo proprietário/possuidor e ter poderes para contratar.`],
        ['Valor e condições', `O imóvel será oferecido por ${money(d, 'valor_pedido')}${has(d, 'condicoes') ? `, aceitando-se: ${d.condicoes}` : ''}. Qualquer proposta será levada ao CONTRATANTE por escrito, e só vale após a sua aceitação expressa.`],
        ['Prazo', `Esta autorização vale por ${s(d, 'prazo_dias')} dias a partir da assinatura. ${d.prazo_renova === 'sim' ? 'Passado o prazo, renova-se automaticamente por igual período, salvo aviso escrito em contrário.' : 'Passado o prazo, não se renova automaticamente.'}`],
        ['Exclusividade', d.exclusividade === 'sim'
          ? `A autorização é concedida COM EXCLUSIVIDADE. Durante o prazo, o CONTRATANTE não contratará outro corretor e encaminhará ao(à) CORRETOR(A) todo interessado que o procurar. Se o negócio for fechado nesse período, mesmo sem a participação do(a) CORRETOR(A), a comissão será devida por inteiro, salvo se ficar comprovada a inércia ou ociosidade do(a) CORRETOR(A) (art. 726 do Código Civil).`
          : `A autorização é concedida SEM EXCLUSIVIDADE: o CONTRATANTE pode contratar outros corretores. A comissão é devida a quem aproximar as partes e levar à conclusão do negócio. Se o CONTRATANTE fechar o negócio diretamente, sem a participação do(a) CORRETOR(A), nada lhe será devido.`],
        ['Remuneração', `${f.comTxt(d)} Se, em até ${s(d, 'protecao_dias')} dias após o fim do prazo ou da rescisão, o negócio for fechado com pessoa apresentada pelo(a) CORRETOR(A) durante a vigência, a comissão continua devida. O(A) CORRETOR(A) não receberá valores do negócio sem recibo e com ciência do CONTRATANTE.`],
        ['Autorização de divulgação', `O CONTRATANTE AUTORIZA, por escrito, a divulgação do imóvel em site próprio da imobiliária, portais imobiliários, redes sociais (como Instagram, Facebook, YouTube e TikTok), aplicativos de mensagem, listas de transmissão e materiais impressos${d.divulgar_placa === 'nao' ? '' : ', inclusive com placa no imóvel'}, usando fotos, vídeos, plantas e descrição do imóvel. ${d.divulgar_valor === 'nao' ? 'O valor não será divulgado.' : 'O valor poderá ser divulgado.'} ${d.divulgar_endereco === 'sim' ? 'O endereço exato poderá ser divulgado.' : 'O endereço exato NÃO será divulgado: apenas bairro e cidade.'} O CONTRATANTE declara ter direito sobre as imagens fornecidas e autoriza o seu uso para esse fim. Nome, telefone e dados pessoais do CONTRATANTE não serão divulgados. A autorização pode ser revogada por escrito e o(a) CORRETOR(A) retirará os anúncios em até 5 dias úteis.`],
        ['Obrigações do corretor', `O(A) CORRETOR(A) executará a mediação com diligência e prudência, prestará ao CONTRATANTE as informações sobre o andamento dos negócios e sobre os riscos que conhecer, e cumprirá o Código de Ética Profissional (art. 723 do Código Civil).`],
        ['Obrigações do contratante', `O CONTRATANTE fornecerá informações verdadeiras e os documentos do imóvel (matrícula atualizada, IPTU, certidões, condomínio) e informará ônus, dívidas, ações judiciais e problemas conhecidos. Responde pela veracidade do que declarar.`],
        ['Proteção de dados', `Os dados pessoais serão usados só para executar este contrato e divulgar o imóvel, e compartilhados apenas com interessados, instituições financeiras e portais quando necessário, conforme a Lei 13.709/2018 (LGPD). O CONTRATANTE pode pedir acesso, correção ou exclusão dos seus dados.`],
        ['Rescisão', `Qualquer parte pode rescindir por escrito, com aviso de 5 dias. Na autorização com exclusividade, a rescisão antes do prazo não afasta a comissão sobre negócio fechado no prazo e na proteção da Cláusula 5ª.`],
        ['Foro', foro(d)],
      ], d, ['CONTRATANTE: ' + s(d, 'a_nome'), 'CORRETOR(A): ' + s(d, 'corretor_nome') + ' — CRECI ' + s(d, 'corretor_creci')]),
  };
}

// ---------- locação ----------
const garantiaTxt = (d: Data) => ({
  fiador: `A garantia é FIANÇA, prestada por ${s(d, 'garantia_detalhe')}, que se obriga como devedor solidário, com renúncia ao benefício de ordem, até a efetiva devolução do imóvel, inclusive após eventual prorrogação por prazo indeterminado.`,
  caucao: `A garantia é CAUÇÃO em dinheiro de ${money(d, 'garantia_valor')} (limitada a 3 aluguéis), depositada em caderneta de poupança em nome do LOCADOR, e devolvida com os rendimentos ao fim da locação, descontados débitos.`,
  seguro: `A garantia é SEGURO-FIANÇA LOCATÍCIA: ${s(d, 'garantia_detalhe')}. O LOCATÁRIO pagará os prêmios e, se a apólice for cancelada, apresentará nova garantia em 30 dias.`,
  titulo: `A garantia é TÍTULO DE CAPITALIZAÇÃO: ${s(d, 'garantia_detalhe')}.`,
  nenhuma: `A locação é feita SEM GARANTIA. O LOCADOR poderá cobrar o aluguel e demais encargos em atraso por todos os meios legais, e a falta de pagamento autoriza a ação de despejo.`,
} as Record<string, string>)[d.garantia ?? 'nenhuma'];

const locFields = (comercial: boolean): Field[] => [
  ...partyFields('a', 'Locador'), ...partyFields('b', 'Locatário'), ...imovelFields,
  { key: 'destinacao', label: 'Destinação do imóvel', type: 'text', group: 'Condições', default: comercial ? 'atividade comercial: ' : 'moradia do LOCATÁRIO e família' },
  { key: 'inicio', label: 'Início da locação', type: 'date', group: 'Condições', required: true },
  { key: 'meses', label: 'Prazo (meses)', type: 'number', group: 'Condições', default: comercial ? '60' : '30', required: true },
  { key: 'valor_aluguel', label: 'Aluguel mensal (R$)', type: 'money', group: 'Condições', required: true },
  { key: 'dia_venc', label: 'Dia de vencimento', type: 'number', group: 'Condições', default: '5' },
  { key: 'forma_pag', label: 'Forma de pagamento', type: 'text', group: 'Condições', default: 'PIX ou depósito na conta indicada pelo LOCADOR' },
  { key: 'indice', label: 'Índice de reajuste anual', type: 'select', group: 'Condições', options: [['IGP-M', 'IGP-M'], ['IPCA', 'IPCA'], ['INPC', 'INPC'], ['IGP-DI', 'IGP-DI']], default: 'IGP-M' },
  { key: 'multa_atraso', label: 'Multa por atraso (%)', type: 'number', group: 'Condições', default: '10' },
  { key: 'juros_mes', label: 'Juros por atraso (% ao mês)', type: 'number', group: 'Condições', default: '1' },
  { key: 'encargos', label: 'Encargos por conta do locatário', type: 'text', group: 'Condições', default: 'IPTU, condomínio ordinário, água, luz, gás e internet' },
  { key: 'garantia', label: 'Garantia', type: 'select', group: 'Garantia', options: [['nenhuma', 'Sem garantia'], ['fiador', 'Fiador'], ['caucao', 'Caução em dinheiro'], ['seguro', 'Seguro-fiança'], ['titulo', 'Título de capitalização']], default: 'nenhuma', hint: 'A lei permite uma só modalidade (Lei 8.245/91, art. 37).' },
  { key: 'garantia_detalhe', label: 'Dados do fiador / apólice / título', type: 'textarea', group: 'Garantia' },
  { key: 'garantia_valor', label: 'Valor da caução (R$)', type: 'money', group: 'Garantia' },
  { key: 'vistoria', label: 'Imóvel entregue conforme vistoria anexa?', type: 'select', group: 'Condições', options: sn, default: 'sim' },
  ...fechamento,
];
function locacao(comercial: boolean): Template {
  const titulo = comercial ? 'Contrato de Locação Comercial de Imóvel' : 'Contrato de Locação Residencial de Imóvel';
  return {
    key: comercial ? 'locacao_comercial' : 'locacao_residencial', title: titulo, category: 'locacao', version: 1,
    summary: comercial ? 'Locação para uso comercial, com reajuste anual, encargos, garantia e multa proporcional.' : 'Locação para moradia, com garantia (fiador, caução, seguro, título ou sem garantia), reajuste anual e multa proporcional.',
    sides: { a: 'Locador (proprietário)', b: 'Locatário (inquilino)' },
    warnings: [comercial ? 'Locação comercial por 5 anos ou mais, com atividade no mesmo ramo por 3 anos, dá direito à ação renovatória (Lei 8.245/91, art. 51): confirme com advogado.' : 'Locação residencial por 30 meses ou mais termina no prazo sem aviso; por menos, vira prazo indeterminado se o locatário continuar.', 'Confirme se há cônjuge a assinar e a regularidade do imóvel.'],
    fields: locFields(comercial),
    build: (d) => compose(titulo,
      `Pelo presente instrumento particular, de um lado ${party(d, 'a', 'LOCADOR')}; e, de outro, ${party(d, 'b', 'LOCATÁRIO')}, ajustam a locação do imóvel descrito abaixo, conforme a Lei 8.245/91 e as cláusulas seguintes:`,
      [
        ['Objeto', `O LOCADOR dá em locação ao LOCATÁRIO o imóvel: ${imovelTxt(d)}. ${d.vistoria === 'nao' ? 'O LOCATÁRIO declara ter vistoriado o imóvel e recebê-lo no estado em que se encontra.' : 'O imóvel é entregue conforme o termo de vistoria anexo, que faz parte deste contrato.'}`],
        ['Destinação', `O imóvel destina-se exclusivamente a ${s(d, 'destinacao')}. É proibido mudar a destinação, sublocar, ceder ou emprestar o imóvel sem consentimento escrito do LOCADOR.`],
        ['Prazo', `A locação vale por ${s(d, 'meses')} meses, de ${dt(d, 'inicio')} a ${dataExtenso(addMonthsISO(d.inicio, Number(d.meses)))}. Ao término, o LOCATÁRIO devolve o imóvel, salvo prorrogação por escrito. Se continuar no imóvel sem oposição do LOCADOR por mais de 30 dias após o prazo, a locação passa a vigorar por prazo indeterminado, com as mesmas condições.`],
        ['Aluguel', `O aluguel mensal é de ${money(d, 'valor_aluguel')}, pago até o dia ${s(d, 'dia_venc')} de cada mês, por ${s(d, 'forma_pag')}. O pagamento de um mês não quita os anteriores.`],
        ['Reajuste', `O aluguel será reajustado a cada 12 meses pela variação acumulada do ${s(d, 'indice')} no período, ou, se extinto, por índice que o substitua.`],
        ['Atraso', `O atraso gera multa de ${pct(d, 'multa_atraso')} sobre o valor devido, juros de ${s(d, 'juros_mes')}% ao mês e correção monetária pelo índice do reajuste. Cobrança por advogado acarreta honorários, na forma da lei.`],
        ['Encargos', `São por conta do LOCATÁRIO, durante a locação: ${s(d, 'encargos')}. As despesas extraordinárias de condomínio e as de estrutura do imóvel são do LOCADOR. O LOCATÁRIO entregará, quando pedido, os comprovantes de pagamento.`],
        ['Garantia', garantiaTxt(d)],
        ['Conservação e obras', `O LOCATÁRIO conservará o imóvel e o devolverá limpo e no estado em que o recebeu, salvo desgaste normal de uso. Reparos de danos causados por ele são por sua conta. Obras e benfeitorias dependem de autorização escrita do LOCADOR; as úteis e necessárias autorizadas serão indenizadas, e as voluptuárias poderão ser retiradas se não danificarem o imóvel.`],
        ['Rescisão', `Se o LOCATÁRIO devolver o imóvel antes do fim do prazo, pagará multa equivalente a 3 aluguéis, proporcional ao tempo que falta para o término (art. 4º da Lei 8.245/91). A multa não é devida se a devolução decorrer de transferência de trabalho, nos termos da lei. A falta de pagamento ou o descumprimento de cláusula autoriza o LOCADOR a rescindir e pedir o despejo.`],
        ['Venda e preferência', `Em caso de venda do imóvel, o LOCATÁRIO terá preferência em igualdade de condições (art. 27 da Lei 8.245/91). A venda não rescinde a locação, se este contrato tiver cláusula de vigência registrada na matrícula; caso contrário, o adquirente poderá denunciá-la no prazo legal.`],
        ['Vistoria', `O LOCADOR poderá vistoriar o imóvel mediante aviso prévio, e na devolução será feita nova vistoria. As chaves só se consideram entregues após a vistoria de saída.`],
        ['Foro', foro(d)],
      ], d, ['LOCADOR: ' + s(d, 'a_nome'), 'LOCATÁRIO: ' + s(d, 'b_nome')]),
  };
}

const temporada: Template = {
  key: 'locacao_temporada', title: 'Contrato de Locação por Temporada', category: 'locacao', version: 1,
  summary: 'Locação de curta duração (até 90 dias) para lazer ou férias, com diária/total, caução e regras de uso.',
  sides: { a: 'Locador (proprietário)', b: 'Locatário (hóspede)' },
  warnings: ['A locação por temporada não pode passar de 90 dias (Lei 8.245/91, art. 48). Depois disso segue as regras da locação comum.', 'Confira as regras do condomínio e a legislação local sobre hospedagem.'],
  fields: [
    ...partyFields('a', 'Locador'), ...partyFields('b', 'Locatário'), ...imovelFields,
    { key: 'entrada', label: 'Entrada (check-in)', type: 'date', group: 'Condições', required: true },
    { key: 'saida', label: 'Saída (check-out)', type: 'date', group: 'Condições', required: true },
    { key: 'horario', label: 'Horários (entrada / saída)', type: 'text', group: 'Condições', default: 'entrada a partir das 14h e saída até as 11h' },
    { key: 'pessoas', label: 'Máximo de pessoas', type: 'number', group: 'Condições', default: '4' },
    { key: 'valor_total', label: 'Valor total da temporada (R$)', type: 'money', group: 'Condições', required: true },
    { key: 'sinal', label: 'Sinal / reserva (R$)', type: 'money', group: 'Condições' },
    { key: 'caucao', label: 'Caução de danos (R$)', type: 'money', group: 'Condições' },
    { key: 'incluso', label: 'O que está incluso', type: 'text', group: 'Condições', default: 'água, luz, internet e taxa de limpeza final' },
    ...fechamento,
  ],
  build: (d) => compose('Contrato de Locação por Temporada',
    `Pelo presente instrumento, de um lado ${party(d, 'a', 'LOCADOR')}; e, de outro, ${party(d, 'b', 'LOCATÁRIO')}, ajustam a locação por temporada, conforme os arts. 48 a 50 da Lei 8.245/91:`,
    [
      ['Objeto', `Locação do imóvel ${imovelTxt(d)}, mobiliado ou não conforme combinado, para fins de lazer/descanso.`],
      ['Período', `De ${dt(d, 'entrada')} a ${dt(d, 'saida')}, com ${s(d, 'horario')}. Terminado o período, o imóvel será devolvido, sem necessidade de aviso.`],
      ['Pessoas', `O imóvel poderá ser ocupado por, no máximo, ${s(d, 'pessoas')} pessoas, sendo proibidas festas e eventos sem autorização.`],
      ['Valor', `O valor total é de ${money(d, 'valor_total')}${has(d, 'sinal') ? `, sendo ${money(d, 'sinal')} pagos como sinal/reserva e o saldo até a entrada` : ', pago integralmente antes da entrada'}. Está incluso: ${s(d, 'incluso')}.`],
      ['Caução', has(d, 'caucao') ? `O LOCATÁRIO deposita caução de ${money(d, 'caucao')}, devolvida em até 5 dias após a saída, descontados danos e débitos apurados em vistoria.` : 'Não há caução, mas o LOCATÁRIO responde por danos ao imóvel e aos móveis.'],
      ['Regras de uso', 'O LOCATÁRIO cumprirá o regulamento do condomínio e a lei do silêncio, cuidará do imóvel e dos móveis e responde pelos seus convidados. Animais só com autorização. É proibido sublocar.'],
      ['Desistência', 'Em caso de desistência, o sinal não é devolvido, salvo se o LOCADOR conseguir nova locação para o mesmo período.'],
      ['Foro', foro(d)],
    ], d, ['LOCADOR: ' + s(d, 'a_nome'), 'LOCATÁRIO: ' + s(d, 'b_nome')], false),
};

// ---------- compra e venda ----------
const compraVenda: Template = {
  key: 'compra_venda', title: 'Contrato Particular de Compromisso de Compra e Venda de Imóvel', category: 'venda', version: 1,
  summary: 'Compra e venda de imóvel com sinal (arras), pagamento à vista, parcelado ou financiado, posse, tributos e escritura.',
  sides: { a: 'Vendedor', b: 'Comprador' },
  warnings: ['Antes de assinar, peça matrícula atualizada (com certidão de ônus), certidões pessoais e do imóvel, e quitação de IPTU e condomínio.', 'A propriedade só se transfere com o registro da escritura na matrícula. Se um vendedor for casado, o cônjuge também assina.', 'Em financiamento bancário, o contrato do banco prevalece sobre as condições que dependem dele.'],
  fields: [
    ...partyFields('a', 'Vendedor'), ...partyFields('b', 'Comprador'), ...imovelFields,
    { key: 'preco', label: 'Preço total (R$)', type: 'money', group: 'Pagamento', required: true },
    { key: 'forma', label: 'Forma de pagamento', type: 'select', group: 'Pagamento', options: [['vista', 'À vista'], ['parcelado', 'Parcelado direto com o vendedor'], ['financiamento', 'Com financiamento bancário']], default: 'vista' },
    { key: 'sinal', label: 'Sinal / arras (R$)', type: 'money', group: 'Pagamento' },
    { key: 'detalhe_pag', label: 'Saldo: datas, parcelas, financiamento / FGTS', type: 'textarea', group: 'Pagamento' },
    { key: 'posse', label: 'Entrega da posse', type: 'text', group: 'Condições', default: 'na quitação do preço (ou na liberação do financiamento)' },
    { key: 'escritura_dias', label: 'Prazo para escritura (dias)', type: 'number', group: 'Condições', default: '60' },
    { key: 'despesas', label: 'ITBI, escritura e registro por conta de', type: 'select', group: 'Condições', options: [['comprador', 'Comprador'], ['vendedor', 'Vendedor'], ['metade', 'Divididos']], default: 'comprador' },
    { key: 'multa', label: 'Multa por descumprimento (%)', type: 'number', group: 'Condições', default: '10' },
    { key: 'corretor_nome', label: 'Corretor(a) que intermediou', type: 'text', group: 'Corretor' },
    { key: 'corretor_creci', label: 'CRECI do corretor', type: 'text', group: 'Corretor' },
    { key: 'comissao', label: 'Comissão de corretagem (valor ou %) e quem paga', type: 'text', group: 'Corretor' },
    ...fechamento,
  ],
  build: (d) => compose('Contrato Particular de Compromisso de Compra e Venda de Imóvel',
    `Pelo presente instrumento, de um lado ${party(d, 'a', 'VENDEDOR')}; e, de outro, ${party(d, 'b', 'COMPRADOR')}, ajustam a compra e venda do imóvel descrito abaixo, mediante as cláusulas seguintes:`,
    [
      ['Objeto', `O VENDEDOR vende ao COMPRADOR o imóvel: ${imovelTxt(d)}, declarando que é de sua propriedade, livre e desembaraçado de ônus, dívidas, penhoras e ações, salvo o que constar expressamente neste contrato.`],
      ['Preço', `O preço total é de ${money(d, 'preco')}.`],
      ['Pagamento', `${d.forma === 'parcelado' ? 'O pagamento será parcelado diretamente ao VENDEDOR' : d.forma === 'financiamento' ? 'O pagamento será feito com recursos próprios e financiamento bancário, que depende da aprovação do crédito pelo banco' : 'O pagamento será à vista'}${has(d, 'sinal') ? `. O COMPRADOR paga, neste ato, ${money(d, 'sinal')} a título de SINAL (arras confirmatórias), que será abatido do preço` : ''}. ${has(d, 'detalhe_pag') ? 'Saldo: ' + d.detalhe_pag + '.' : ''} O VENDEDOR dará quitação de cada pagamento por escrito.`],
      ['Arras', 'Se o COMPRADOR desistir, perde o sinal; se o VENDEDOR desistir, devolve o sinal em dobro, em ambos os casos sem prejuízo de perdas e danos comprovadas (arts. 417 a 420 do Código Civil). Se o negócio não se concluir por reprovação do financiamento sem culpa do COMPRADOR, o sinal será devolvido.'],
      ['Posse', `A posse será entregue ${s(d, 'posse')}. Até lá, impostos, taxas e condomínio são do VENDEDOR; depois, do COMPRADOR.`],
      ['Escritura e registro', `A escritura definitiva será assinada em até ${s(d, 'escritura_dias')} dias da quitação do preço. ITBI, escritura e registro ficam por conta ${d.despesas === 'vendedor' ? 'do VENDEDOR' : d.despesas === 'metade' ? 'de ambas as partes, em partes iguais' : 'do COMPRADOR'}. O VENDEDOR entregará as certidões necessárias.`],
      ['Evicção e vícios', 'O VENDEDOR responde pela evicção (perda do imóvel por direito de terceiro) e informou todos os defeitos que conhece. O COMPRADOR declara ter visitado o imóvel e conferido a documentação.'],
      ['Irretratabilidade e multa', `Este contrato é irretratável e vincula herdeiros e sucessores. A parte que descumprir pagará à outra multa de ${pct(d, 'multa')} sobre o preço, além do que a lei prever.`],
      ['Corretagem', has(d, 'corretor_nome') ? `A intermediação foi feita por ${s(d, 'corretor_nome')}, CRECI ${s(d, 'corretor_creci')}. Comissão: ${s(d, 'comissao')}.` : 'Não houve intermediação de corretor de imóveis.'],
      ['Proteção de dados', 'Os dados pessoais serão usados apenas para este negócio, cartório, registro e obrigações legais (LGPD, Lei 13.709/2018).'],
      ['Foro', foro(d)],
    ], d, ['VENDEDOR: ' + s(d, 'a_nome'), 'COMPRADOR: ' + s(d, 'b_nome')]),
};

const reciboSinal: Template = {
  key: 'recibo_sinal', title: 'Recibo de Sinal e Princípio de Pagamento', category: 'venda', version: 1,
  summary: 'Recibo curto de sinal (arras) para reservar o negócio enquanto o contrato definitivo é preparado.',
  sides: { a: 'Vendedor', b: 'Comprador' },
  warnings: ['O recibo não substitui o contrato de compra e venda: assine o contrato em seguida.'],
  fields: [...partyFields('a', 'Vendedor'), ...partyFields('b', 'Comprador'), ...imovelFields,
    { key: 'preco', label: 'Preço combinado (R$)', type: 'money', group: 'Pagamento', required: true },
    { key: 'sinal', label: 'Valor do sinal (R$)', type: 'money', group: 'Pagamento', required: true },
    { key: 'saldo', label: 'Condições do saldo', type: 'textarea', group: 'Pagamento' },
    { key: 'validade', label: 'Prazo para assinar o contrato (dias)', type: 'number', group: 'Pagamento', default: '15' }, ...fechamento],
  build: (d) => compose('Recibo de Sinal e Princípio de Pagamento',
    `${party(d, 'a', 'VENDEDOR')}, declara ter recebido de ${party(d, 'b', 'COMPRADOR')}, a quantia de ${money(d, 'sinal')}, a título de SINAL E PRINCÍPIO DE PAGAMENTO pela compra do imóvel ${imovelTxt(d)}, pelo preço de ${money(d, 'preco')}.`,
    [
      ['Saldo', has(d, 'saldo') ? d.saldo! : 'O saldo será pago na forma que constar do contrato de compra e venda.'],
      ['Prazo', `As partes assinarão o contrato definitivo em até ${s(d, 'validade')} dias. Se o COMPRADOR desistir, perde o sinal; se o VENDEDOR desistir, devolve-o em dobro (arts. 417 a 420 do Código Civil).`],
      ['Foro', foro(d)],
    ], d, ['VENDEDOR: ' + s(d, 'a_nome'), 'COMPRADOR: ' + s(d, 'b_nome')], false),
};

// ---------- arrendamento rural ----------
const arrendamento: Template = {
  key: 'arrendamento_rural', title: 'Contrato de Arrendamento Rural', category: 'arrendamento', version: 1,
  summary: 'Arrendamento de imóvel rural para lavoura ou pecuária, com área, prazo, renda, conservação e benfeitorias.',
  sides: { a: 'Arrendador (dono da terra)', b: 'Arrendatário (quem usa a terra)' },
  warnings: ['Prazos mínimos (Estatuto da Terra e Decreto 59.566/66): em geral 3 anos para lavoura temporária e pecuária de pequeno/médio porte, 5 anos para lavoura permanente e pecuária de grande porte. Confirme com advogado.', 'A renda não pode passar de 15% do valor cadastral do imóvel (Estatuto da Terra): confira.', 'Confirme CCIR, ITR e CAR em dia.'],
  fields: [
    ...partyFields('a', 'Arrendador'), ...partyFields('b', 'Arrendatário'),
    { key: 'imovel_desc', label: 'Nome e localização do imóvel rural', type: 'textarea', group: 'Imóvel', required: true },
    { key: 'area_ha', label: 'Área arrendada (hectares)', type: 'number', group: 'Imóvel', required: true },
    { key: 'matricula', label: 'Matrícula / cartório', type: 'text', group: 'Imóvel' },
    { key: 'inscricao', label: 'CCIR / NIRF (ITR) / CAR', type: 'text', group: 'Imóvel' },
    { key: 'finalidade', label: 'Finalidade', type: 'select', group: 'Condições', options: [['lavoura temporária (grãos, hortaliças etc.)', 'Lavoura temporária'], ['lavoura permanente (frutas, café etc.)', 'Lavoura permanente'], ['pecuária', 'Pecuária'], ['exploração florestal', 'Floresta']], default: 'lavoura temporária (grãos, hortaliças etc.)' },
    { key: 'inicio', label: 'Início', type: 'date', group: 'Condições', required: true },
    { key: 'anos', label: 'Prazo (anos)', type: 'number', group: 'Condições', default: '3', required: true },
    { key: 'renda', label: 'Renda anual (R$)', type: 'money', group: 'Condições', required: true },
    { key: 'pagamento', label: 'Forma e datas de pagamento', type: 'text', group: 'Condições', default: 'em parcela única, após a colheita, até 30 dias do término da safra' },
    ...fechamento,
  ],
  build: (d) => compose('Contrato de Arrendamento Rural',
    `Pelo presente instrumento, de um lado ${party(d, 'a', 'ARRENDADOR')}; e, de outro, ${party(d, 'b', 'ARRENDATÁRIO')}, ajustam o arrendamento rural abaixo, regido pelo Estatuto da Terra (Lei 4.504/64) e pelo Decreto 59.566/66:`,
    [
      ['Objeto', `O ARRENDADOR cede ao ARRENDATÁRIO, para uso e exploração, ${s(d, 'area_ha')} hectares do imóvel rural: ${imovelTxt(d)}.`],
      ['Finalidade', `A área será usada exclusivamente para ${s(d, 'finalidade')}, com boas práticas de conservação do solo, da água e da vegetação.`],
      ['Prazo', `O arrendamento vale por ${s(d, 'anos')} ano(s), de ${dt(d, 'inicio')} a ${dataExtenso(addMonthsISO(d.inicio, Number(d.anos) * 12))}. Findo o prazo, a área será devolvida, salvo renovação por escrito; o ARRENDADOR avisará o ARRENDATÁRIO com antecedência legal de 6 meses se não pretender renovar.`],
      ['Renda', `A renda é de ${money(d, 'renda')} por ano, paga ${s(d, 'pagamento')}.`],
      ['Obrigações do arrendatário', 'Cuidar da terra, de cercas, aceiros e benfeitorias, cumprir a legislação ambiental e trabalhista, não subarrendar nem ceder sem autorização escrita, e devolver a área em bom estado.'],
      ['Obrigações do arrendador', 'Entregar a área em condições de uso, garantir o uso pacífico, manter os documentos do imóvel regulares e pagar o ITR.'],
      ['Benfeitorias', 'Benfeitorias necessárias e as úteis autorizadas por escrito serão indenizadas ao fim do arrendamento; as não autorizadas não serão indenizadas.'],
      ['Preferência', 'O ARRENDATÁRIO tem preferência na renovação e na compra do imóvel em igualdade de condições (Estatuto da Terra).'],
      ['Rescisão', 'A falta de pagamento, o desvio de finalidade ou o subarrendamento sem autorização permitem rescindir o contrato, sem prejuízo de perdas e danos.'],
      ['Foro', foro(d)],
    ], d, ['ARRENDADOR: ' + s(d, 'a_nome'), 'ARRENDATÁRIO: ' + s(d, 'b_nome')]),
};

// ---------- avaliação ----------
const avaliacao: Template = {
  key: 'avaliacao_imovel', title: 'Contrato de Prestação de Serviços de Avaliação de Imóvel', category: 'avaliacao', version: 1,
  summary: 'Contrata o corretor para elaborar parecer de avaliação mercadológica (PTAM) do imóvel, com honorários, prazo e finalidade.',
  sides: { a: 'Contratante', b: 'Contratante' },
  warnings: ['O parecer do corretor (PTAM) é uma opinião de valor de mercado e NÃO é laudo de engenharia (NBR 14653). Para bancos, ações judiciais e inventários, confirme se o PTAM é aceito.', 'Os honorários não podem depender do valor atribuído ao imóvel.'],
  fields: [
    ...partyFields('a', 'Contratante'), ...corretorFields, ...imovelFields,
    { key: 'finalidade', label: 'Finalidade da avaliação', type: 'select', group: 'Serviço', options: [['venda', 'Venda'], ['locação', 'Locação'], ['partilha ou inventário', 'Partilha / inventário'], ['garantia', 'Garantia'], ['conhecimento do valor de mercado', 'Conhecimento do valor']], default: 'venda' },
    { key: 'visita', label: 'Data da vistoria ao imóvel', type: 'date', group: 'Serviço' },
    { key: 'entrega_dias', label: 'Prazo de entrega do parecer (dias úteis)', type: 'number', group: 'Serviço', default: '7' },
    { key: 'validade_dias', label: 'Validade do parecer (dias)', type: 'number', group: 'Serviço', default: '90' },
    { key: 'honorarios', label: 'Honorários (R$)', type: 'money', group: 'Serviço', required: true },
    { key: 'pagamento', label: 'Forma de pagamento', type: 'text', group: 'Serviço', default: '50% na contratação e 50% na entrega do parecer' },
    ...fechamento,
  ],
  build: (d) => compose('Contrato de Prestação de Serviços de Avaliação de Imóvel',
    `Pelo presente instrumento, de um lado ${party(d, 'a', 'CONTRATANTE')}; e, de outro, ${corretor(d)}, ajustam a prestação do serviço de avaliação abaixo:`,
    [
      ['Objeto', `O(A) CORRETOR(A) elaborará Parecer Técnico de Avaliação Mercadológica (PTAM) do imóvel: ${imovelTxt(d)}, para a finalidade de ${s(d, 'finalidade')}.`],
      ['Método', 'O valor será estimado pelo método comparativo direto de dados de mercado, com pesquisa de imóveis semelhantes na região, análise de localização, área, conservação, padrão e documentação, e vistoria ao imóvel.'],
      ['Vistoria e documentos', `A vistoria será em ${dt(d, 'visita')}. O CONTRATANTE dará acesso ao imóvel e entregará os documentos disponíveis (matrícula, IPTU, planta, condomínio) e informará problemas e ônus que conheça. O parecer se baseia nessas informações.`],
      ['Prazo', `O parecer será entregue em até ${s(d, 'entrega_dias')} dias úteis após a vistoria e o recebimento dos documentos, por escrito, assinado pelo(a) CORRETOR(A).`],
      ['Honorários', `Pelo serviço, o CONTRATANTE pagará ${money(d, 'honorarios')}, ${s(d, 'pagamento')}. Os honorários não dependem do valor atribuído ao imóvel nem de venda, locação ou outro negócio posterior, e são devidos ainda que o CONTRATANTE não use o parecer.`],
      ['Natureza e validade', `O parecer expressa opinião fundamentada de valor de mercado, não é laudo de engenharia de avaliações, não garante preço de venda e vale por ${s(d, 'validade_dias')} dias, pois o mercado muda. O(A) CORRETOR(A) declara não ter interesse no imóvel que afete a sua imparcialidade.`],
      ['Sigilo e dados', 'O(A) CORRETOR(A) manterá sigilo das informações recebidas e as usará só para este serviço, conforme a LGPD (Lei 13.709/2018). O parecer não será divulgado sem autorização do CONTRATANTE.'],
      ['Cancelamento', 'Se o CONTRATANTE cancelar depois da vistoria, são devidos os honorários proporcionais ao trabalho realizado, no mínimo o que já foi pago.'],
      ['Foro', foro(d)],
    ], d, ['CONTRATANTE: ' + s(d, 'a_nome'), 'CORRETOR(A): ' + s(d, 'corretor_nome') + ' — CRECI ' + s(d, 'corretor_creci')], false),
};


// ---------- locação residencial com caução (modelo completo, 19 cláusulas) ----------
// Baseado em um contrato real de locação residencial com caução; TODOS os dados pessoais viraram campos e todo o texto pode ser editado no documento.
const nx = (d: Data, k: string) => { const n = Number(d[k]); return Number.isFinite(n) && has(d, k) ? `${String(n).padStart(2, '0')} (${numeroExtenso(n)})` : BL; };
const locCaucao: Template = {
  key: 'locacao_residencial_caucao', title: 'Contrato de Locação de Imóvel Residencial com Caução (completo)', category: 'locacao', version: 1,
  summary: 'Locação residencial por prazo determinado com caução em dinheiro (pode ser em 2 parcelas), 19 cláusulas: encargos, vistoria, multas, preferência, intermediação por corretores e assinatura eletrônica.',
  sides: { a: 'Locador (proprietário)', b: 'Locatário (inquilino)' },
  warnings: [
    'Caução em dinheiro: a Lei 8.245/91 (art. 38, §2º) limita a caução a 3 aluguéis e manda depositá-la em caderneta de poupança, com os rendimentos devolvidos ao locatário. Se o dinheiro vai direto para o locador, confirme com advogado como documentar isso.',
    'Revise com advogado multas, honorários de advogado (padrão 20%), protesto/negativação sem aviso e a multa de 3 aluguéis por qualquer infração: cláusulas muito pesadas podem ser reduzidas pela Justiça.',
    'O prazo mínimo de aviso e a isenção de multa após 12 meses são combinados entre as partes (campos editáveis); deixe o campo em branco para retirar a isenção.',
    'Anexe o Termo de Vistoria com fotos. Se houver mais de um locador ou cônjuge, todos devem assinar.',
  ],
  fields: [
    ...partyFields('a', 'Locador'),
    { key: 'a_rg', label: 'Locador: RG e órgão emissor', type: 'text', group: 'Locador' },
    ...partyFields('b', 'Locatário'),
    { key: 'b_rg', label: 'Locatário: RG e órgão emissor', type: 'text', group: 'Locatário' },
    { key: 'b_extra', label: 'Locatário: outros dados (nascimento, naturalidade, CNH, filiação)', type: 'textarea', group: 'Locatário' },
    ...imovelFields,
    { key: 'imovel_tipo', label: 'Tipo do imóvel', type: 'text', group: 'Imóvel', default: 'CASA' },
    { key: 'imovel_comp', label: 'Composição do imóvel (cômodos)', type: 'textarea', group: 'Imóvel', hint: 'Ex.: hall, 02 salas, 03 quartos sendo 01 suíte, banheiro social, garagem coberta' },
    { key: 'inicio', label: 'Início da locação', type: 'date', group: 'Prazo e valores', required: true },
    { key: 'meses', label: 'Prazo (meses)', type: 'number', group: 'Prazo e valores', default: '36', required: true },
    { key: 'valor_aluguel', label: 'Aluguel mensal (R$)', type: 'money', group: 'Prazo e valores', required: true },
    { key: 'venc_txt', label: 'Vencimento do aluguel', type: 'text', group: 'Prazo e valores', default: '5º (quinto) dia útil de cada mês' },
    { key: 'indice', label: 'Índice de reajuste anual', type: 'select', group: 'Prazo e valores', options: [['IGP-M/FGV', 'IGP-M/FGV'], ['IPCA', 'IPCA'], ['INPC', 'INPC'], ['IGP-DI', 'IGP-DI']], default: 'IGP-M/FGV' },
    { key: 'indice_alt', label: 'Índice substituto (na falta do primeiro)', type: 'text', group: 'Prazo e valores', default: 'IPC/FIPE' },
    { key: 'multa_atraso', label: 'Multa por atraso (%)', type: 'number', group: 'Prazo e valores', default: '10' },
    { key: 'juros_mes', label: 'Juros de mora (% ao mês)', type: 'number', group: 'Prazo e valores', default: '1' },
    { key: 'honor_adv', label: 'Honorários de advogado na cobrança (% do débito)', type: 'number', group: 'Prazo e valores', default: '20' },
    { key: 'pix_titular', label: 'Pagamento: titular da conta', type: 'text', group: 'Pagamento' },
    { key: 'pix_banco', label: 'Pagamento: banco', type: 'text', group: 'Pagamento' },
    { key: 'pix_chave', label: 'Pagamento: chave PIX (e tipo)', type: 'text', group: 'Pagamento', hint: 'Ex.: CPF 000.000.000-00' },
    { key: 'iptu_desde', label: 'IPTU por conta do locatário a partir do ano de', type: 'text', group: 'Encargos' },
    { key: 'energia_dias', label: 'Prazo para transferir a conta de energia (dias)', type: 'number', group: 'Encargos', default: '30' },
    { key: 'energia_multa', label: 'Multa diária pela não transferência (R$)', type: 'money', group: 'Encargos', default: '50' },
    { key: 'isenta_meses', label: 'Após quantos meses o locatário sai sem multa (vazio = sem isenção)', type: 'number', group: 'Rescisão', default: '12' },
    { key: 'aviso_dias', label: 'Aviso prévio para essa saída (dias)', type: 'number', group: 'Rescisão', default: '60' },
    { key: 'multa_rescisao', label: 'Multa por devolução antecipada (nº de aluguéis, proporcional)', type: 'number', group: 'Rescisão', default: '3' },
    { key: 'multa_infracao', label: 'Multa por infração de cláusula (nº de aluguéis)', type: 'number', group: 'Rescisão', default: '3' },
    { key: 'prazo_reparo', label: 'Prazo para reparar danos após notificação (dias)', type: 'number', group: 'Rescisão', default: '5' },
    { key: 'pref_dias', label: 'Prazo para o locatário responder sobre preferência (dias)', type: 'number', group: 'Rescisão', default: '30' },
    { key: 'caucao_valor', label: 'Caução: valor total (R$)', type: 'money', group: 'Garantia (caução)', required: true },
    { key: 'caucao_p1', label: 'Caução: 1ª parcela, na assinatura (R$)', type: 'money', group: 'Garantia (caução)' },
    { key: 'caucao_p2', label: 'Caução: 2ª parcela (R$) — vazio = pagamento único', type: 'money', group: 'Garantia (caução)' },
    { key: 'caucao_venc2', label: 'Caução: vencimento da 2ª parcela', type: 'date', group: 'Garantia (caução)' },
    { key: 'caucao_indice', label: 'Devolução da caução atualizada por', type: 'text', group: 'Garantia (caução)', default: 'índice da poupança' },
    ...corretorFields,
    { key: 'honor_txt', label: 'Honorários de intermediação', type: 'text', group: 'Intermediação', default: '01 (um) aluguel' },
    { key: 'corretores', label: 'Corretores: um por linha — NOME | CRECI | chave PIX | %', type: 'textarea', group: 'Intermediação', hint: 'Ex.: MARIA SILVA | CRECI 00.000 | PIX CPF 000.000.000-00 | 50%' },
    { key: 'assin_sistema', label: 'Sistema de assinatura eletrônica', type: 'text', group: 'Fechamento', default: 'GOV.BR' },
    ...fechamento,
  ],
  build: (d) => {
    const prazo = `${nx(d, 'meses')} meses`;
    const fim = dataExtenso(addMonthsISO(d.inicio, Number(d.meses)));
    const ind = s(d, 'indice');
    const pagto = `${has(d, 'pix_titular') ? `Titular: ${d.pix_titular}` : 'Titular: ' + BL}${has(d, 'pix_banco') ? ` | Banco: ${d.pix_banco}` : ''}${has(d, 'pix_chave') ? ` | Chave PIX: ${d.pix_chave}` : ''}`;
    const imv = `${s(d, 'imovel_tipo')} de propriedade do LOCADOR, situado em ${imovelTxt(d)}`;
    const p1 = Number(d.caucao_p1), p2 = Number(d.caucao_p2);
    const caucaoForma = has(d, 'caucao_p2') && has(d, 'caucao_p1')
      ? `, a ser quitado em 02 (duas) parcelas: 1ª parcela de ${money(d, 'caucao_p1')}, paga no ato da assinatura deste instrumento; e 2ª parcela de ${money(d, 'caucao_p2')}, com vencimento impreterível em ${dt(d, 'caucao_venc2')}`
      : ', a ser pago em parcela única, no ato da assinatura deste instrumento';
    const corr = (d.corretores ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
    const tabCorr = corr.length ? '\n' + corr.map((l) => '  ▪ ' + l.split('|').map((x) => x.trim()).join(' — ')).join('\n') : `\n  ▪ ${BL}`;
    const resumo = [
      'RESUMO DA LOCAÇÃO',
      `  ▪ Imóvel: ${s(d, 'imovel_tipo')} — ${s(d, 'imovel_desc')}`,
      `  ▪ Prazo: ${prazo}, de ${dt(d, 'inicio')} a ${fim}`,
      `  ▪ Aluguel mensal: ${money(d, 'valor_aluguel')}, vencimento: ${s(d, 'venc_txt')}`,
      `  ▪ Garantia locatícia: caução em dinheiro de ${money(d, 'caucao_valor')}`,
      `  ▪ Reajuste anual: ${ind}${has(d, 'indice_alt') ? ` (ou ${d.indice_alt} na sua falta)` : ''}`,
    ].join('\n');
    const pre = `${resumo}\n\nPelo presente instrumento particular de Contrato de Locação de Imóvel para fim Residencial, por tempo determinado, fundamentado na Lei 8.245/1991, na Lei 10.406/2002 e demais normas aplicáveis, ${party(d, 'a', 'LOCADOR')}${has(d, 'a_rg') ? ` (RG ${d.a_rg})` : ''}; e ${party(d, 'b', 'LOCATÁRIO')}${has(d, 'b_rg') ? ` (RG ${d.b_rg})` : ''}${has(d, 'b_extra') ? `. Outros dados do LOCATÁRIO: ${d.b_extra!.trim()}` : ''}, têm entre si justo e acertado a locação do imóvel abaixo caracterizado, mediante as cláusulas e condições que a seguir reciprocamente aceitam e outorgam. Como garantia locatícia ficou estipulada CAUÇÃO.`;
    const isenta = has(d, 'isenta_meses') ? `\nParágrafo segundo: Conforme acordado e aceito por ambas as partes, após o cumprimento do período mínimo de ${nx(d, 'isenta_meses')} meses de locação, o LOCATÁRIO poderá rescindir o contrato sem incidência de multa contratual, desde que notifique o LOCADOR por escrito com antecedência mínima de ${nx(d, 'aviso_dias')} dias da data prevista para a desocupação do imóvel. O descumprimento do prazo de aviso prévio sujeitará o LOCATÁRIO ao pagamento da multa proporcional ao período não comunicado dentro do referido prazo.` : '';
    return compose('Contrato de Locação de Imóvel para Fins Residenciais com Garantia Locatícia', pre, [
      ['Identificação das partes', 'As partes acima qualificadas declaram que os dados informados são verdadeiros e se comprometem a comunicar formalmente qualquer alteração de endereço, telefone ou e-mail.'],
      ['Do objeto e destinação', `O objeto do presente contrato de locação RESIDENCIAL é ${imv}, para uso exclusivamente residencial.
Parágrafo primeiro: O imóvel é constituído por ${s(d, 'imovel_comp')}.
Parágrafo segundo: A Vistoria do Imóvel será realizada nos dias que antecedem a entrega das chaves ou no próprio ato de sua entrega ao LOCATÁRIO, passando o respectivo Termo de Vistoria, acompanhado de registros fotográficos, a integrar este instrumento como anexo para todos os fins. O LOCATÁRIO declara, desde já, que conferirá e aceitará expressamente as condições, características e o estado de conservação do imóvel constatados no referido termo.
Parágrafo terceiro: A presente locação destina-se restritivamente ao uso do imóvel para fins RESIDENCIAIS, restando proibido ao LOCATÁRIO usá-lo de forma diferente do previsto, salvo autorização expressa do LOCADOR.
Parágrafo quarto: Fica vedada a utilização do endereço do imóvel para servir como sede e/ou filial de qualquer comércio/empresa.
Parágrafo quinto: O LOCATÁRIO obriga-se pela total observância da legislação Federal, Estadual e Municipal, responsabilizando-se pela plena reparação dos danos causados ao imóvel ou a terceiros, independentemente de sua proporção, a não ser que sejam provocados por fenômenos naturais.
Parágrafo sexto: O LOCATÁRIO se obriga, também, pela perfeita conservação do imóvel locado, obedecendo aos regulamentos Municipais quanto ao passeio, saneamento e publicidade.
Parágrafo sétimo: O LOCATÁRIO compromete-se, em caráter irrevogável e irretratável, a transferir as contas de energia elétrica para o seu nome no prazo de ${nx(d, 'energia_dias')} dias a partir do início deste contrato, devendo fazer prova disso ao LOCADOR, sob pena de infração contratual, inclusive com multa diária de ${money(d, 'energia_multa')}, sem prejuízo das demais sanções, e, no final da vigência deste contrato, providenciar o desligamento da ligação.`],
      ['Do prazo', `O prazo da presente locação é de ${prazo}, com início em ${dt(d, 'inicio')} e término em ${fim}, momento em que o imóvel deverá ser devolvido nas condições e características previstas no Termo de Vistoria inicial, efetivando-se com a devolução das chaves ao LOCADOR.
Parágrafo primeiro: Nos termos do artigo 46 da Lei 8.245/1991, findo o prazo estipulado e não havendo a devolução do imóvel, a locação prorrogar-se-á por prazo indeterminado, mantidas todas as demais cláusulas e condições deste contrato. Ocorrendo a prorrogação, a retomada do imóvel pelo LOCADOR só poderá ocorrer nas hipóteses previstas na referida lei, ou pelo LOCATÁRIO mediante notificação prévia por escrito com antecedência mínima de 30 (trinta) dias, sob pena de pagamento da multa proporcional prevista no artigo 4º da Lei 8.245/1991.${isenta}`],
      ['Do valor, forma de pagamento e reajuste', `O aluguel mensal inicial, livremente convencionado, é de ${money(d, 'valor_aluguel')}. O pagamento deverá ser efetuado pelo LOCATÁRIO até o ${s(d, 'venc_txt')}, por transferência bancária (TED) ou PIX, cujos dados do titular são:
  DADOS PARA PAGAMENTO — ${pagto}
Parágrafo primeiro: O aluguel mensal será reajustado anualmente, na periodicidade mínima determinada pela legislação vigente à data de sua celebração, aplicando-se a variação acumulada do ${ind} no período${has(d, 'indice_alt') ? `, ou, em sua falta, do ${d.indice_alt}` : ''}, ou, em sua falta, o índice que o Governo Federal fixar para correção dos aluguéis, ou ainda qualquer índice de preços, oficial ou não, que reflita a variação dos preços no período do reajuste.`],
      ['Encargos', `Além do aluguel mensal, o LOCATÁRIO será responsável pelo pagamento dos seguintes encargos do imóvel, ficando obrigado a fornecer cópias dos comprovantes, juntamente com o pagamento do aluguel, todos os meses, independentemente de solicitação do LOCADOR:
  ▪ Consumo de água, taxa de esgoto e taxa de lixo/resíduos, conforme a fatura (inclusive as taxas de esgoto e lixo, se houver);
  ▪ Consumo de energia elétrica e contribuição de iluminação pública, conforme a fatura;
  ▪ Imposto Predial e Territorial Urbano (IPTU)${has(d, 'iptu_desde') ? `, a partir do ano de ${d.iptu_desde}` : ''}, podendo ser pago de forma parcelada, acompanhando as cotas e vencimentos emitidos pela Prefeitura Municipal.
Parágrafo primeiro: O LOCATÁRIO encaminhará ao LOCADOR, incontinenti, toda correspondência, intimações, notificações e guias de pagamento que lhe forem entregues.
Parágrafo segundo: Além destas, são obrigações do LOCATÁRIO, conforme o artigo 23 da Lei de Locações:
  ▪ Servir-se do imóvel para o uso convencionado ou presumido, compatível com a sua natureza e finalidade, tratando-o com o mesmo cuidado como se fosse seu;
  ▪ Restituir o imóvel, finda a locação, no estado em que o recebeu;
  ▪ Levar imediatamente ao conhecimento do LOCADOR o surgimento de qualquer dano ou defeito cuja reparação a este incumba, bem como as eventuais turbações de terceiros;
  ▪ Realizar a imediata reparação dos danos verificados no imóvel ou nas suas instalações, provocados por si, seus dependentes, familiares, visitantes ou prepostos;
  ▪ Não modificar a forma interna ou externa do imóvel sem o consentimento prévio e por escrito do LOCADOR;
  ▪ Entregar imediatamente ao LOCADOR os documentos de cobrança de tributos e encargos, bem como qualquer intimação, multa ou exigência de autoridade pública, ainda que dirigida a ele;
  ▪ Permitir a vistoria do imóvel pelo LOCADOR ou por seu mandatário, mediante combinação prévia de dia e hora, bem como admitir que seja visitado e examinado por terceiros.`],
      ['Do seguro incêndio e outras providências', `Este contrato não obriga o LOCATÁRIO a fazer seguro contra incêndios, mas não o desobriga da responsabilidade e dos cuidados básicos com a segurança doméstica, para que não ponha em risco a si mesmo e os outros moradores.
Parágrafo único: Qualquer dano que venha a ocorrer no imóvel por culpa ou dolo do LOCATÁRIO, convidados, pessoas que estejam utilizando o imóvel ou prepostos, obriga-o a pagar, além da multa prevista na cláusula "Da multa por infração", todas as despesas por danos causados ao imóvel, devendo restituí-lo no estado em que o recebeu.`],
      ['Tolerância e atraso no pagamento', `O prazo para pagamento dos aluguéis e demais encargos é improrrogável, e qualquer atraso porventura permitido importa em mera tolerância do LOCADOR, não se caracterizando como modificativo de qualquer de suas obrigações previstas neste contrato, servindo apenas para o caso ocorrido.
Parágrafo primeiro: Em não ocorrendo o pagamento dos aluguéis e encargos até a data estipulada na cláusula do valor e forma de pagamento, fica o LOCATÁRIO obrigado ao pagamento de multa de ${pct(d, 'multa_atraso')} sobre o valor do aluguel, bem como juros de mora de ${s(d, 'juros_mes')}% ao mês, calculados pro rata die, mais correção monetária pelo mesmo índice utilizado para o reajuste do aluguel.
Parágrafo segundo: Na hipótese de cobrança judicial ou extrajudicial decorrente exclusivamente da inadimplência do LOCATÁRIO quanto ao aluguel ou aos encargos de sua responsabilidade vencidos durante a vigência desta locação, serão devidos honorários de advogado de ${pct(d, 'honor_adv')} sobre o valor do débito, que será corrigido a partir do vencimento de cada parcela até a data da liquidação, correção esta que incidirá também sobre as multas contratuais e legais e sobre os valores relativos a eventuais perdas e danos constatados no imóvel.
Parágrafo terceiro: Se ocorrer atraso ou falta de pagamento dos encargos legais e contratualmente previstos referentes ao período da locação e atribuídos ao LOCATÁRIO, as multas e correções exigíveis serão de inteira responsabilidade deste. Ademais, havendo a negativação do nome e CPF do LOCADOR em razão da falta de pagamento de encargos de responsabilidade do LOCATÁRIO, este responderá pelos danos morais e materiais gerados ao LOCADOR. Fica expressamente ressalvado que o LOCATÁRIO não responderá, em hipótese alguma, por débitos, tributos, ações judiciais ou ônus reais anteriores à entrega das chaves ou relativos à titularidade e propriedade do imóvel.`],
      ['Conservação e modificação', `A verificação do estado de conservação do imóvel será realizada mediante vistoria prévia ou no momento da entrega das chaves, passando o Termo de Vistoria a integrar este instrumento como anexo para todos os efeitos. O LOCATÁRIO obriga-se a restituir o imóvel, ao término da locação, no mesmo estado em que o recebeu, salvo o desgaste natural decorrente do uso normal.
Parágrafo primeiro: A responsabilidade pelos reparos divide-se da seguinte forma:
  ▪ LOCADOR: responderá por problemas estruturais do imóvel e por vícios ocultos ou anteriores à locação;
  ▪ LOCATÁRIO: responderá por todos os danos decorrentes de mau uso, negligência, imprudência ou falta de manutenção rotineira e preventiva durante a locação, obrigando-se a repará-los imediatamente por sua conta, não podendo entregar o imóvel em estado de conservação inferior ao que o encontrou.
Parágrafo segundo: Qualquer alteração, modificação, acréscimo, redução ou reforma no imóvel, desde que previamente autorizada por escrito pelo LOCADOR, correrá por conta e responsabilidade exclusiva do LOCATÁRIO. As benfeitorias voluptuárias não gerarão direito a indenização e/ou retenção, ficando incorporadas ao imóvel, observando-se quanto às demais a legislação aplicável.
Parágrafo terceiro: O Termo de Vistoria é parte integrante desta cláusula.`],
      ['Devolução do imóvel', `A devolução do imóvel depende da prévia vistoria do LOCADOR ou de seu preposto, para verificar seu estado e o cumprimento do que dispõem as cláusulas pertinentes deste contrato.
Parágrafo primeiro: Verificada a ocorrência de estragos, o LOCATÁRIO é obrigado a indenizar o LOCADOR, permanecendo sua responsabilidade até a entrega efetiva das chaves, que só se dará depois de pagar a indenização pelo valor dos danos existentes e/ou realizar as obras necessárias, correndo ainda por conta deste o aluguel e encargos pelo tempo em que o imóvel permanecer fechado para reformas.
Parágrafo segundo: Após a vistoria, e constatando o cumprimento dos termos deste contrato, a entrega do imóvel se fará mediante documento escrito em 02 (duas) vias, firmado pelo LOCATÁRIO.
Parágrafo terceiro: O LOCADOR poderá recusar o recebimento das chaves do imóvel desocupado se o LOCATÁRIO, no ato de sua entrega, não fizer prova bastante da quitação de todos os encargos de locação e taxas.`],
      ['Da resilição/resolução do contrato', `Além dos casos já mencionados neste contrato e daqueles previstos na legislação específica, o presente contrato ficará resolvido de pleno direito, independentemente de aviso, notificação, interpelação judicial ou extrajudicial e sem que assista ao LOCATÁRIO direito a qualquer indenização, no seguinte caso:
  a) Na ocorrência de qualquer evento ou incêndio no imóvel locado que implique em sua desocupação, mesmo sem culpa do LOCATÁRIO, ou sobrevindo processo de desapropriação, total ou parcial, ou qualquer fato de força maior que impeça o uso do imóvel locado.
Parágrafo primeiro: A resilição unilateral do presente contrato por parte do LOCATÁRIO, além do dever de pagar todas as obrigações avençadas, acarretará o pagamento do valor correspondente a ${nx(d, 'multa_rescisao')} meses de aluguel vigente à época da resilição, a título de multa contratual, respeitando a proporcionalidade do artigo 4º da Lei 8.245/91.
Parágrafo segundo: Finda ou rescindida a presente locação, o LOCATÁRIO obriga-se a restituir o imóvel ao LOCADOR, nos moldes da cláusula de devolução do imóvel.`],
      ['Vistoria', `O LOCATÁRIO faculta ao LOCADOR o exame ou vistoria do imóvel locado, sempre que este ache conveniente, desde que previamente agendada, em conformidade com o artigo 23 da Lei 8.245/1991.
Parágrafo primeiro: A recusa ou impedimento por parte do LOCATÁRIO consistirá em infração contratual/legal, facultando ao LOCADOR o direito de requerer o despejo.
Parágrafo segundo: Se for constatado algum dano, vício e/ou defeito cuja responsabilidade seja atribuída ao LOCATÁRIO nos termos deste contrato (decorrente de mau uso, negligência, imprudência ou falta de manutenção rotineira por ele provocados), ficará o LOCATÁRIO compelido a realizar o respectivo conserto no prazo de ${nx(d, 'prazo_reparo')} dias, contados da notificação. Ressalvam-se expressamente desta exigência os vícios preexistentes, problemas estruturais do imóvel e o desgaste natural decorrente do uso normal, que são de responsabilidade exclusiva do LOCADOR. A ausência de reparo nos danos atribuídos ao LOCATÁRIO, no prazo estipulado, facultará ao LOCADOR o direito de RESOLVER O CONTRATO, sem prejuízo das sanções previstas neste instrumento.`],
      ['Garantia locatícia', `Para garantir o fiel e total cumprimento deste contrato, o LOCATÁRIO compromete-se a pagar a título de caução o valor total de ${money(d, 'caucao_valor')}${caucaoForma}.
Os pagamentos deverão ser efetuados por transferência bancária (TED) ou PIX, conforme os dados de pagamento do LOCADOR indicados neste contrato (${pagto}). O valor total da caução será utilizado exclusivamente no final do contrato para cobrir eventuais despesas não honradas pelo LOCATÁRIO, não podendo ser usado para dedução de aluguel, salvo se as demais obrigações do contrato estiverem quitadas. Caso não haja valores a serem pagos pelo LOCATÁRIO, a caução em dinheiro será devolvida a este pelo LOCADOR, devidamente atualizada pelo ${s(d, 'caucao_indice')}.
Parágrafo primeiro: ${has(d, 'caucao_p2') && has(d, 'caucao_venc2') ? `O não pagamento da 2ª parcela da caução na data estipulada (${dt(d, 'caucao_venc2')}) caracterizará infração contratual grave e descumprimento da obrigação de garantia locatícia, sujeitando o LOCATÁRIO à rescisão imediata do contrato, à aplicação das penalidades previstas neste instrumento e à ação de despejo nos termos da Lei nº 8.245/91.` : 'O não pagamento da caução na data estipulada caracterizará infração contratual grave e descumprimento da obrigação de garantia locatícia, nos termos da Lei nº 8.245/91.'}
Parágrafo segundo: Do mesmo modo, fica ciente o LOCATÁRIO de que eventual inadimplência, cometimento de infrações legais e/ou contratuais e/ou, ainda, a existência de danos a ele imputados em decorrência desta relação contratual poderão comprometer a restituição dos valores entregues a título de caução ao término do contrato. A falta de quaisquer das garantias enumeradas no art. 37 da Lei nº 8.245/91, por fato imputável ao LOCATÁRIO, constitui infração contratual passível de ação de despejo.`],
      ['Da multa por infração', `As partes estipulam o pagamento de multa no valor de ${nx(d, 'multa_infracao')} aluguéis vigentes à época da ocorrência do ato infracional, a ser aplicada àquele que infringir quaisquer das cláusulas deste contrato, com exceção daquelas que possuam cláusula penal específica, como o atraso no pagamento do aluguel.`],
      ['Do direito de preferência', `Em consonância com o artigo 27 e seguintes da Lei de Locações, se o LOCADOR quiser vender o imóvel objeto deste contrato, deverá oferecê-lo por escrito ao LOCATÁRIO, o qual se obriga a responder em até ${nx(d, 'pref_dias')} dias, a partir da comunicação inicial.
Parágrafo primeiro: A comunicação deverá conter todas as condições do negócio e, em especial, o preço, a forma de pagamento, a existência de ônus reais, bem como o local e horário em que pode ser examinada a documentação pertinente.
Parágrafo segundo: O LOCATÁRIO perderá o direito de adquirir o imóvel se não se manifestar no prazo estipulado, permitindo, desde logo, ao LOCADOR vistoriar o imóvel com possíveis pretendentes.`],
      ['Dos deveres do locador', `Parágrafo primeiro: Garantir ao LOCATÁRIO o uso pacífico do imóvel e as demais condições previstas no art. 22 da Lei 8.245/91 (Lei de Locação).
Parágrafo segundo: Entregar o imóvel com todos os encargos anteriores ao início da locação QUITADOS.
Parágrafo terceiro: O LOCADOR compromete-se a pagar ao(s) CORRETOR(ES) DE IMÓVEIS, pelos serviços de intermediação imobiliária prestados, honorários no valor total equivalente a ${s(d, 'honor_txt')}, na proporção indicada abaixo para cada profissional. O pagamento integral deverá ser feito por PIX para as contas de titularidade abaixo descritas, servindo os comprovantes de transferência como recibo de quitação perante os profissionais:
CORRETOR(A) INTERMEDIADOR(A) — REGISTRO CRECI — CHAVE PIX / PROPORÇÃO${tabCorr}`],
      ['Dos deveres dos corretores de imóveis', `A atuação dos CORRETORES restringe-se exclusivamente à aproximação das partes e à intermediação negocial para a concretização do presente contrato de locação, nos termos do artigo 722 e seguintes do Código Civil, encerrando-se integralmente suas obrigações com a assinatura deste instrumento, a entrega do Termo de Vistoria de entrada e a efetiva entrega das chaves ao LOCATÁRIO.
Parágrafo único: Fica expressamente ajustado que os CORRETORES não exercerão a administração da locação, a qual ficará sob responsabilidade exclusiva do LOCADOR, isentando-se os profissionais de qualquer responsabilidade quanto ao recebimento de aluguéis e encargos, cobrança de valores em atraso, fiscalização do cumprimento contratual, realização de reparos, vistorias de saída ou eventuais litígios futuros entre LOCADOR e LOCATÁRIO.`],
      ['Disposições gerais', `  ▪ Quaisquer acordos ou consentimentos escritos realizados entre as partes, extracontratuais, não constituirão novação do presente, ficando a fazer parte integrante do mesmo.
  ▪ As partes assumem a responsabilidade civil e criminal pela legitimidade de todos os dados, informações e declarações contidas no presente instrumento, as quais, se comprovadamente falsas, ensejarão a imediata resolução contratual, sem prejuízo da adoção das medidas judiciais cabíveis.
  ▪ O presente instrumento é título executivo extrajudicial, na forma do artigo 784, inciso VIII, do Código de Processo Civil.
  ▪ Para todos os fins de direito, os contratantes declaram aceitar o presente contrato nos expressos termos em que foi redigido, obrigando-se a si, seus herdeiros e sucessores a bem e fielmente cumpri-lo.
  ▪ As partes autorizam o Oficial da Circunscrição Imobiliária competente a proceder a todas as anotações, averbações, registros e atos necessários para a formalização da presente transação.
  ▪ Quaisquer avisos, comunicações, notificações e interpelações extrajudiciais, de parte a parte, só serão consideradas válidas se feitas por escrito e remetidas com aviso de recebimento, protocolo ou qualquer outro meio admitido em direito.
  ▪ Fica autorizado o protesto do crédito decorrente da presente locação em Cartório de Protesto de Títulos e/ou a negativação do nome e CPF do LOCATÁRIO, a partir do dia seguinte ao vencimento de qualquer parcela.
  ▪ O presente contrato vale como autorização para que o LOCATÁRIO compareça às concessionárias de serviço público e solicite a mudança de titularidade das contas de consumo mencionadas na cláusula do objeto.`],
      ['Assinaturas eletrônicas', `As partes reconhecem e concordam que as assinaturas necessárias para a validade e execução deste contrato serão realizadas eletronicamente através do sistema ${s(d, 'assin_sistema')}.
Parágrafo primeiro: Ambas as partes declaram ter plena ciência e concordância quanto ao uso do sistema de assinatura eletrônica, reconhecendo que as assinaturas eletrônicas têm o mesmo valor legal que as manuscritas, conforme a legislação vigente.
Parágrafo segundo: As partes comprometem-se a utilizar o sistema de maneira adequada, fornecendo informações precisas e verdadeiras durante o processo de assinatura, bem como adotando as medidas necessárias para garantir a autenticidade e a integridade das assinaturas.
Parágrafo terceiro: Ambas as partes declaram possuir acesso e habilidade para utilizar o sistema de assinatura eletrônica, bem como acesso à internet e equipamentos compatíveis.`],
      ['Foro', `As partes elegem o foro da comarca de ${s(d, 'foro')} para dirimir quaisquer questões oriundas do presente contrato, com expressa renúncia de qualquer outro por mais privilegiado que seja ou venha a ser, obrigando-se a parte vencida a pagar à parte vencedora, além das custas processuais, despesas e honorários advocatícios fixados em ${pct(d, 'honor_adv')} sobre o valor do débito e/ou da causa, inclusive a correção monetária dos valores exigidos a qualquer título.`],
    ], d, ['LOCADOR(A): ' + s(d, 'a_nome'), 'LOCATÁRIO(A): ' + s(d, 'b_nome')]);
  },
};

// Aparência do documento (cabeçalho, logomarca, marca d'água, rodapé e cores): disponível em TODOS os modelos e editável por documento.
const LAYOUT_FIELDS: Field[] = [
  { key: 'lay_logo', label: 'Logomarca', type: 'select', group: 'Aparência do documento', options: [['auto', 'Logomarca enviada em Marca (ou emblema do aplicativo)'], ['emblema', 'Emblema do aplicativo (casa + infinito)'], ['nenhuma', 'Sem logomarca']], default: 'auto' },
  { key: 'lay_nome', label: 'Nome ao lado da logomarca', type: 'text', group: 'Aparência do documento', hint: 'Vazio = nome do site/imobiliária.' },
  { key: 'lay_sub', label: 'Subtítulo do cabeçalho', type: 'text', group: 'Aparência do documento', hint: 'Ex.: Consultoria Imobiliária • Compra, Venda e Locação' },
  { key: 'lay_creci', label: 'Corretor(a) e CRECI no cabeçalho/rodapé', type: 'text', group: 'Aparência do documento', hint: 'Ex.: ISABELA COSTA | CRECI 20.811' },
  { key: 'lay_cor1', label: 'Cor principal (#RRGGBB)', type: 'text', group: 'Aparência do documento', hint: 'Vazio = cor do site.' },
  { key: 'lay_cor2', label: 'Cor secundária (#RRGGBB)', type: 'text', group: 'Aparência do documento' },
  { key: 'lay_marca', label: "Marca d'água", type: 'select', group: 'Aparência do documento', options: [['logo', 'Logomarca'], ['texto', 'Texto abaixo'], ['nenhuma', 'Sem marca d\'água']], default: 'logo' },
  { key: 'lay_marca_txt', label: "Texto da marca d'água", type: 'text', group: 'Aparência do documento' },
  { key: 'lay_rodape', label: 'Rodapé (contato; use quebra de linha)', type: 'textarea', group: 'Aparência do documento', hint: 'Ex.: Telefone, e-mail, endereço' },
];

const BASE: Template[] = [
  corretagem('venda'), corretagem('locacao'), corretagem('arrendamento'),
  locacao(false), locCaucao, locacao(true), temporada,
  compraVenda, reciboSinal, arrendamento, avaliacao,
];
export const TEMPLATES: Template[] = BASE.map((t) => ({ ...t, fields: [...t.fields, ...LAYOUT_FIELDS] }));
export const templateByKey = (k: string) => TEMPLATES.find((t) => t.key === k);
export const CATEGORY_LABEL: Record<Category, string> = { corretagem: 'Prestação de serviço de corretagem', locacao: 'Locação', venda: 'Compra e venda', arrendamento: 'Arrendamento', avaliacao: 'Avaliação de imóvel' };

/** Valores iniciais: padrões do modelo + o que for informado (campos em branco ficam com a linha para preencher à mão). */
export function defaults(t: Template, given: Data = {}): Data {
  const out: Data = {};
  for (const f of t.fields) if (f.default !== undefined) out[f.key] = f.default;
  for (const [k, v] of Object.entries(given)) if (v !== undefined && v !== '' && t.fields.some((f) => f.key === k)) out[k] = String(v);
  return out;
}
