import { DataSource } from 'typeorm';
import {
  DiagnosticCategory,
  DiagnosticEntityType,
  DiagnosticIssuesQueryDto,
  DiagnosticSeverity,
  DiagnosticSummaryQueryDto,
} from '../dto/monitoring-diagnostic.dto';
import { MonitoringPageQueryDto } from '../dto/monitoring-query.dto';
import { MonitoringCatalogsService } from './monitoring-catalogs.service';
import { MonitoringDiagnosticService } from './monitoring-diagnostic.service';

interface EmbeddedPostgres {
  exec(sql: string): Promise<unknown>;
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  close(): Promise<void>;
}

const modulePath = process.env.DIAGNOSTICS_PGLITE_MODULE;
const describeSql = modulePath ? describe : describe.skip;

describeSql('diagnostic SQL integration in isolated PostgreSQL', () => {
  let database: EmbeddedPostgres;
  let diagnostics: MonitoringDiagnosticService;
  let catalogs: MonitoringCatalogsService;
  let lastQuery: { sql: string; params?: unknown[] };
  const appA = '10000000-0000-4000-8000-000000000001';
  const appB = '20000000-0000-4000-8000-000000000002';

  beforeAll(async () => {
    if (!modulePath) throw new Error('DIAGNOSTICS_PGLITE_MODULE is required');
    const { PGlite } = (await import(modulePath)) as { PGlite: new () => EmbeddedPostgres };
    database = new PGlite();
    await database.exec(`
      CREATE TABLE public.applications (id uuid PRIMARY KEY, active boolean);
      CREATE TABLE public.roles (id uuid PRIMARY KEY, application_id uuid, internal_name text, active boolean);
      CREATE TABLE public.modules (id uuid PRIMARY KEY, application_id uuid, internal_name text, active boolean);
      CREATE TABLE public.resources (id uuid PRIMARY KEY, application_id uuid, internal_name text, active boolean);
      CREATE TABLE public.permissions (id uuid PRIMARY KEY, active boolean);
      CREATE TABLE public.menus (id uuid PRIMARY KEY, application_id uuid, internal_name text, active boolean);
      CREATE TABLE public.menu_items (id uuid PRIMARY KEY, application_id uuid, active boolean);
      CREATE TABLE public.user_profiles (id uuid PRIMARY KEY, active boolean);
      CREATE TABLE public.role_permissions (role_id uuid, resource_id uuid, permission_id uuid, application_id uuid, active boolean);
      CREATE TABLE public.module_resources (module_id uuid, resource_id uuid, active boolean);
      CREATE TABLE public.menu_menu_items (menu_id uuid, menu_item_id uuid, application_id uuid, active boolean);
      CREATE TABLE public.role_menus (role_id uuid, menu_id uuid, application_id uuid, active boolean);
      CREATE TABLE public.user_roles (user_id uuid, role_id uuid, active boolean);

      INSERT INTO public.applications VALUES ('${appA}', true), ('${appB}', true);
      INSERT INTO public.roles VALUES
        ('30000000-0000-4000-8000-000000000001', '${appA}', 'a', true),
        ('30000000-0000-4000-8000-000000000002', '${appB}', 'b', true);
      INSERT INTO public.modules VALUES
        ('40000000-0000-4000-8000-000000000001', '${appA}', 'a', true),
        ('40000000-0000-4000-8000-000000000002', '${appB}', 'b', true),
        ('40000000-0000-4000-8000-000000000003', '${appA}', 'inactive', false);
      INSERT INTO public.resources VALUES
        ('50000000-0000-4000-8000-000000000001', '${appA}', 'a', true),
        ('50000000-0000-4000-8000-000000000002', '${appB}', 'b', true);
      INSERT INTO public.permissions VALUES ('60000000-0000-4000-8000-000000000001', true);
      INSERT INTO public.menus VALUES
        ('70000000-0000-4000-8000-000000000001', '${appA}', 'a', true),
        ('70000000-0000-4000-8000-000000000002', '${appB}', 'b', true);
      INSERT INTO public.menu_items VALUES
        ('80000000-0000-4000-8000-000000000001', '${appA}', true),
        ('80000000-0000-4000-8000-000000000002', '${appB}', true);
      INSERT INTO public.user_profiles VALUES
        ('90000000-0000-4000-8000-000000000001', true),
        ('90000000-0000-4000-8000-000000000002', false);
      INSERT INTO public.role_permissions VALUES
        ('30000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000001', '${appA}', false),
        ('30000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000002', '60000000-0000-4000-8000-000000000001', '${appA}', true),
        ('30000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000002', '60000000-0000-4000-8000-000000000001', '${appB}', true);
      INSERT INTO public.module_resources VALUES
        ('40000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', false),
        ('40000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000002', true),
        ('40000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000002', true);
      INSERT INTO public.menu_menu_items VALUES
        ('70000000-0000-4000-8000-000000000001', '80000000-0000-4000-8000-000000000001', '${appA}', false),
        ('70000000-0000-4000-8000-000000000001', '80000000-0000-4000-8000-000000000002', '${appA}', true),
        ('70000000-0000-4000-8000-000000000002', '80000000-0000-4000-8000-000000000002', '${appB}', true);
      INSERT INTO public.role_menus VALUES
        ('30000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', '${appA}', false),
        ('30000000-0000-4000-8000-000000000002', '70000000-0000-4000-8000-000000000002', '${appB}', true);
    `);
    const source = {
      query: async <T>(sql: string, params?: unknown[]): Promise<T[]> => {
        lastQuery = { sql, params };
        return (await database.query<T>(sql, params)).rows;
      },
    } as unknown as DataSource;
    diagnostics = new MonitoringDiagnosticService(source);
    catalogs = new MonitoringCatalogsService(source);
  });

  afterAll(async () => {
    await database?.close();
  });

  it('reuses the existing orphan rules and handles inactive relations and entities', async () => {
    const original = await catalogs.getOrphans(new MonitoringPageQueryDto());
    const issues = await diagnostics.getIssues(new DiagnosticIssuesQueryDto());
    const summary = await diagnostics.getSummary(new DiagnosticSummaryQueryDto());
    expect(original.total).toBe(6);
    expect(issues.total).toBe(original.total);
    expect(summary).toMatchObject({
      warnings: 5,
      info: 1,
      totalIssues: 6,
      healthy: 0,
      evaluatedChecks: 6,
    });
    expect(issues.items.map((item) => item.entityId).sort()).toEqual(
      original.details.map((item) => item.entityId).sort()
    );
    expect(
      issues.items.find((item) => item.entityType === DiagnosticEntityType.USER)?.applicationId
    ).toBeNull();
  });

  it('filters by application, excludes global coverage, and paginates without losing totals', async () => {
    const filtered = await diagnostics.getSummary(
      Object.assign(new DiagnosticSummaryQueryDto(), { aplication: appA, topPage: 2, topLimit: 2 })
    );
    expect(filtered).toMatchObject({
      warnings: 5,
      info: 0,
      totalIssues: 5,
      evaluatedChecks: 5,
      healthy: 0,
      topPage: 2,
      topLimit: 2,
    });
    expect(filtered.topIssues).toHaveLength(2);
    expect(filtered.topIssues.every((issue) => issue.applicationId === appA)).toBe(true);

    const healthy = await diagnostics.getSummary(
      Object.assign(new DiagnosticSummaryQueryDto(), { aplication: appB })
    );
    expect(healthy).toMatchObject({ warnings: 0, info: 0, totalIssues: 0, healthy: 5 });

    const page = await diagnostics.getIssues(
      Object.assign(new DiagnosticIssuesQueryDto(), { aplication: appA, page: 10, limit: 2 })
    );
    expect(page).toMatchObject({ total: 5, items: [] });
  });

  it('filters by category and severity and obtains a measured read-only execution plan', async () => {
    const result = await diagnostics.getIssues(
      Object.assign(new DiagnosticIssuesQueryDto(), {
        aplication: appA,
        category: DiagnosticCategory.NAVIGATION,
        severity: DiagnosticSeverity.WARNING,
      })
    );
    expect(result.total).toBe(2);
    expect(result.items.every((issue) => issue.category === DiagnosticCategory.NAVIGATION)).toBe(
      true
    );

    const plan = await database.query<{ 'QUERY PLAN': Array<{ 'Execution Time': number }> }>(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${lastQuery.sql}`,
      lastQuery.params
    );
    expect(plan.rows[0]['QUERY PLAN'][0]['Execution Time']).toEqual(expect.any(Number));
  });

  it('rejects a missing application rather than reporting healthy checks', async () => {
    const aplication = 'a0000000-0000-4000-8000-000000000001';
    await expect(
      diagnostics.getSummary(Object.assign(new DiagnosticSummaryQueryDto(), { aplication }))
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      diagnostics.getIssues(Object.assign(new DiagnosticIssuesQueryDto(), { aplication }))
    ).rejects.toMatchObject({ status: 404 });
  });
});
