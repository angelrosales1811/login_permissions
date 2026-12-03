import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

import databaseConfig from './config/database/database.config';
import supabaseConfig from './config/supabase/supabase.config';

import { CommonModule } from './common/common.module';
import { DocsModule } from './docs/docs.module';
import { HomeModule } from './home/home.module';
import { ApplicationsModule } from './modules/applications/applications.module';
import { AuthModule } from './modules/auth/auth.module';
import { ModulesModule } from './modules/modules/modules.module';
import { NavigationModule } from './modules/navigation/navigation.module';
import { PermissionsModule } from './modules/permissions/permissions.module';
import { RolesModule } from './modules/roles/roles.module';
import { UsersModule } from './modules/users/users.module';
import { SessionsModule } from './modules/sessions/sessions.module';

import { RequestContextMiddleware } from './common/middleware/request-context.middleware';
import { AuditModule } from './modules/audit/audit.module';
import { MonitoringModule } from './modules/monitoring/monitoring.module';

import { APP_INTERCEPTOR } from '@nestjs/core';

import { AccessAuditInterceptor } from './common/interceptors/access-audit.interceptor';

@Module({
  imports: [
    CommonModule,
    ConfigModule.forRoot({
      isGlobal: true,
      load: [databaseConfig, supabaseConfig],
    }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],

      useFactory: (configService: ConfigService) => ({
        type: 'postgres',

        host: configService.get<string>('database.host'),

        port: configService.get<number>('database.port'),

        username: configService.get<string>('database.username'),

        password: configService.get<string>('database.password'),

        database: configService.get<string>('database.database'),

        autoLoadEntities: true,

        synchronize: false,

        logging: true,

        ssl: {
          rejectUnauthorized: false,
        },
      }),
    }),
    HomeModule,
    DocsModule,
    AuthModule,
    UsersModule,
    SessionsModule,
    RolesModule,
    NavigationModule,
    ModulesModule,
    ApplicationsModule,
    PermissionsModule,
    AuditModule,
    MonitoringModule,
  ],
  providers: [
    {
      provide: APP_INTERCEPTOR,
      useClass: AccessAuditInterceptor,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestContextMiddleware).forRoutes('*');
  }
}
