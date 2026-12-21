# Resposta a incidentes de segurança com dados pessoais (modelo)
> Modelo operacional. A decisão de comunicar ANPD/titulares é do controlador (a imobiliária) com seu advogado. Resolução CD/ANPD nº 15/2024: comunicação em até **3 dias úteis** da ciência de incidente com risco relevante.
1. **Conter (primeiras horas):** encerrar sessões (Minha conta > Segurança), trocar senhas, rotacionar `DATABASE_URL` no Neon e `FORM_SECRET` no Cloudflare (rotacionar `FORM_SECRET` invalida os segredos de MFA cifrados: os usuários precisarão reconfigurar a verificação).
2. **Registrar:** data/hora da ciência, descrição, dados e titulares afetados, causa provável, medidas. **Guardar o registro por 5 anos**, mesmo se não houver comunicação.
3. **Avaliar risco:** consultar o log de auditoria (admin), logs do Worker e do Neon.
4. **Comunicar:** se houver risco ou dano relevante, avisar a ANPD e os titulares (descrição, dados, riscos, medidas, contato do encarregado). Nada é enviado automaticamente pelo sistema.
5. **Corrigir e aprender:** corrigir a causa, atualizar `docs/RELATORIO-SEGURANCA.md` e este documento.
Restaurar dados: Neon > snapshots (há um criado em 21/12/2026 antes da migração 025).
