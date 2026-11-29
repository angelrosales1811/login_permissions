import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApplicationsController } from './applications.controller';
import { ApplicationsService } from './applications.service';
import { CatalogInsightsModule } from '../catalog-insights/catalog-insights.module';

import { Application } from './entities/application.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Application]), CatalogInsightsModule],
  controllers: [ApplicationsController],
  providers: [ApplicationsService],
  exports: [ApplicationsService],
})
export class ApplicationsModule {}
