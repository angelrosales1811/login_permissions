import { Controller, Get, Header, Res, ServiceUnavailableException } from '@nestjs/common';

import { Response } from 'express';

import { ApiExcludeEndpoint, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

import { getSwaggerDocument, summarizeSwagger } from './swagger.document';

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character];
  });
}

@ApiTags('Docs')
@Controller('docs')
export class DocsController {
  @Get('json')
  @ApiOperation({
    summary: 'OpenAPI JSON',
    description:
      'Devuelve el documento OpenAPI 3.0 generado automáticamente por Swagger para integraciones, generación de SDKs y herramientas externas.',
  })
  @ApiResponse({
    status: 200,
    description: 'Documento OpenAPI generado correctamente.',
  })
  getSwaggerJson() {
    return getSwaggerDocument();
  }

  @Get()
  @ApiOperation({
    summary: 'Swagger UI',
    description:
      'Muestra un resumen de endpoints por grupo y la documentación interactiva Swagger UI.',
  })
  @ApiResponse({
    status: 200,
    description: 'Interfaz Swagger UI cargada correctamente.',
  })
  getDocs(@Res() res: Response): void {
    const document = getSwaggerDocument();
    if (!document) {
      throw new ServiceUnavailableException('El documento OpenAPI aún no está disponible');
    }
    const summary = summarizeSwagger(document);
    const groups = summary.groups
      .map(
        ({ name, count }) => `
        <li class="group-card">
          <span class="group-name">${escapeHtml(name)}</span>
          <span class="group-count" aria-label="${count} endpoints">${count}</span>
        </li>`
      )
      .join('');

    res.send(`
<!DOCTYPE html>
<html>

<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>
    Security RBAC API | NestJS + PostgreSQL + JWT
  </title>

  <link
    rel="stylesheet"
    href="https://unpkg.com/swagger-ui-dist/swagger-ui.css"
  />

  <style>
    body {
      margin: 0;
      background: #f4f4f5;
      font-family: Arial, sans-serif;
    }

    .header {
      background: #0f172a;
      color: white;
      padding: 20px;
    }

    .container {
      max-width: 1400px;
      margin: auto;
    }

    .header h1 {
      margin: 0;
      font-size: 32px;
    }

    .header p {
      opacity: 0.85;
      margin-top: 8px;
    }

    .links {
      margin-top: 16px;
    }

    .links a {
      color: #38bdf8;
      margin-right: 20px;
      text-decoration: none;
      font-weight: 600;
    }

    .links a:hover {
      text-decoration: underline;
    }

    .dashboard {
      box-sizing: border-box;
      max-width: 1400px;
      margin: 28px auto;
      padding: 0 20px;
    }

    .dashboard-heading {
      margin: 0 0 8px;
      color: #0f172a;
      font-size: 24px;
    }

    .dashboard-description {
      color: #475569;
      line-height: 1.5;
      margin: 0 0 20px;
    }

    .summary-cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 14px;
      margin-bottom: 24px;
    }

    .summary-card, .group-card {
      background: #fff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.04);
    }

    .summary-card {
      padding: 18px 20px;
    }

    .summary-label {
      color: #475569;
      font-size: 14px;
      font-weight: 600;
    }

    .summary-value {
      color: #0f172a;
      display: block;
      font-size: 32px;
      font-weight: 700;
      margin-top: 6px;
    }

    .groups-heading {
      color: #0f172a;
      font-size: 18px;
      margin: 0 0 12px;
    }

    .group-list {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 10px;
      list-style: none;
      margin: 0;
      padding: 0;
    }

    .group-card {
      align-items: center;
      display: flex;
      gap: 12px;
      justify-content: space-between;
      min-width: 0;
      padding: 12px 16px;
    }

    .group-name {
      color: #1e293b;
      // font-weight: 600;
      overflow-wrap: anywhere;
    }

    .group-count {
      background: #e0f2fe;
      border-radius: 999px;
      color: #075985;
      flex-shrink: 0;
      font-size: 14px;
      font-weight: 700;
      min-width: 24px;
      padding: 5px 8px;
      text-align: center;
    }

    .dashboard-note {
      color: #64748b;
      font-size: 13px;
      line-height: 1.5;
      margin: 14px 0 0;
    }

    html.dark-mode body {
      background: #1c2022;
    }

    html.dark-mode .dashboard-heading,
    html.dark-mode .groups-heading,
    html.dark-mode .summary-value,
    html.dark-mode .group-name {
      color: #e4e6e6;
    }

    html.dark-mode .dashboard-description,
    html.dark-mode .summary-label,
    html.dark-mode .dashboard-note {
      color: #bfc9cd;
    }

    html.dark-mode .summary-card,
    html.dark-mode .group-card {
      background: #292f32;
      border-color: #545d61;
      box-shadow: none;
    }

    html.dark-mode .group-count {
      background: #16405a;
      color: #bae6fd;
    }
  </style>
</head>

<body>

<div class="header">
  <div class="container">

    <h1>Security RBAC API</h1>

    <p>
      NestJS 11 · PostgreSQL · TypeORM · JWT · RBAC · Supabase
    </p>

    <div class="links">
      <a
        href="https://github.com/angelrosales1811"
        target="_blank"
        rel="noopener noreferrer"
      >
        GitHub Repository
      </a>

      <a href="/api/v1/docs/json">
        OpenAPI JSON
      </a>
    </div>

  </div>
</div>

<section class="dashboard" aria-labelledby="dashboard-title">
  <h2 class="dashboard-heading" id="dashboard-title">Resumen de endpoints</h2>
  <p class="dashboard-description">Un vistazo a las operaciones documentadas en esta API.</p>
  <div class="summary-cards">
    <div class="summary-card">
      <span class="summary-label">Endpoints totales</span>
      <strong class="summary-value">${summary.total}</strong>
    </div>
    <div class="summary-card">
      <span class="summary-label">Grupos de endpoints</span>
      <strong class="summary-value">${summary.groups.length}</strong>
    </div>
  </div>
  <h3 class="groups-heading">Endpoints por grupo</h3>
  <ul class="group-list" aria-label="Cantidad de endpoints por grupo">${groups}
  </ul>
  <p class="dashboard-note">Una operación con varias etiquetas aparece en cada grupo; el total la cuenta una sola vez.</p>
</section>

<div id="swagger-ui"></div>

<script src="https://unpkg.com/swagger-ui-dist/swagger-ui-bundle.js"></script>

<script src="https://unpkg.com/swagger-ui-dist/swagger-ui-standalone-preset.js"></script>

<script src="/api/v1/docs/swagger-init.js"></script>

</body>

</html>
`);
  }

  @Get('swagger-init.js')
  @ApiExcludeEndpoint()
  @Header('Content-Type', 'application/javascript; charset=utf-8')
  getSwaggerInit(): string {
    return `
  SwaggerUIBundle({
    url: window.location.origin + '/api/v1/docs/json',
    dom_id: '#swagger-ui',
    deepLinking: true,
    presets: [
      SwaggerUIBundle.presets.apis,
      SwaggerUIStandalonePreset
    ],
    layout: 'StandaloneLayout'
  });
`;
  }
}
