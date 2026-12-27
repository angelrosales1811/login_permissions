DO $pg_cron_check$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'pg_cron') THEN
    RAISE EXCEPTION 'La extensión pg_cron debe estar habilitada antes de aplicar esta migración';
  END IF;
END
$pg_cron_check$;

CREATE TABLE security.monitoring_usage_events (
  log_id bigint PRIMARY KEY,
  created_at timestamptz NOT NULL,
  application_id uuid,
  resource_key text NOT NULL,
  catalog_ids uuid[] NOT NULL
);

CREATE INDEX monitoring_usage_events_time_app_idx
  ON security.monitoring_usage_events (created_at, application_id);

CREATE TABLE security.monitoring_usage_resource_hourly (
  bucket_start timestamptz NOT NULL,
  application_id uuid,
  resource_key text NOT NULL,
  request_count bigint NOT NULL,
  last_used_at timestamptz NOT NULL,
  CONSTRAINT monitoring_usage_resource_hourly_key
    UNIQUE NULLS NOT DISTINCT (bucket_start, application_id, resource_key)
);

CREATE TABLE security.monitoring_usage_catalog_hourly (
  bucket_start timestamptz NOT NULL,
  application_id uuid,
  catalog_id uuid NOT NULL,
  request_count bigint NOT NULL,
  last_used_at timestamptz NOT NULL,
  CONSTRAINT monitoring_usage_catalog_hourly_key
    UNIQUE NULLS NOT DISTINCT (bucket_start, application_id, catalog_id)
);

CREATE TABLE security.monitoring_usage_processor (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  forward_cursor bigint NOT NULL DEFAULT 0,
  reconciliation_cursor bigint NOT NULL DEFAULT 0,
  initial_reconciliation_complete boolean NOT NULL DEFAULT false,
  last_processed_at timestamptz
);

INSERT INTO security.monitoring_usage_processor (singleton) VALUES (true);

REVOKE ALL ON security.monitoring_usage_events, security.monitoring_usage_resource_hourly,
  security.monitoring_usage_catalog_hourly, security.monitoring_usage_processor
  FROM PUBLIC, anon, authenticated;

CREATE FUNCTION security.monitoring_usage_resource(p_method text, p_endpoint text)
RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE
SET search_path = pg_catalog
AS $$
  SELECT CASE
    WHEN upper(p_method) = 'GET'
      AND split_part(p_endpoint, '?', 1) IN (
        '/api/v1/monitoring/health', '/api/v1/monitoring/usage',
        '/api/v1/monitoring/security', '/api/v1/monitoring/dashboard',
        '/api/v1/monitoring/diagnostics/summary',
        '/api/v1/monitoring/diagnostics/issues',
        '/api/v1/monitoring/users/active', '/api/v1/monitoring/users/top',
        '/api/v1/monitoring/users/inactive',
        '/api/v1/monitoring/catalogs/by-application',
        '/api/v1/monitoring/catalogs/orphans',
        '/api/v1/monitoring/catalogs/top-used',
        '/api/v1/monitoring/catalogs/recent',
        '/api/v1/monitoring/applications/top-used'
      ) THEN 'monitoring'
    WHEN upper(p_method) IN ('GET', 'POST')
      AND split_part(p_endpoint, '?', 1) IN (
        '/api/v1/applications', '/api/v1/users', '/api/v1/roles',
        '/api/v1/modules', '/api/v1/resources', '/api/v1/permissions'
      ) THEN split_part(split_part(p_endpoint, '?', 1), '/', 4)
    WHEN upper(p_method) = 'GET'
      AND split_part(p_endpoint, '?', 1) IN (
        '/api/v1/sessions', '/api/v1/sessions/active',
        '/api/v1/sessions/stats', '/api/v1/sessions/me'
      ) THEN 'sessions'
    WHEN upper(p_method) = 'GET'
      AND split_part(p_endpoint, '?', 1) IN (
        '/api/v1/audit', '/api/v1/audit/rbac', '/api/v1/audit/history',
        '/api/v1/audit/access-history', '/api/v1/audit/rbac-metrics',
        '/api/v1/audit/entities'
      ) THEN 'audit'
    WHEN upper(p_method) IN ('GET', 'PATCH')
      AND split_part(p_endpoint, '?', 1) ~*
        '^/api/v1/(applications|users|roles|modules|resources|permissions)/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      THEN split_part(split_part(p_endpoint, '?', 1), '/', 4)
    WHEN upper(p_method) = 'GET'
      AND split_part(p_endpoint, '?', 1) IN (
        '/api/v1/navigation/my-menu', '/api/v1/navigation/menus',
        '/api/v1/navigation/menu-items', '/api/v1/navigation/history',
        '/api/v1/navigation/export'
      ) THEN 'navigation'
    WHEN upper(p_method) IN ('GET', 'PATCH')
      AND split_part(p_endpoint, '?', 1) ~*
        '^/api/v1/navigation/(menus|menu-items)/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      THEN 'navigation'
    WHEN upper(p_method) IN ('GET', 'PATCH')
      AND split_part(p_endpoint, '?', 1) ~*
        '^/api/v1/navigation/menus/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/items/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      THEN 'navigation'
    WHEN (upper(p_method), split_part(p_endpoint, '?', 1)) IN (
      ('POST', '/api/v1/auth/login'), ('GET', '/api/v1/auth/me'),
      ('POST', '/api/v1/auth/refresh'), ('POST', '/api/v1/auth/logout'),
      ('POST', '/api/v1/auth/logout-all'), ('POST', '/api/v1/auth/token/introspect')
    ) THEN 'authentication'
    ELSE 'unclassified'
  END
