# Privacidade e LGPD — o que o sistema faz e o que falta

> Este documento descreve **ferramentas e procedimentos operacionais**. Não é parecer jurídico, não garante conformidade com a Lei 13.709/2018 e **precisa de revisão por advogado** antes de ser adotado como política.

## O que o sistema oferece
| Necessidade | Como fazer | Observações |
|---|---|---|
| Cópia dos dados de um titular | Pessoas → abrir cadastro → **Exportar dados (LGPD)** (admin e gestor) | JSON com cadastro, interações, negócios, propostas, reservas, tarefas, eventos, lista de arquivos, contratos e contatos recebidos pelo site. Não inclui o conteúdo dos arquivos. Fica registrado na auditoria. |
| Apagar/anonimizar um titular | Pessoas → cadastro → **Anonimizar…** (somente admin) | Irreversível. Remove nome, documento, telefones, e-mails, endereço, observações, interações, documentos e contatos do site ligados à pessoa. Mantém negócios e contratos sem identificá-la. **Bloqueia** se houver contrato ativo. |
| Retenção de contatos do site | Minha conta → Privacidade → **Apagar contatos antigos** (admin, mínimo 30 dias) | Apaga contatos recebidos pelo site que não viraram cliente. Não é automático: alguém precisa executar (sugestão: trimestral). |
| Consentimento no site | Formulários públicos exigem marcar a autorização; o texto aceito fica gravado junto com o contato | Revise o texto (`CONSENT_TEXT`) com seu advogado. |
| Acesso mínimo | Papéis admin/gestor/corretor/assistente/consulta; CPF/CNPJ e observações privadas só para quem tem permissão | Verificado no servidor. |
| Rastreabilidade | Auditoria de exportações, anonimizações, exclusão de conta e limpezas | A auditoria não guarda dados pessoais do titular. |
| Exclusão da conta | Minha conta → Excluir (admin apaga a imobiliária inteira) | Apaga em cascata dados, arquivos, site e cartão. |

## Limites conhecidos (não esconda do cliente)
- Textos livres (tarefas, eventos, negócios, propostas, observações de contratos) **não são reescritos** na anonimização: revise se citam o nome da pessoa.
- **Backups** (Neon: histórico de restauração limitado; backups feitos por você com `scripts/backup.sh`) mantêm os dados até expirarem.
- Não há exportação em lote nem portabilidade em formato padronizado além do JSON.
- Não há controle de bases legais por finalidade, nem registro formal de operações (ROPA), nem DPO designado: são decisões da imobiliária.
- Logs de acesso do provedor de hospedagem (Cloudflare, com Observability ligado no Worker) e do banco (Neon) seguem as políticas desses provedores. Endereços com token (ex.: link da agenda) podem aparecer nesses logs.
- O mapa usa tiles do OpenStreetMap e o endereço digitado em "Localizar pelo endereço" é enviado ao Nominatim (OpenStreetMap). Nenhum dado de pessoas é enviado.

## Procedimento sugerido para pedidos de titulares (rascunho)
1. Confirme a identidade do solicitante por um canal já conhecido (não aceite só um e-mail novo).
2. Registre o pedido (data, tipo: acesso, correção, eliminação, portabilidade).
3. Acesso/portabilidade: use **Exportar dados** e envie por canal seguro (não por mensagem aberta).
4. Eliminação: verifique obrigações de guarda (contratos, fiscais). Se não houver impedimento, **Anonimizar**; se houver contrato ativo, encerre antes.
5. Responda dentro do prazo definido pela lei e guarde a evidência (a auditoria já registra a execução).

## Procedimento sugerido para incidentes de segurança (rascunho)
1. **Conter:** troque a senha dos usuários afetados (o sistema encerra sessões ao trocar a senha), revogue acessos, rotacione `DATABASE_URL`/senha do banco no Neon e `FORM_SECRET` nos segredos do Worker (Cloudflare).
2. **Avaliar:** consulte o log de auditoria (admin) e os logs do Worker (Cloudflare → Observability) e do Neon: quais dados, quantos titulares, desde quando.
3. **Registrar:** data/hora, descrição, dados envolvidos, medidas tomadas.
4. **Comunicar:** com seu advogado, decida se há risco relevante aos titulares e se é preciso avisar a ANPD e os titulares dentro do prazo legal.
5. **Corrigir e aprender:** corrija a causa, atualize este documento e `docs/SEGURANCA.md`.

## Retenção sugerida (a validar juridicamente)
| Dado | Sugestão inicial |
|---|---|
| Contatos do site não convertidos | 12 meses |
| Cadastro de cliente sem negócio ativo | revisar anualmente |
| Contratos e comprovantes | prazo legal/contábil aplicável |
| Backups | conforme política do provedor; documente |


## Contratos gerados (fase 19)
O texto dos contratos criados na pasta do cliente contém dados pessoais (nome, CPF, endereço). Acesso: administrador, gestor e corretor. Links de compartilhamento expiram (1 a 30 dias), podem ser cancelados e mostram o texto inteiro a quem tiver o link. A anonimização da pessoa apaga esses contratos; a exportação do titular os inclui. Revise com o jurídico o prazo de guarda de contratos assinados antes de anonimizar.


## Pedidos de aviso de novos imóveis (fase 22)
A vitrine coleta nome, telefone/e-mail e critérios de busca em `property_alerts`, com o texto de consentimento gravado. Esses dados entram na exportação (`pedidos_de_aviso`) e são apagados na anonimização da pessoa (casando por telefone/e-mail); o corretor também pode excluir o pedido a qualquer momento. Sem envio automático.

## Foto e redes sociais no cartão digital
A foto e os links de redes sociais do corretor ficam em uma página **pública** (`/c/...`), por escolha dele ao enviá-los. Para remover, use "Remover" na foto e apague os campos das redes no editor do cartão; ao desativar o usuário a página deixa de ser exibida.

## Termos de Uso, Política de Privacidade e aceite (rascunho para revisão jurídica)
- Páginas públicas `/termos` (com a seção **Cookies**, `#cookies`) e `/privacidade` (com `#coleta` e `#visitantes`), em `web/src/pages/Legal.tsx`. Abrem sem login.
- **Dados da empresa** (razão social, CNPJ, endereço, contato, encarregado, foro) ficam só em `web/src/legal.ts`, como marcadores `[…]` até serem preenchidos. Aparecem no rodapé das telas de entrada, do app e das páginas legais.
- **Aceite obrigatório**: o cadastro (`/cadastrar`) e o convite exigem marcar "Li e aceito"; a API recusa sem `acceptTerms: true` e grava `users.terms_accepted_at` e `users.terms_version` (migração 024).
- **Contas antigas ou versão nova**: o app mostra um aviso com "Li e aceito" (`POST /api/auth/accept-terms`, registrado na auditoria). Ao mudar os textos, atualize `versao` em `web/src/legal.ts` e `TERMS_VERSION` em `server/src/lib/legal.ts` (um teste confere que são iguais).
- **Cookies**: só essenciais (sessão `imobflow_sid`, preferências no armazenamento local, cache do app instalado e, se ligado, Turnstile). Sem analytics nem pixel, por isso não há banner de consentimento; se algum rastreador for adicionado, ele precisa de consentimento prévio.
- Sites dos corretores (`/v/…`) e a página do imóvel (`/p/…`) têm link "Privacidade" para `/privacidade#visitantes`.
