-- Hardcore mode is removed from the app: no endpoint writes these columns and no code reads them, so
-- the failures they recorded are no longer a concept the review can show.
ALTER TABLE interviews
    DROP COLUMN IF EXISTS failed_class,
    DROP COLUMN IF EXISTS failed_turn,
    DROP COLUMN IF EXISTS hardcore;

ALTER TABLE interview_templates
    DROP COLUMN IF EXISTS hardcore;
