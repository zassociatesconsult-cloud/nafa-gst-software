-- 002_ai_settings.sql: Optional per-company Gemini API key + AI usage tracking
ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS gemini_api_key TEXT DEFAULT '';

CREATE TABLE IF NOT EXISTS ai_usage_logs (
  id BIGSERIAL PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  feature TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ai_usage_company ON ai_usage_logs(company_id, created_at DESC);
