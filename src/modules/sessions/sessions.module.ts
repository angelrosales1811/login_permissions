import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';
import { UserSession } from '../auth/entities/user-session.entity';
import { SessionsService } from './sessions.service';
import { SessionsController } from './sessions.controller';

@Module({
  imports: [TypeOrmModule.forFeature([UserSession]), forwardRef(() => AuthModule)],
  controllers: [SessionsController],
  providers: [SessionsService, JwtAuthGuard, PermissionsGuard],
  exports: [SessionsService],
})
export class SessionsModule {}
