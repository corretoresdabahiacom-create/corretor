-- "Baixou o preço": última redução feita depois de publicado ({purpose, from, to, at}). Limpa quando o preço sobe.
ALTER TABLE properties ADD COLUMN IF NOT EXISTS price_drop JSONB;
-- Fotos marcadas como planta baixa usam doc_type='planta' (categoria continua 'foto').
CREATE INDEX IF NOT EXISTS files_plan_idx ON files(property_id) WHERE category='foto' AND doc_type='planta';
