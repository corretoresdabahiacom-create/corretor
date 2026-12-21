-- Segurança: bloqueio progressivo de login, sessões com aparelho/IP, MFA (TOTP) com códigos de recuperação.
-- Só ADICIONA tabelas e colunas (nenhum dado existente é alterado ou apagado).
-- Reversão: DROP TABLE login_attempts, user_mfa, mfa_recovery; ALTER TABLE sessions DROP COLUMN ip, user_agent, last_seen_at.
CREATE TABLE IF NOT EXISTS login_attempts (
  key text PRIMARY KEY,                       -- "par:<e-mail>|<ip>" ou "ip:<ip>"
  fails int NOT NULL DEFAULT 0,
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS ip text;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS user_agent text;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS last_seen_at timestamptz NOT NULL DEFAULT now();
CREATE TABLE IF NOT EXISTS user_mfa (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  secret_enc text NOT NULL,                   -- segredo TOTP cifrado (AES-GCM, chave derivada de FORM_SECRET)
  enabled_at timestamptz,                     -- NULL = configuração iniciada, ainda não confirmada
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS mfa_recovery (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  used_at timestamptz,
  PRIMARY KEY (user_id, code_hash)
);
ALTER TABLE login_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_mfa ENABLE ROW LEVEL SECURITY;
ALTER TABLE mfa_recovery ENABLE ROW LEVEL SECURITY;
