import { NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CatalogRelationsService } from './catalog-relations.service';

describe('CatalogRelationsService', () => {
  let service: CatalogRelationsService;
  let query: jest.Mock<Promise<unknown>, [string, unknown[]?]>;

  beforeEach(() => {
    query = jest.fn<Promise<unknown>, [string, unknown[]?]>();
    service = new CatalogRelationsService({ query } as unknown as DataSource);
  });

  it('groups active role relations and related users from one batched query', async () => {
    query
      .mockResolvedValueOnce([{ id: 'role-1', label: 'Administrator', active: true }])
      .mockResolvedValueOnce([
        {
          relation: 'related_modules',
          id: 'module-1',
          label: 'Users',
          active: true,
          email: null,
          username: null,
        },
        {
          relation: 'related_users',
          id: 'user-1',
          label: 'User One',
          active: true,
          email: 'user1@example.com',
          username: null,
        },
      ]);

    const result = await service.getRoleRelations('role-1');

    expect(result.related_modules).toEqual([{ id: 'module-1', label: 'Users', active: true }]);
    expect(result.related_users).toEqual([
      {
        id: 'user-1',
        username: null,
        email: 'user1@example.com',
        display_name: 'User One',
        active: true,
      },
    ]);
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[1][0]).toContain('UNION');
    expect(query.mock.calls[1][0]).toContain('rm.active = TRUE');
    expect(query.mock.calls[1][0]).toContain('public.menu_menu_items item_link');
    expect(query.mock.calls[1][0]).not.toContain('mi.menu_id = rmenu.menu_id');
  });

  it('allows inactive relations only when explicitly requested', async () => {
    query
      .mockResolvedValueOnce([{ id: 'role-1', label: 'Disabled', active: false }])
      .mockResolvedValueOnce([]);

    const result = await service.getRoleRelations('role-1', {
      includeInactive: true,
    });

    expect(result.related_modules).toEqual([]);
    expect(query.mock.calls[0][0]).not.toContain('AND active = TRUE');
    expect(query.mock.calls[1][0]).not.toContain('.active = TRUE');
  });

  it('includes a role owning an application even when it has no child assignments', async () => {
    query.mockResolvedValueOnce([{ id: 'app-1', label: 'Application', active: true }]);
    query.mockResolvedValueOnce([]);

    await service.getApplicationRelations('app-1');

    expect(query.mock.calls[1][0]).toContain('r.application_id = $1');
  });

  it('reports the owning application for a role without associations', async () => {
    query.mockResolvedValueOnce([{ id: 'role-1', label: 'Administrator', active: true }]);
    query.mockResolvedValueOnce([]);

    await service.getRoleRelations('role-1');

    expect(query.mock.calls[1][0]).toContain('role.application_id = app.id');
  });

  it('returns distinct role users and reports the total', async () => {
    query
      .mockResolvedValueOnce([{ id: 'role-1', label: 'Administrator', active: true }])
      .mockResolvedValueOnce([
        {
          id: 'user-1',
          email: 'user1@example.com',
          display_name: 'User One',
          active: true,
        },
      ]);

    const result = await service.getRoleUsers('role-1');

    expect(query.mock.calls[1][0]).toContain('SELECT DISTINCT');
    expect(result.total_users).toBe(1);
    expect(result.users).toHaveLength(1);
  });

  it('throws NotFound when the requested catalog entity does not exist', async () => {
    query.mockResolvedValueOnce([]);

    await expect(service.getMenuRelations('missing-id')).rejects.toBeInstanceOf(NotFoundException);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('resolves menu items through active menu-menu-item links', async () => {
    query
      .mockResolvedValueOnce([{ id: 'menu-1', label: 'Portfolio', active: true }])
      .mockResolvedValueOnce([]);

    await service.getMenuRelations('menu-1');

    expect(query.mock.calls[1][0]).toContain('public.menu_menu_items item_link');
    expect(query.mock.calls[1][0]).not.toContain('mi.menu_id = $1');
  });
});
