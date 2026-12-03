BEGIN;

ALTER TABLE public.menu_items
  ALTER COLUMN menu_id DROP NOT NULL,
  ALTER COLUMN display_order DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS ux_menu_items_internal_name
  ON public.menu_items (internal_name);

COMMENT ON COLUMN public.menu_items.menu_id IS
  'Deprecated - usar menu_menu_items.';
COMMENT ON COLUMN public.menu_items.display_order IS
  'Deprecated - usar menu_menu_items.display_order.';

COMMIT;