import {
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Permissions } from '../auth/decorators/permission.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';
import { AuthUser } from '../auth/interfaces/auth-user.interface';
import { SessionQueryDto } from './dto/session-query.dto';
import { SessionResponseDto, SessionWithEmailResponseDto } from './dto/session-response.dto';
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
    description:
      'Obtiene el historial de sesiones con IP, agente de usuario y correo del perfil. Filtra por fechas o instantes UTC, aplicación y usuario. Los datos no disponibles se devuelven como null.',
  })
  @ApiResponse({
    status: 200,
    description: 'Historial de sesiones obtenido correctamente',
    type: SessionWithEmailResponseDto,
    isArray: true,
  })
  @ApiResponse({ status: 400, description: 'Filtros inválidos o rango de fechas invertido' })
  @Permissions('app_aim', 'resource_iam_user_sessions', '444')
  findAll(@Query() filters: SessionQueryDto) {
    return this.sessionsService.findAll(filters);
  }

  @Get('active')
  @ApiOperation({
    summary: 'Listar sesiones activas',
    description:
      'Obtiene sesiones actualmente activas con user_email; filtra por fechas o instantes UTC, aplicación y usuario.',
  })
  @ApiResponse({
    status: 200,
    description: 'Sesiones activas obtenidas correctamente',
    type: SessionWithEmailResponseDto,
    isArray: true,
  })
  @ApiResponse({ status: 400, description: 'Filtros inválidos o rango de fechas invertido' })
  @Permissions('app_aim', 'resource_iam_user_sessions', '444')
  findActive(@Query() filters: SessionQueryDto) {
    return this.sessionsService.findActive(filters);
  }

  @Get('stats')
  @ApiOperation({
    summary: 'Consultar estadísticas de sesiones',
    description:
      'Totales filtrados por fechas o instantes UTC, aplicación y usuario; active refleja el estado actual.',
  })
  @ApiResponse({ status: 200, description: 'Estadísticas de sesiones obtenidas correctamente' })
  @ApiResponse({ status: 400, description: 'Filtros inválidos o rango de fechas invertido' })
  @Permissions('app_aim', 'resource_iam_user_sessions', '444')
  getStats(@Query() filters: SessionQueryDto) {
    return this.sessionsService.getStats(filters);
  }

  @Get('me')
  @ApiOperation({
    summary: 'Consultar mis sesiones',
    description:
      'Obtiene sesiones propias con user_email y filtros por fechas o instantes UTC, aplicación y usuario. Un user_id diferente al autenticado no devuelve sesiones.',
  })
  @ApiResponse({
    status: 200,
    description: 'Sesiones del usuario obtenidas correctamente',
    type: SessionWithEmailResponseDto,
    isArray: true,
  })
  @ApiResponse({ status: 400, description: 'Filtros inválidos o rango de fechas invertido' })
  findMySessions(@CurrentUser() user: AuthUser, @Query() filters: SessionQueryDto) {
    return this.sessionsService.findOwn(user.id, filters);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Consultar sesión',
    description: 'Obtiene una sesión por su identificador.',
  })
  @ApiParam({ name: 'id', description: 'UUID de la sesión' })
  @ApiResponse({
    status: 200,
    description: 'Sesión obtenida correctamente',
    type: SessionResponseDto,
  })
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
  @ApiResponse({ status: 403, description: 'No se puede revocar la sesión actual' })
  @Permissions('app_aim', 'resource_iam_user_sessions', '777')
  async revoke(@Param('id', new ParseUUIDPipe()) id: string, @CurrentUser() user: AuthUser) {
    if (!user?.sessionId || id.toLowerCase() === user.sessionId.toLowerCase()) {
      throw new ForbiddenException('No se puede revocar la sesión actual');
    }
    const session = await this.sessionsService.findOne(id);

    return this.authService.logout(session.user_id, session.id);
  }
}