$$;

CREATE FUNCTION security.monitoring_usage_process_slice(p_after bigint, p_limit integer)
RETURNS bigint
LANGUAGE plpgsql
SET search_path = pg_catalog, security
AS $$
DECLARE
  v_last_id bigint;
BEGIN
  WITH candidates AS MATERIALIZED (
    SELECT id, created_at, application_id, action, method, endpoint
    FROM security.user_access_log
    WHERE id > p_after
    ORDER BY id
    LIMIT p_limit
  ),
  inserted AS (
    INSERT INTO security.monitoring_usage_events
      (log_id, created_at, application_id, resource_key, catalog_ids)
    SELECT id, created_at, application_id,
      security.monitoring_usage_resource(method, endpoint),
      CASE WHEN coalesce(endpoint, '') LIKE '%/monitoring/%' THEN ARRAY[]::uuid[]
        ELSE ARRAY(
          SELECT DISTINCT matches.captures[1]::uuid
          FROM regexp_matches(
            split_part(coalesce(endpoint, ''), '?', 1),
            '([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})',
            'g'
          ) AS matches(captures)
        )
      END
    FROM candidates
    WHERE action = 'ACCESS' AND created_at IS NOT NULL
    ON CONFLICT (log_id) DO NOTHING
    RETURNING *
  ),
  resource_upsert AS (
    INSERT INTO security.monitoring_usage_resource_hourly
      (bucket_start, application_id, resource_key, request_count, last_used_at)
    SELECT date_trunc('hour', created_at, 'UTC'), application_id, resource_key,
      count(*), max(created_at)
    FROM inserted
    GROUP BY 1, 2, 3
    ON CONFLICT ON CONSTRAINT monitoring_usage_resource_hourly_key DO UPDATE SET
      request_count = security.monitoring_usage_resource_hourly.request_count + excluded.request_count,
      last_used_at = greatest(security.monitoring_usage_resource_hourly.last_used_at, excluded.last_used_at)
    RETURNING 1
  ),
  catalog_upsert AS (
    INSERT INTO security.monitoring_usage_catalog_hourly
      (bucket_start, application_id, catalog_id, request_count, last_used_at)
    SELECT date_trunc('hour', i.created_at, 'UTC'), i.application_id, catalog_id,
      count(*), max(i.created_at)
    FROM inserted i CROSS JOIN LATERAL unnest(i.catalog_ids) AS catalog_id
    GROUP BY 1, 2, 3
    ON CONFLICT ON CONSTRAINT monitoring_usage_catalog_hourly_key DO UPDATE SET
      request_count = security.monitoring_usage_catalog_hourly.request_count + excluded.request_count,
      last_used_at = greatest(security.monitoring_usage_catalog_hourly.last_used_at, excluded.last_used_at)
    RETURNING 1
  )
  SELECT max(id) INTO v_last_id FROM candidates;

  RETURN v_last_id;
END
$$;

CREATE FUNCTION security.monitoring_usage_process_batch()
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, security
AS $$
DECLARE
  v_state security.monitoring_usage_processor%ROWTYPE;
  v_forward bigint;
  v_reconciliation bigint;
BEGIN
  IF NOT pg_try_advisory_xact_lock(18273645, 20261227) THEN
    RETURN;
  END IF;

  SELECT * INTO STRICT v_state FROM security.monitoring_usage_processor WHERE singleton FOR UPDATE;
  v_forward := security.monitoring_usage_process_slice(v_state.forward_cursor, 1000);
  v_reconciliation := security.monitoring_usage_process_slice(v_state.reconciliation_cursor, 1000);

  UPDATE security.monitoring_usage_processor SET
    forward_cursor = coalesce(v_forward, forward_cursor),
    reconciliation_cursor = coalesce(v_reconciliation, 0),
    initial_reconciliation_complete = initial_reconciliation_complete OR v_reconciliation IS NULL,
    last_processed_at = clock_timestamp()
  WHERE singleton;
END
$$;

REVOKE ALL ON FUNCTION security.monitoring_usage_resource(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION security.monitoring_usage_process_slice(bigint, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION security.monitoring_usage_process_batch() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule(
  'monitoring-usage-preaggregation',
  '* * * * *',
  'SELECT security.monitoring_usage_process_batch()'
);