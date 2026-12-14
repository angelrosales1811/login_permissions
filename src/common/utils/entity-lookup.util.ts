import { NotFoundException } from '@nestjs/common';

export function uniqueValues<T>(values: T[]): T[] {
  return [...new Set(values)];
}

export function indexById<T extends { id: string }>(items: T[]): Map<string, T> {
  return new Map(items.map((item) => [item.id, item]));
}

export function requireFound<T>(item: T | null | undefined, id: string, label: string): T {
  if (!item) {
    throw new NotFoundException(`${label} ${id} not found`);
  }
  return item;
}

export function getRequiredById<T>(lookup: Map<string, T>, id: string, label: string): T {
  return requireFound(lookup.get(id), id, label);
}
