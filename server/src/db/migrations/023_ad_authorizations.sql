-- Autorizações de publicidade de imóveis: formulário estruturado, PDF emitido (imutável), envio ao cliente,
-- PDF assinado anexado (nunca substitui o anterior) e histórico de tudo o que aconteceu.
CREATE TABLE IF NOT EXISTS ad_authorizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  number INT NOT NULL,                                    -- sequência por imobiliária (AP-0001)
  person_id UUID NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  property_id UUID REFERENCES properties(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho','emitido','aguardando_assinatura','assinado','cancelado')),
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  modalities TEXT[] NOT NULL DEFAULT '{}',
  exclusive BOOLEAN NOT NULL DEFAULT false,
  valid_from DATE,
  valid_until DATE,
  replaces_id UUID REFERENCES ad_authorizations(id) ON DELETE SET NULL,
  issued_at TIMESTAMPTZ,
  issued_by UUID REFERENCES users(id),
  sent_at TIMESTAMPTZ,
  signed_received_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  cancel_reason TEXT,
  created_by UUID REFERENCES users(id),
  updated_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, number)
);
CREATE INDEX IF NOT EXISTS ad_auth_org ON ad_authorizations(org_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS ad_auth_person ON ad_authorizations(org_id, person_id);

-- Arquivos: 'emitido' = PDF gerado pelo sistema na emissão; 'assinado' = PDF devolvido pelo cliente (cada envio é guardado).
CREATE TABLE IF NOT EXISTS ad_authorization_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  auth_id UUID NOT NULL REFERENCES ad_authorizations(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('emitido','assinado')),
  filename TEXT NOT NULL,
  mime TEXT NOT NULL,
  size_bytes INT NOT NULL,
  sha256 TEXT NOT NULL,
  storage_key TEXT NOT NULL UNIQUE,
  has_signature_field BOOLEAN,                            -- o PDF traz campo de assinatura digital (NÃO é validação)
  check_status TEXT NOT NULL DEFAULT 'nao_verificada' CHECK (check_status IN ('nao_verificada','conferida_manual')),
  checked_by UUID REFERENCES users(id),
  checked_at TIMESTAMPTZ,
  uploaded_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ad_auth_files ON ad_authorization_files(auth_id, created_at);

CREATE TABLE IF NOT EXISTS ad_authorization_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  auth_id UUID NOT NULL REFERENCES ad_authorizations(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  detail JSONB NOT NULL DEFAULT '{}'::jsonb,
  user_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ad_auth_events ON ad_authorization_events(auth_id, created_at);

-- Link temporário para o cliente baixar o PDF emitido (só o hash fica no banco; revogável).
CREATE TABLE IF NOT EXISTS ad_authorization_shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  auth_id UUID NOT NULL REFERENCES ad_authorizations(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  views INT NOT NULL DEFAULT 0,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ad_auth_shares ON ad_authorization_shares(auth_id);

ALTER TABLE ad_authorizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE ad_authorization_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE ad_authorization_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE ad_authorization_shares ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE ad_authorizations, ad_authorization_files, ad_authorization_events, ad_authorization_shares FROM PUBLIC;
