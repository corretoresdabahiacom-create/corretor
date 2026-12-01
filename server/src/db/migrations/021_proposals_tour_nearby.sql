-- Proposta pelo site (novo tipo de contato), tour virtual 360°, cache do "o que tem perto" e origem dos eventos.
ALTER TABLE portal_leads DROP CONSTRAINT IF EXISTS portal_leads_kind_check;
ALTER TABLE portal_leads ADD CONSTRAINT portal_leads_kind_check CHECK (kind IN ('interesse','avaliacao','proposta'));
ALTER TABLE properties ADD COLUMN IF NOT EXISTS tour_url TEXT;
CREATE TABLE IF NOT EXISTS property_nearby (
  property_id UUID PRIMARY KEY REFERENCES properties(id) ON DELETE CASCADE,
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  lat NUMERIC(9,6) NOT NULL,
  lng NUMERIC(9,6) NOT NULL,
  data JSONB NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE property_nearby ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE property_nearby FROM PUBLIC;
-- Visitas marcadas pelo próprio visitante no site ficam com source='site' (o corretor confirma).
ALTER TABLE events ADD COLUMN IF NOT EXISTS source TEXT;
CREATE INDEX IF NOT EXISTS events_owner_time_idx ON events(owner_user_id, starts_at) WHERE status IN ('agendado','reagendado');
