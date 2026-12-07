BEGIN;

ALTER TABLE public.menu_items
  DROP CONSTRAINT IF EXISTS fk_menu_item_menu;

DROP INDEX IF EXISTS public.idx_menu_items_menu;
DROP INDEX IF EXISTS public.ux_menu_items_menu_display_order;

ALTER TABLE public.menu_items
  DROP COLUMN IF EXISTS menu_id;

COMMIT;