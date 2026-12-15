export type HomologatedNamedEntity<T extends object = object> = T & {
  id: string;
  internal_name: string;
  external_name: string;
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
    external_name: externalName,
    ...attributes,
  };
}
