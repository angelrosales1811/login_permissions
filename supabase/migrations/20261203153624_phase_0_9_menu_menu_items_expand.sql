BEGIN;

DO $preflight$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.menu_items AS menu_item
    INNER JOIN public.menus AS menu ON menu.id = menu_item.menu_id
    WHERE menu.application_id IS DISTINCT FROM menu_item.application_id
  ) THEN
    RAISE EXCEPTION 'Cannot migrate menu items: menu and item applications do not match';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.menu_items AS menu_item
    INNER JOIN public.menus AS menu ON menu.id = menu_item.menu_id
    WHERE length(menu.internal_name || '/' || menu_item.internal_name) > 500
  ) THEN
    RAISE EXCEPTION 'Cannot migrate menu items: a generated relationship description exceeds 500 characters';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.menu_items
    WHERE display_order < 0
  ) THEN
    RAISE EXCEPTION 'Cannot migrate menu items: display_order contains negative values';
  END IF;
END;
$preflight$;

ALTER TABLE public.menus
  ADD CONSTRAINT uq_menus_id_application_id UNIQUE (id, application_id);

ALTER TABLE public.menu_items
  ADD CONSTRAINT uq_menu_items_id_application_id UNIQUE (id, application_id);

CREATE TABLE public.menu_menu_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  menu_id uuid NOT NULL,
  menu_item_id uuid NOT NULL,
  application_id uuid NOT NULL,
  description varchar(500),
  display_order integer NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  ip_creation varchar(45),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  ip_update varchar(45),
  CONSTRAINT fk_menu_menu_items_application
    FOREIGN KEY (application_id) REFERENCES public.applications(id),
  CONSTRAINT fk_menu_menu_items_menu_application
    FOREIGN KEY (menu_id, application_id)
    REFERENCES public.menus (id, application_id),
  CONSTRAINT fk_menu_menu_items_item_application
    FOREIGN KEY (menu_item_id, application_id)
    REFERENCES public.menu_items (id, application_id),
  CONSTRAINT uq_menu_menu_items_menu_item UNIQUE (menu_id, menu_item_id),
  CONSTRAINT ck_menu_menu_items_display_order CHECK (display_order >= 0)
);

WITH menu_max_orders AS (
  SELECT menu_id, MAX(display_order) AS max_display_order
  FROM public.menu_items
  GROUP BY menu_id
),
items_to_reorder AS (
  SELECT
    menu_item.id,
    COALESCE(menu_max_orders.max_display_order, -1)
      + ROW_NUMBER() OVER (PARTITION BY menu_item.menu_id ORDER BY menu_item.id) AS assigned_order
  FROM public.menu_items AS menu_item
  LEFT JOIN menu_max_orders ON menu_max_orders.menu_id = menu_item.menu_id
  WHERE menu_item.active IS DISTINCT FROM true
    OR menu_item.display_order IS NULL
)
INSERT INTO public.menu_menu_items (
  menu_id,
  menu_item_id,
  application_id,
  description,
  display_order,
  active,
  created_by,
  created_at,
  ip_creation,
  updated_by,
  updated_at,
  ip_update
)
SELECT
  menu_item.menu_id,
  menu_item.id,
  menu_item.application_id,
  menu.internal_name || '/' || menu_item.internal_name,
  CASE
    WHEN menu_item.active IS TRUE AND menu_item.display_order IS NOT NULL
      THEN menu_item.display_order
    ELSE items_to_reorder.assigned_order
  END::integer,
  true,
  menu_item.created_by,
  COALESCE(menu_item.created_at, pg_catalog.now()),
  menu_item.ip_creation,
  menu_item.updated_by,
  COALESCE(menu_item.updated_at, pg_catalog.now()),
  menu_item.ip_update
FROM public.menu_items AS menu_item
INNER JOIN public.menus AS menu ON menu.id = menu_item.menu_id
LEFT JOIN items_to_reorder ON items_to_reorder.id = menu_item.id;

CREATE INDEX idx_menu_menu_items_menu_id
  ON public.menu_menu_items (menu_id);
CREATE INDEX idx_menu_menu_items_menu_item_id
  ON public.menu_menu_items (menu_item_id);
CREATE INDEX idx_menu_menu_items_application_id
  ON public.menu_menu_items (application_id);
CREATE INDEX idx_menu_menu_items_active
  ON public.menu_menu_items (active);
CREATE UNIQUE INDEX ux_menu_menu_items_menu_display_order_active
  ON public.menu_menu_items (menu_id, display_order)
  WHERE active IS TRUE;

CREATE OR REPLACE FUNCTION security.set_menu_menu_items_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION security.set_menu_menu_items_updated_at()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS menu_menu_items_set_updated_at ON public.menu_menu_items;
CREATE TRIGGER menu_menu_items_set_updated_at
  BEFORE UPDATE ON public.menu_menu_items
  FOR EACH ROW
  EXECUTE FUNCTION security.set_menu_menu_items_updated_at();

DROP TRIGGER IF EXISTS menu_menu_items_permission_tree_cache_revision
  ON public.menu_menu_items;
CREATE TRIGGER menu_menu_items_permission_tree_cache_revision
  AFTER INSERT OR UPDATE OR DELETE ON public.menu_menu_items
  FOR EACH STATEMENT
  EXECUTE FUNCTION security.bump_permission_tree_global_revision();

DROP TRIGGER IF EXISTS menu_menu_items_permission_tree_cache_revision_truncate
  ON public.menu_menu_items;
CREATE TRIGGER menu_menu_items_permission_tree_cache_revision_truncate
  AFTER TRUNCATE ON public.menu_menu_items
  FOR EACH STATEMENT
  EXECUTE FUNCTION security.bump_permission_tree_global_revision();

ALTER TABLE public.menu_menu_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.menu_menu_items
  FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.menu_menu_items TO service_role;

COMMIT;

-- This is an expand migration. Keep menu_items.menu_id and
-- menu_items.display_order until the backend no longer reads or writes them.