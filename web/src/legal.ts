// Dados da empresa responsável pelo ImobFlow e datas dos textos legais — ÚNICO lugar para preencher.
// Tudo entre colchetes é marcador: troque pelo dado real antes de divulgar o app.
// Os textos de /termos e /privacidade (pages/Legal.tsx) são RASCUNHOS e precisam de revisão por advogado.

export const LEGAL = {
  produto: 'ImobFlow',
  razaoSocial: '[RAZÃO SOCIAL]',
  cnpj: '[CNPJ]',
  endereco: '[ENDEREÇO COMPLETO COM CEP]',
  email: '[E-MAIL DE CONTATO]',
  telefone: '[TELEFONE]',
  encarregado: '[NOME DO ENCARREGADO DE DADOS (DPO)]',
  emailEncarregado: '[E-MAIL DO ENCARREGADO DE DADOS]',
  foro: '[CIDADE/UF DO FORO]',
  /** Data da versão em vigor dos Termos e da Política. Precisa ser igual a TERMS_VERSION em server/src/lib/legal.ts. */
  versao: '2026-12-14',
  /** Duração do cookie de sessão (padrão SESSION_DAYS do servidor). */
  sessaoDias: 14,
} as const;

/** Data da versão no formato brasileiro (dd/mm/aaaa). */
export const versaoBR = () => LEGAL.versao.split('-').reverse().join('/');
