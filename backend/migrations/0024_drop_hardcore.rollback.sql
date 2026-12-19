-- Recreated empty: rolling back to a build that reads these columns boots against "hardcore off, no
-- failures recorded", so no old run reads back as failed.
ALTER TABLE interviews
    ADD COLUMN IF NOT EXISTS hardcore BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS failed_turn SMALLINT,
    ADD COLUMN IF NOT EXISTS failed_class TEXT CHECK (failed_class IN ('inaccuracy', 'mistake', 'blunder'));

ALTER TABLE interview_templates
    ADD COLUMN IF NOT EXISTS hardcore BOOLEAN NOT NULL DEFAULT false;
