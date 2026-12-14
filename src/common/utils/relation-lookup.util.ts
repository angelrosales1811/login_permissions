import { ConflictException, NotFoundException } from '@nestjs/common';

export interface RelationLookupOptions<T, Q> {
  /** Método de listado existente que se reutiliza como fuente de datos. */
  load: (query: Q) => Promise<T[]>;
  /** Condición que identifica la relación solicitada dentro del listado. */
  match: (item: T) => boolean;
  /** Etiqueta usada en el mensaje de error 404. */
  label: string;
  /** Identificadores (padre/hijo) usados en el mensaje de error. */
  ids: string;
}

/**
 * Resuelve el detalle de una relación reutilizando el método de listado del servicio.
 * Siempre incluye activos e inactivos para que el detalle sea independiente del estado.
 */
export async function findRelationOrThrow<T, Q extends { includeInactive?: boolean }>(
  options: RelationLookupOptions<T, Q>,
  query: Q = {} as Q
): Promise<T> {
  const items = await options.load({ ...query, includeInactive: true, active: undefined });
  const matches = items.filter(options.match);

  if (!matches.length) {
    throw new NotFoundException(`${options.label} ${options.ids} not found`);
  }
  if (matches.length > 1) {
    throw new ConflictException(
      `${options.label} ${options.ids} is ambiguous; add more filters to narrow the result`
    );
  }

  return matches[0];
}
