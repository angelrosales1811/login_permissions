import { Module } from '@nestjs/common';
import { CatalogRelationsService } from './catalog-relations.service';
import { DiagramBuilderService } from './diagram-builder.service';

@Module({
  providers: [CatalogRelationsService, DiagramBuilderService],
  exports: [CatalogRelationsService, DiagramBuilderService],
})
export class CatalogInsightsModule {}
