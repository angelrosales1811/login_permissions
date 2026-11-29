import { BadRequestException } from '@nestjs/common';
import {
  calculateRelationshipDiff,
  createRelationshipImpactResponse,
} from './relationship-diff.util';

describe('relationship-diff utilities', () => {
  it('calculates additions, retained links, and soft-deactivation candidates', () => {
    const diff = calculateRelationshipDiff(
      ['role-a', 'role-b', 'role-c'],
      ['role-b', 'role-d'],
      'role'
    );

    expect(diff).toEqual({
      current: ['role-a', 'role-b', 'role-c'],
      incoming: ['role-b', 'role-d'],
      toAdd: ['role-d'],
      toKeep: ['role-b'],
      toDeactivate: ['role-a', 'role-c'],
    });
  });

  it('rejects duplicate incoming relationship identifiers', () => {
    expect(() => calculateRelationshipDiff([], ['role-a', 'role-a'], 'role')).toThrow(
      BadRequestException
    );
  });

  it('warns when a replacement deactivates every relationship and affects access', () => {
    const diff = calculateRelationshipDiff(['module-a'], [], 'module');
    const impact = createRelationshipImpactResponse(
      diff,
      'role_module',
      'módulos del rol',
      undefined,
      'El cambio actualizará la caché del rol afectado.'
    );

    expect(impact.toDeactivate).toBe(1);
    expect(impact.warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining('todas las relaciones'),
        expect.stringContaining('caché'),
      ])
    );
    expect(impact.affectedEntities).toEqual([
      {
        relation_type: 'role_module',
        entity_ids: ['module-a'],
        action: 'deactivate',
      },
    ]);
  });

  it('warns when a replacement changes more than fifty relationships', () => {
    const currentIds = Array.from({ length: 51 }, (_, index) => `role-${index}`);
    const diff = calculateRelationshipDiff(currentIds, [], 'role');
    const impact = createRelationshipImpactResponse(diff, 'user_role', 'roles del usuario');

    expect(impact.toDeactivate).toBe(51);
    expect(impact.warnings).toContain('La operación modificará más de 50 relaciones.');
  });
});
