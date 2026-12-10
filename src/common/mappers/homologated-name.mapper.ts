export type HomologatedNamedEntity<T extends object = object> = T & {
  id: string;
  internal_name: string;
  nombre: string;
};

type NamedEntity = {
  id: string;
  internalName: string;
  externalName: string;
};

export function toHomologatedNamedEntity<T extends NamedEntity>(
  entity: T
): HomologatedNamedEntity<Omit<T, keyof NamedEntity>> {
  const { id, internalName, externalName, ...attributes } = entity;

  return {
    id,
    internal_name: internalName,
    nombre: externalName,
    ...attributes,
  } as HomologatedNamedEntity<Omit<T, keyof NamedEntity>>;
}
