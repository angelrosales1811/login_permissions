import { BadRequestException } from '@nestjs/common';
import {
  AffectedRelationshipDto,
  RelationshipImpactResponseDto,
} from '../dto/relationship-impact.dto';

export interface RelationshipDiff {
  current: string[];
  incoming: string[];
  toAdd: string[];
  toKeep: string[];
  toDeactivate: string[];
}

export function calculateRelationshipDiff(
  currentIds: readonly string[],
  incomingIds: readonly string[],
  relationName: string
): RelationshipDiff {
  const incomingSet = new Set(incomingIds);
  if (incomingSet.size !== incomingIds.length) {
    throw new BadRequestException(`Duplicate ${relationName} identifiers are not allowed`);
  }

  const current = [...new Set(currentIds)];
  const currentSet = new Set(current);
  const incoming = [...incomingSet];

  return {
    current,
    incoming,
    toAdd: incoming.filter((id) => !currentSet.has(id)),
    toKeep: incoming.filter((id) => currentSet.has(id)),
    toDeactivate: current.filter((id) => !incomingSet.has(id)),
  };
}

export function createRelationshipImpactResponse(
  diff: RelationshipDiff,
  relationType: string,
  relationLabel: string,
  affectedIds: (key: string) => string[] = (key) => [key],
  impactWarning?: string
): RelationshipImpactResponseDto {
  const warnings: string[] = [];
  if (diff.toDeactivate.length > 0) {
    warnings.push(
      diff.toDeactivate.length === diff.current.length
        ? `La operación desactivará todas las relaciones existentes de ${relationLabel}.`
        : `La operación desactivará ${diff.toDeactivate.length} relaciones de ${relationLabel}.`
    );
  }

  if (diff.toAdd.length + diff.toDeactivate.length > 50) {
    warnings.push('La operación modificará más de 50 relaciones.');
  }

  if (impactWarning && (diff.toAdd.length > 0 || diff.toDeactivate.length > 0)) {
    warnings.push(impactWarning);
  }

  const affectedEntities: AffectedRelationshipDto[] = [
    ...diff.toAdd.map((key) => ({
      relation_type: relationType,
      entity_ids: affectedIds(key),
      action: 'add' as const,
    })),
    ...diff.toDeactivate.map((key) => ({
      relation_type: relationType,
      entity_ids: affectedIds(key),
      action: 'deactivate' as const,
    })),
  ];

  return {
    current: diff.current.length,
    incoming: diff.incoming.length,
    toAdd: diff.toAdd.length,
    toKeep: diff.toKeep.length,
    toDeactivate: diff.toDeactivate.length,
    warnings,
    affectedEntities,
  };
}
