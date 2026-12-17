import { OpenAPIObject } from '@nestjs/swagger';

let swaggerDocument: OpenAPIObject;

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'options', 'head', 'trace'] as const;

export function summarizeSwagger(document: OpenAPIObject): {
  total: number;
  groups: Array<{ name: string; count: number }>;
} {
  let total = 0;
  const counts = new Map<string, number>();

  for (const path of Object.values(document.paths)) {
    for (const method of HTTP_METHODS) {
      const operation = path[method];
      if (!operation) {
        continue;
      }

      total++;
      const tags = operation.tags?.length ? new Set(operation.tags) : new Set(['default']);
      for (const tag of tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
  }

  return {
    total,
    groups: [...counts]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es')),
  };
}

export function setSwaggerDocument(document: OpenAPIObject): void {
  swaggerDocument = document;
}

export function getSwaggerDocument(): OpenAPIObject {
  return swaggerDocument;
}
