# Relatório de segurança, LGPD e privacidade (auditoria de 15/12/2026, atualizado em 21/12/2026)

> Autorrevisão técnica, **não** é auditoria independente nem parecer jurídico. Nenhum item abaixo é "aprovado" sem teste executado (coluna Evidência). Os textos legais são modelos e precisam de revisão por advogado.

## Situação por requisito
| Requisito | Situação | Evidência | Pendência |
|---|---|---|---|
| Senhas | APROVADO | PBKDF2-SHA512 100 mil iterações (teto do Workers); política 10+ caracteres, letras e números, bloqueio de senhas comuns/repetidas/com nome ou e-mail (`test/security1.test.ts`) | Sem consulta a base de senhas vazadas (exigiria serviço externo) |
| Tentativas de login | APROVADO | Limite por rota + bloqueio progressivo por par e-mail+IP (1, 2, 4… até 30 min) e por IP; dono da conta em outro IP não é bloqueado (`security2`) | Limite por rota em memória no Worker é aproximado |
| Enumeração de contas | PARCIAL | Login, recuperação e tempo de resposta são genéricos | Cadastro e convite ainda dizem "e-mail já cadastrado" (corrigir exige confirmação de e-mail no cadastro) |
| Recuperação de senha | APROVADO | Token aleatório, só hash no banco, uso único, 1 h, rota com limite, aviso por e-mail ao titular, sessões encerradas (`security1`, `phase4`) | — |
| MFA | PARCIAL | TOTP com códigos de recuperação de uso único, segredo cifrado no banco, login exige o código (`security2`) | Obrigatório só como aviso para administradores (não bloqueia, para não trancar contas existentes). Passar a exigir após todos os admins ativarem |
| Sessões | APROVADO | Cookie HttpOnly/Secure/SameSite, só hash no banco, lista de aparelhos, encerrar uma/todas, troca de senha encerra as outras, alerta de novo acesso por e-mail (`security2`) | Sem expiração por inatividade (fixa em 14 dias) |
| RLS / isolamento multi-tenant | PARCIAL | Varredura automática de todas as rotas autenticadas com `:id` mostra que a org B não lê nem altera dados da org A (`security3`) | RLS ligado sem políticas e API conecta como dono: isolamento depende do código. Defesa em profundidade (papel sem BYPASSRLS + políticas) exige mudar a conexão do banco |
| APIs | PARCIAL | Validação com zod, Origin/CSRF, headers, upload por conteúdo | CSP ainda com `'unsafe-inline'`; sem teste de invasão |
| Segredos e dependências | PARCIAL | `npm audit` sem vulnerabilidades; CI com gitleaks e audit; Dependabot | Gitleaks só roda no GitHub (não executado localmente) |
| LGPD (direitos do titular) | PARCIAL | Exportar e anonimizar com auditoria (`docs/LGPD.md`) | Sem protocolo/prazo formal automatizado; bases legais e DPO são decisões da imobiliária |
| Cookies | APROVADO | Só cookie estritamente necessário de sessão; sem analytics; política publicada | Revisar se um dia houver rastreadores |
| Exclusão | APROVADO | Exclusão de conta e anonimização testadas | Backups mantêm dados até expirar |
| Incidentes | PARCIAL | Procedimento em `docs/INCIDENTES.md` | Depende de pessoas; modelos precisam de validação jurídica |
| Backups | PARCIAL | Ponto de restauração do Neon criado antes das migrações (21/12/2026); `scripts/backup.sh` | Restauração nunca testada em ambiente real |

## Mudanças desta entrega
Migração `025_security_hardening.sql` (só adiciona; reversão descrita no próprio arquivo), `lib/lockout.ts`, `lib/mfa.ts`, `routes/security.ts`, tela Segurança em Minha conta, código no login, varredura de isolamento, CI de segurança, Dependabot e atualização de dependência com falha crítica (`cross-spawn`).

## Riscos residuais
Sem teste de invasão independente; PBKDF2 abaixo do recomendado pela OWASP; RLS sem políticas; MFA de administradores ainda não obrigatório; textos jurídicos sem revisão profissional.
