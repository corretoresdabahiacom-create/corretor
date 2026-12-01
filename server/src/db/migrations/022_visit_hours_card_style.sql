-- Horários de atendimento para visitas, por corretor (dias, duração, antecedência e intervalo).
ALTER TABLE users ADD COLUMN IF NOT EXISTS visit_hours JSONB;
