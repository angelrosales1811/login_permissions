BEGIN;

ALTER TABLE public.menu_items
  DROP COLUMN IF EXISTS display_order;

COMMIT;