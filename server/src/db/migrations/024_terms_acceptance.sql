-- Registro do aceite dos Termos de Uso e da Política de Privacidade da plataforma (quem aceitou, quando e qual versão).
-- Colunas novas e opcionais: contas antigas ficam com NULL até aceitarem pelo aviso dentro do app. Não apaga nem altera dados.
ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_version TEXT;
