-- ============================================================================
-- El-Mashro3 (المشروع) — Meat/Poultry/Fish Dept, Weekly Quests & Missing Comments
-- Safe & idempotent: does not modify previous migrations.
-- ============================================================================

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS weekly_quests JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS missing_comments JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_project_furniture_butcher_fish
  ON public.project_furniture (project_id)
  WHERE type = 'dept_butcher_fish';
