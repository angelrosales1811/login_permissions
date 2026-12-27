import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { MonitoringAnalyticsQueryDto } from '../dto/monitoring-analytics-query.dto';
import { MonitoringUsageService } from './monitoring-usage.service';

interface EmbeddedPostgres {
  exec(sql: string): Promise<unknown>;
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  close(): Promise<void>;
}

const modulePath = process.env.MONITORING_PGLITE_MODULE;
const describeSql = modulePath ? describe : describe.skip;

describeSql('usage preaggregation in isolated PostgreSQL', () => {
  let database: EmbeddedPostgres;
  let service: MonitoringUsageService;
  let cronPreflight: string;
  const app = '10000000-0000-4000-8000-000000000001';
  const otherApp = '10000000-0000-4000-8000-000000000002';
  const item = '20000000-0000-4000-8000-000000000001';

  beforeAll(async () => {
    if (!modulePath) throw new Error('MONITORING_PGLITE_MODULE is required');
    const { PGlite } = (await import(modulePath)) as { PGlite: new () => EmbeddedPostgres };
    database = new PGlite();
    await database.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated;
      CREATE SCHEMA security;
      CREATE TABLE security.user_access_log (
        id bigint PRIMARY KEY, created_at timestamptz, application_id uuid,
        action text, method text, endpoint text
      );
      CREATE TABLE public.applications (id uuid PRIMARY KEY, name text, code text);
      CREATE TABLE public.roles (id uuid PRIMARY KEY, external_name text, internal_name text, application_id uuid);
      CREATE TABLE public.modules (id uuid PRIMARY KEY, external_name text, internal_name text, application_id uuid);
      CREATE TABLE public.resources (id uuid PRIMARY KEY, external_name text, internal_name text, application_id uuid);
      CREATE TABLE public.permissions (id uuid PRIMARY KEY, external_name text, internal_name text);
      CREATE TABLE public.menus (id uuid PRIMARY KEY, external_name text, internal_name text, application_id uuid);
      CREATE TABLE public.menu_items (id uuid PRIMARY KEY, external_name text, internal_name text, application_id uuid);
      INSERT INTO public.applications VALUES ('${app}', 'App', 'app'), ('${otherApp}', 'Other', 'other');
      INSERT INTO public.menu_items VALUES ('${item}', 'Panel', 'panel', '${app}');
    `);
    const migration = readFileSync(
      join(
        process.cwd(),
        'supabase',
        'migrations',
        '20261227220719_monitoring_usage_preaggregation.sql'
      ),
      'utf8'
    );
    const preflightMatch = migration.match(/DO \$pg_cron_check\$[\s\S]*?\$pg_cron_check\$;/);
    if (!preflightMatch) throw new Error('No se encontró la comprobación de pg_cron');
    cronPreflight = preflightMatch[0];
    await database.exec(
      migration.replace(cronPreflight, '').replace(/SELECT cron\.schedule\([\s\S]*?\);/, '')
    );
    await database.exec(`
      INSERT INTO security.user_access_log VALUES
        (1, '2026-12-27 10:05Z', '${app}', 'ACCESS', 'GET', '/api/v1/monitoring/health'),
        (3, '2026-12-27 10:15Z', '${app}', 'ACCESS', 'GET', '/api/v1/navigation/menu-items/${item}'),
        (4, '2026-12-27 11:00Z', '${app}', 'ACCESS', 'GET', '/api/v1/navigation/menus/${item}/items/${item}'),
        (5, '2026-12-27 11:10Z', NULL, 'ACCESS', 'GET', '/api/v1/users'),
        (6, '2026-12-27 11:20Z', '${otherApp}', 'ACCESS', 'GET', '/api/v1/applications'),
        (7, '2026-12-27 12:00Z', '${app}', 'ACCESS', 'GET', '/api/v1/applications'),
        (8, '2026-12-27 10:20Z', '${app}', 'ACCESS', 'GET', '/api/v1/example');
    `);
    service = new MonitoringUsageService({
      query: async <T>(sql: string, params?: unknown[]): Promise<T[]> =>
        (await database.query<T>(sql, params)).rows,
    } as unknown as DataSource);
  });

  afterAll(async () => {
    await database?.close();
  });

  it('fails explicitly when pg_cron is not enabled', async () => {
    await expect(database.exec(cronPreflight)).rejects.toThrow(
      'La extensión pg_cron debe estar habilitada'
    );
  });

  it('reconciles late IDs without duplication and preserves exact filtered boundaries', async () => {
    await database.exec(`
      SELECT security.monitoring_usage_process_batch();
      SELECT security.monitoring_usage_process_batch();
      INSERT INTO security.user_access_log VALUES
        (2, '2026-12-27 10:10Z', '${app}', 'ACCESS', 'GET', '/api/v1/applications?ignored=true');
      SELECT security.monitoring_usage_process_batch();
      SELECT security.monitoring_usage_process_batch();
    `);
    const query = Object.assign(new MonitoringAnalyticsQueryDto(), {
      startDate: '2026-12-27T10:10:00.000Z',
      endDate: '2026-12-27T12:00:00.000Z',
      application_id: app,
    });

    const activity = await service.getApiActivity(query);
    expect(activity.initial_reconciliation_complete).toBe(true);
    expect(activity.forward_caught_up).toBe(true);
    expect(activity.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          application_id: app,
          resource: 'applications',
          request_count: 1,
        }),
        expect.objectContaining({
          application_id: app,
          resource: 'navigation',
          request_count: 2,
        }),
        expect.objectContaining({
          application_id: app,
          resource: 'unclassified',
          request_count: 1,
        }),
        expect.objectContaining({ application_id: null, resource: 'users', request_count: 1 }),
      ])
    );
    expect(activity.items).toHaveLength(4);

    const catalogs = await service.getTopUsedCatalogs(query);
    const menuItems = catalogs.categories.find((category) => category.category === 'menu_items');
    expect(menuItems?.items).toEqual([expect.objectContaining({ id: item, usage_count: 2 })]);

    const shortRange = Object.assign(new MonitoringAnalyticsQueryDto(), {
      startDate: '2026-12-27T10:00:00.000Z',
      endDate: '2026-12-27T10:30:00.000Z',
      application_id: app,
    });
    const shortActivity = await service.getApiActivity(shortRange);
    expect(shortActivity.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ resource: 'monitoring', request_count: 1 }),
        expect.objectContaining({ resource: 'applications', request_count: 1 }),
        expect.objectContaining({ resource: 'navigation', request_count: 1 }),
        expect.objectContaining({ resource: 'unclassified', request_count: 1 }),
      ])
    );
    const shortCatalogs = await service.getTopUsedCatalogs(shortRange);
    expect(
      shortCatalogs.categories.find((category) => category.category === 'menu_items')?.items
    ).toEqual([expect.objectContaining({ id: item, usage_count: 1 })]);

    await database.exec(`
      INSERT INTO security.user_access_log VALUES
        (9, '2026-12-27 10:25Z', '${app}', 'ACCESS', 'GET', '/api/v1/roles');
    `);
    await database.exec(`
      BEGIN;
      SELECT security.monitoring_usage_process_batch();
      ROLLBACK;
    `);
    const rolledBack = await service.getApiActivity(shortRange);
    expect(rolledBack.items.find((entry) => entry.resource === 'roles')).toBeUndefined();
    await database.exec('SELECT security.monitoring_usage_process_batch();');
    const recovered = await service.getApiActivity(shortRange);
    expect(recovered.items).toContainEqual(
      expect.objectContaining({ resource: 'roles', request_count: 1 })
    );
  });
});
