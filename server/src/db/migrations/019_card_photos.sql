-- Foto do corretor no cartão de visita (uma por usuário). O arquivo fica no storage; aqui só os metadados.
CREATE TABLE IF NOT EXISTS user_photos (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  storage_key TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE user_photos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE user_photos FROM PUBLIC;
