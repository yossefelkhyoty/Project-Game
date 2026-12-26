-- ============================================================================
-- El-Mashro3 (المشروع) — Departments, Equipment Licenses & Daily Quests Migration
-- Safe & idempotent: run inside Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- 1) Persist unlocked categories, cleaner state, current day, and quest tracking per project
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS unlocked_categories JSONB NOT NULL DEFAULT '["dairy_drinks","snacks_grocery"]'::jsonb,
  ADD COLUMN IF NOT EXISTS hired_cleaner BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS current_day INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS completed_quest_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS claimed_quest_ids JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Backfill newly added columns from existing store_meta when upgrading older rows
UPDATE public.projects
SET
  hired_cleaner = COALESCE((store_meta->>'storeCleanerHired')::boolean, hired_cleaner),
  completed_quest_ids = COALESCE(store_meta->'completedTaskIds', completed_quest_ids),
  claimed_quest_ids = COALESCE(store_meta->'claimedQuestIds', claimed_quest_ids)
WHERE store_meta IS NOT NULL;

-- 2) Persist per-day quest progress & atomic single-claim state
ALTER TABLE public.project_quests
  ADD COLUMN IF NOT EXISTS day_number INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS claimed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ;

-- Replace legacy (project_id, quest_id) uniqueness with per-day composite uniqueness (project_id, quest_id, day_number)
ALTER TABLE public.project_quests
  DROP CONSTRAINT IF EXISTS project_quests_project_id_quest_id_key;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'project_quests_project_quest_day_key'
  ) THEN
    ALTER TABLE public.project_quests
      ADD CONSTRAINT project_quests_project_quest_day_key
      UNIQUE (project_id, quest_id, day_number);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_project_quests_day
  ON public.project_quests (project_id, day_number, claimed);

-- 3) Ensure project_furniture accepts specialty fixtures ('ice_cream_freezer', 'bakery_rack', 'coffee_station')
--    alongside standard types ('shelf', 'shelf_mint', 'fridge', 'fridge_double', 'produce_stand', 'stand_produce')
ALTER TABLE public.project_furniture
  DROP CONSTRAINT IF EXISTS project_furniture_type_check;

CREATE INDEX IF NOT EXISTS idx_project_furniture_type
  ON public.project_furniture (project_id, type);
