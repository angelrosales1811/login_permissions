import { Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Permissions } from '../auth/decorators/permission.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';
import { AuthUser } from '../auth/interfaces/auth-user.interface';
import { SessionsService } from './sessions.service';

@ApiTags('Sessions')
@ApiBearerAuth('JWT-auth')
@Controller('sessions')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class SessionsController {
  constructor(
    private readonly sessionsService: SessionsService,
    private readonly authService: AuthService
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Listar sesiones',
    description: 'Obtiene el historial de sesiones para consulta y auditoría.',
  })
  @ApiResponse({ status: 200, description: 'Historial de sesiones obtenido correctamente' })
  @Permissions('app_aim', 'resource_iam_user_sessions', '444')
  findAll() {
    return this.sessionsService.findAll();
  }

  @Get('active')
  @ApiOperation({
    summary: 'Listar sesiones activas',
    description: 'Obtiene las sesiones actualmente activas.',
  })
  @ApiResponse({ status: 200, description: 'Sesiones activas obtenidas correctamente' })
  @Permissions('app_aim', 'resource_iam_user_sessions', '444')
  findActive() {
    return this.sessionsService.findActive();
  }

  @Get('stats')
  @ApiOperation({
    summary: 'Consultar estadísticas de sesiones',
    description: 'Obtiene los totales de sesiones registradas, activas e inactivas.',
  })
  @ApiResponse({ status: 200, description: 'Estadísticas de sesiones obtenidas correctamente' })
  @Permissions('app_aim', 'resource_iam_user_sessions', '444')
  getStats() {
    return this.sessionsService.getStats();
  }

  @Get('me')
  @ApiOperation({
    summary: 'Consultar mis sesiones',
    description: 'Obtiene el historial de sesiones del usuario autenticado.',
  })
  @ApiResponse({ status: 200, description: 'Sesiones del usuario obtenidas correctamente' })
  findMySessions(@CurrentUser() user: AuthUser) {
    return this.sessionsService.findByUser(user.id);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Consultar sesión',
    description: 'Obtiene una sesión por su identificador.',
  })
  @ApiParam({ name: 'id', description: 'UUID de la sesión' })
  @ApiResponse({ status: 200, description: 'Sesión obtenida correctamente' })
  @ApiResponse({ status: 404, description: 'Sesión no encontrada' })
  @Permissions('app_aim', 'resource_iam_user_sessions', '444')
  findOne(@Param('id') id: string) {
    return this.sessionsService.findOne(id);
  }

  @Patch(':id/revoke')
  @ApiOperation({
    summary: 'Revocar sesión',
    description: 'Delega en AuthService la revocación de la sesión y sus refresh tokens.',
  })
  @ApiParam({ name: 'id', description: 'UUID de la sesión' })
  @ApiResponse({ status: 200, description: 'Sesión revocada correctamente' })
  @ApiResponse({ status: 404, description: 'Sesión no encontrada' })
  @ApiResponse({ status: 400, description: 'La sesión ya no está activa' })
  @Permissions('app_aim', 'resource_iam_user_sessions', '777')
  async revoke(@Param('id') id: string) {
    const session = await this.sessionsService.findOne(id);

    return this.authService.logout(session.user_id, session.id);
  }
}
