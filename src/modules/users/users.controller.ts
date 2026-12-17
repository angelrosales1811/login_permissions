import {
  Body,
  Controller,
  Get,
  BadRequestException,
  HttpCode,
  HttpStatus,
  NotImplementedException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiQuery,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { Permissions } from '../auth/decorators/permission.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permission.guard';

import { UpdateUserRolesDto } from './dto/update-user-roles.dto';
import { UpdateUserStatusDto } from './dto/update-user-status.dto';
import { UpdateUserDto } from './dto/update-user.dto';

import { AssignUserRoleDto } from './dto/assign-user-role.dto';
import { UpdateUserRoleStatusDto } from './dto/update-user-role-status.dto';
import { UserRolesFilterDto } from './dto/user-roles-filter.dto';
import { UserFilterDto } from './dto/user-filter.dto';

import { RelationshipImpactResponseDto } from '../../common/dto/relationship-impact.dto';
import { findRelationOrThrow } from '../../common/utils/relation-lookup.util';
import { NavigationService } from '../navigation/navigation.service';
import { SessionsService } from '../sessions/sessions.service';
import { SessionResponseDto } from '../sessions/dto/session-response.dto';
import { UsersService } from './users.service';
import {
  isTreeExportMode,
  TREE_EXPORT_MODES,
  TreeExportMode,
} from './types/system-tree-export.types';
import { SystemTreeTxtExporterService } from './services/system-tree-txt-exporter.service';

@ApiTags('Users')
@ApiBearerAuth('JWT-auth')
@Controller('users')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly navigationService: NavigationService,
    private readonly sessionsService: SessionsService,
    private readonly authService: AuthService,
    private readonly systemTreeTxtExporter: SystemTreeTxtExporterService
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Aprovisionamiento administrativo reservado',
    description: `
    Este endpoint no crea usuarios en el alcance actual.

    Los usuarios se aprovisionan automáticamente al autenticarse:

    Google OAuth
    ↓
    User Profile
    ↓
    Asignación de Roles
    ↓
    Permission Cache
    ↓
    JWT

    El aprovisionamiento administrativo queda reservado para una evolución futura.
    `,
  })
  @ApiResponse({
    status: 501,
    description: 'El aprovisionamiento administrativo no está implementado',
  })
  @ApiResponse({
    status: 403,
    description: 'Permisos insuficientes',
  })
  @Permissions('app_aim', 'resource_iam_users', '755')
  create() {
    throw new NotImplementedException(
      'El aprovisionamiento administrativo está reservado; los usuarios se crean durante la autenticación'
    );
  }

  @Get()
  @ApiOperation({
    summary: 'Listar usuarios',
    description: `
    Obtiene el listado de usuarios registrados.

    Por defecto retorna únicamente usuarios activos.

    Filtros disponibles:

    GET ?active=true
    GET ?active=false
    GET ?includeInactive=true
    GET ?search=<correo o nombre>

    Utilizado para:

    - Administración IAM
    - Asignación de Roles
    - Auditoría
    - Gestión de Accesos

    Permiso requerido:

    IAM / USERS / 444
    `,
  })
  @ApiResponse({
    status: 200,
    description:
      'Listado de usuarios obtenido correctamente. Cada registro incluye todas las columnas de user_profiles.',
  })
  @ApiQuery({ name: 'active', required: false, example: false })
  @ApiQuery({ name: 'includeInactive', required: false, example: true })
  @ApiQuery({
    name: 'search',
    required: false,
    example: 'usuario@example.com',
  })
  @ApiResponse({
    status: 403,
    description: 'Permisos insuficientes',
  })
  @Permissions('app_aim', 'resource_iam_users', '444')
  findAll(@Query() query: UserFilterDto) {
    return this.usersService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Consultar usuario por ID',
    description: 'Obtiene el perfil del usuario y sus asignaciones de roles activas.',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID v4 del usuario',
  })
  @ApiOkResponse({
    description: 'Usuario y roles asociados obtenidos correctamente',
    schema: {
      example: {
        id: 'abc97121-c050-4bbe-a6e1-b39ccb68da0b',
        auth_user_id: 'ad07de09-1a68-4cc2-a944-75a555433beb',
        email: 'user@example.com',
        full_name: 'Miguel Angel Rosales Jimenez',
        avatar_url: null,
        active: true,
        roles: [
          {
            id: 'e1f5e4e2-1111-2222-3333-444444444444',
            user_id: 'abc97121-c050-4bbe-a6e1-b39ccb68da0b',
            role_id: '676ba779-7c0e-406e-bfbf-ddacee9a769c',
            user_name: 'user@example.com',
            role_name: 'Administrador',
            active: true,
          },
        ],
      },
    },
  })
  @ApiNotFoundResponse({
    description: 'Usuario no encontrado',
  })
  @Permissions('app_aim', 'resource_iam_users', '444')
  findOne(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.usersService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Actualizar datos administrativos del usuario',
    description:
      'Actualiza el nombre completo del perfil. firstName y lastName deben enviarse juntos; los datos administrados por el proveedor de identidad no son modificables.',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID v4 del usuario',
  })
  @ApiBody({
    type: UpdateUserDto,
    examples: {
      updateName: {
        summary: 'Actualizar nombre',
        value: {
          firstName: 'Miguel Angel',
          lastName: 'Rosales Jimenez',
        },
      },
    },
  })
  @ApiOkResponse({
    description: 'Usuario actualizado correctamente',
  })
  @ApiBadRequestResponse({
    description: 'Datos inválidos o campos administrados por el proveedor de identidad',
  })
  @ApiNotFoundResponse({
    description: 'Usuario no encontrado',
  })
  @Permissions('app_aim', 'resource_iam_users', '644')
  update(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string, @Body() dto: UpdateUserDto) {
    return this.usersService.update(id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({
    summary: 'Actualizar estado del usuario',
    description:
      'Activa o desactiva la cuenta sin eliminar el perfil. Al desactivarla, AuthService revoca las sesiones activas.',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID v4 del usuario',
  })
  @ApiBody({
    type: UpdateUserStatusDto,
    examples: {
      deactivate: {
        summary: 'Desactivar cuenta',
        value: {
          status: false,
        },
      },
      activate: {
        summary: 'Activar cuenta',
        value: {
          status: true,
        },
      },
    },
  })
  @ApiOkResponse({
    description: 'Estado del usuario actualizado correctamente',
  })
  @ApiBadRequestResponse({
    description: 'El estado debe ser booleano',
  })
  @ApiNotFoundResponse({
    description: 'Usuario no encontrado',
  })
  @Permissions('app_aim', 'resource_iam_users', '777')
  updateStatus(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateUserStatusDto
  ) {
    return this.usersService.updateStatus(id, dto);
  }

  @Get(':id/sessions')
  @ApiOperation({
    summary: 'Consultar sesiones del usuario',
    description: 'Obtiene el historial de sesiones asociado al usuario indicado.',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del usuario',
    format: 'uuid',
  })
  @ApiBody({ type: AssignUserRoleDto })
  @ApiBadRequestResponse({ description: 'El identificador o el cuerpo no son válidos.' })
  @ApiResponse({
    status: 200,
    description: 'Sesiones del usuario obtenidas correctamente',
    type: SessionResponseDto,
    isArray: true,
  })
  @Permissions('app_aim', 'resource_iam_users', '444')
  getUserSessions(@Param('id') id: string) {
    return this.sessionsService.findByUser(id);
  }

  @Patch(':id/revoke-all-sessions')
  @ApiOperation({
    summary: 'Revocar todas las sesiones del usuario',
    description: 'Delega en AuthService la revocación de todas las sesiones del usuario.',
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del usuario',
  })
  @ApiResponse({
    status: 200,
    description: 'Sesiones del usuario revocadas correctamente',
  })
  @Permissions('app_aim', 'resource_iam_users', '777')
  revokeAllUserSessions(@Param('id') id: string) {
    return this.authService.logoutAll(id);
  }

  @Get(':id/roles')
  @ApiOperation({
    summary: 'Consultar roles del usuario',
    description: `
    Obtiene todos los roles activos asignados a un usuario.

    Fuente:

    public.user_roles

    El campo id es la llave primaria de la asignación; role_id identifica el rol.
    user_name contiene el correo del usuario y role_name el nombre visible del rol.

    Modelo RBAC:

    Usuario
    ↓
    Roles
    ↓
    Role Permissions
    ↓
    Permission Cache
    ↓
    JWT

    Filtros soportados:

    GET ?active=true
    Retorna asignaciones activas.

    GET ?active=false
    Retorna asignaciones inactivas.

    GET ?includeInactive=true
    Retorna activas e inactivas.

    GET ?applicationId=<uuid>
    Filtra roles por su aplicación propietaria.
    `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del usuario',
  })
  @ApiResponse({
    status: 200,
    description: 'Roles obtenidos correctamente',
    schema: {
      example: [
        {
          id: 'e1f5e4e2-1111-2222-3333-444444444444',
          user_id: 'abc97121-c050-4bbe-a6e1-b39ccb68da0b',
          role_id: '676ba779-7c0e-406e-bfbf-ddacee9a769c',
          user_name: 'user@example.com',
          role_name: 'Administrador',
          active: true,
        },
        {
          id: 'e1f5e4e2-5555-6666-7777-888888888888',
          user_id: 'abc97121-c050-4bbe-a6e1-b39ccb68da0b',
          role_id: '12a8262a-4a6a-46cd-b602-790b05c7009b',
          user_name: 'user@example.com',
          role_name: 'Auditor',
          active: true,
        },
      ],
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Usuario no encontrado',
  })
  @ApiResponse({
    status: 403,
    description: 'Permisos insuficientes',
  })
  @Permissions('app_aim', 'resource_iam_users', '444')
  @ApiQuery({
    name: 'active',
    required: false,
  })
  @ApiQuery({
    name: 'includeInactive',
    required: false,
  })
  @ApiQuery({
    name: 'applicationId',
    required: false,
    format: 'uuid',
  })
  getUserRoles(@Param('id', ParseUUIDPipe) id: string, @Query() query: UserRolesFilterDto) {
    return this.usersService.getUserRoles(id, query);
  }

  @Get(':id/roles/:roleId')
  @ApiOperation({
    summary: 'Consultar una asignación usuario-rol',
    description:
      'Devuelve el registro de public.user_roles del usuario y rol indicados, activo o inactivo.',
  })
  @ApiParam({ name: 'id', description: 'UUID del usuario', format: 'uuid' })
  @ApiParam({ name: 'roleId', description: 'UUID del rol', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Asignación obtenida correctamente' })
  @ApiResponse({ status: 404, description: 'Usuario o asignación no encontrada' })
  @ApiResponse({ status: 403, description: 'Permisos insuficientes' })
  @Permissions('app_aim', 'resource_iam_users', '444')
  getUserRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('roleId', ParseUUIDPipe) roleId: string
  ) {
    return findRelationOrThrow({
      load: (query: UserRolesFilterDto) => this.usersService.getUserRoles(id, query),
      match: (item) => item.role_id === roleId,
      label: 'UserRole',
      ids: `${id}/${roleId}`,
    });
  }

  @Get(':id/access-tree')
  @ApiOperation({
    summary: 'Obtener árbol completo de acceso del usuario',
    description: `
  Devuelve toda la estructura efectiva de autorización.

  Applications
  ↓
  Modules
  ↓
  Resources
  ↓
  Permissions
  ↓
  Roles
  ↓
  User
  `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del usuario',
  })
  @Permissions('app_aim', 'resource_iam_users', '444')
  getAccessTree(@Param('id') id: string) {
    return this.usersService.getAccessTree(id);
  }

  @Get(':id/menu-tree')
  @ApiOperation({
    summary: 'Obtener árbol completo de navegación del usuario',
    description: `
      Construye la navegación efectiva del usuario.

      User
      ↓
      Applications
      ↓
      Menus
      ↓
      Menu Items

      Utilizado para:

      - Diagramas
      - Auditoría
      - Diagnóstico
      - Frontend
      - Navegación dinámica
      `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del usuario',
  })
  @ApiResponse({
    status: 200,
    description: 'Árbol de navegación obtenido correctamente',
  })
  @Permissions('app_aim', 'resource_iam_users', '444')
  getMenuTree(@Param('id') id: string) {
    return this.usersService.getMenuTree(id);
  }

  @Get(':id/system-tree')
  @ApiOperation({
    summary: 'Obtener árbol completo del sistema para un usuario',
    description: `
      Usuario
      ↓
      Aplicaciones
          ↓
          Roles
          ↓
          Módulos
              ↓
              Recursos
                  ↓
                  Permisos

      Aplicaciones
          ↓
          Menús
              ↓
              Menu Items
                  ↓
                  Permisos requeridos
                      ↓
                      Recurso
                      ↓
                      Permiso

      Todos los nodos incluyen IDs para auditoría,
      trazabilidad, diagramas y exportación.
      `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del usuario',
  })
  @ApiResponse({
    status: 200,
    description: 'Árbol completo obtenido correctamente',
  })
  @Permissions('app_aim', 'resource_iam_users', '444')
  getSystemTree(@Param('id') id: string) {
    return this.usersService.getSystemTree(id);
  }

  @Get(':id/system-tree/export/txt/:mode')
  @ApiOperation({
    summary: 'Exportar el árbol del sistema del usuario como TXT',
    description:
      'El archivo reutiliza el árbol existente sin consultas adicionales. En modo compacto cada nodo incluye una etiqueta breve de tipo para conservar el contexto semántico.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID del usuario' })
  @ApiParam({
    name: 'mode',
    enum: TREE_EXPORT_MODES,
    description:
      'Formato del archivo TXT; compacto identifica los nodos con USER, APP, ROLE, MOD, RES, PERM, MENU e ITEM.',
  })
  @ApiProduces('text/plain')
  @ApiOkResponse({ description: 'Archivo TXT generado correctamente', type: String })
  @ApiBadRequestResponse({ description: 'Modo inválido o árbol sin datos para exportar' })
  @ApiNotFoundResponse({ description: 'Usuario no encontrado' })
  @Permissions('app_aim', 'resource_iam_users', '444')
  async exportSystemTreeTxt(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('mode') modeParam: string
  ): Promise<StreamableFile> {
    if (!isTreeExportMode(modeParam)) {
      throw new BadRequestException(`Modo de exportación inválido: ${modeParam}`);
    }

    const mode: TreeExportMode = modeParam;
    const systemTree = await this.usersService.getSystemTree(id);
    const buffer = await this.systemTreeTxtExporter.export(systemTree, mode);

    return new StreamableFile(buffer, {
      type: 'text/plain',
      disposition: `attachment; filename=system-tree-${mode}.txt`,
    });
  }

  @Post(':id/roles')
  @ApiOperation({
    summary: 'Asignar rol al usuario',
    description: `
    Agrega una asignación individual de rol al usuario.

    Comportamiento:

    Usuario
    ↓
    User Roles
    ↓
    Permission Cache Auto-Rebuild
    ↓
    JWT actualizado en siguiente autenticación

    Si la relación existe inactiva será reactivada.

    Permiso requerido:

    IAM / USERS / 644
  `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del usuario',
  })
  @ApiResponse({
    status: 201,
    description: 'Rol asignado correctamente',
  })
  @ApiResponse({
    status: 404,
    description: 'Usuario o rol no encontrado',
  })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @Permissions('app_aim', 'resource_iam_users', '644')
  assignRole(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignUserRoleDto) {
    return this.usersService.assignRole(id, dto);
  }

  @Patch(':id/roles/:roleId/status')
  @ApiOperation({
    summary: 'Actualizar estado de asignación usuario-rol',
    description: `
  Realiza eliminación lógica o reactivación de la relación.

  Usuario
  ↓
  User Roles
  ↓
  Permission Cache Auto-Rebuild
  ↓
  JWT actualizado

  Permiso requerido:

  IAM / USERS / 777
  `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del usuario',
  })
  @ApiParam({
    name: 'roleId',
    description: 'UUID del rol',
    format: 'uuid',
  })
  @ApiBody({ type: UpdateUserRoleStatusDto })
  @ApiBadRequestResponse({ description: 'El identificador o el cuerpo no son válidos.' })
  @ApiResponse({
    status: 200,
    description: 'Estado actualizado correctamente',
  })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @Permissions('app_aim', 'resource_iam_users', '777')
  updateUserRoleStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @Body() dto: UpdateUserRoleStatusDto
  ) {
    return this.usersService.updateUserRoleStatus(id, roleId, dto.active);
  }

  @Post(':id/roles/impact')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Previsualizar el impacto de reemplazar los roles del usuario',
    description: 'Calcula las diferencias sin modificar relaciones ni cachés.',
  })
  @ApiParam({ name: 'id', description: 'UUID del usuario', format: 'uuid' })
  @ApiBody({ type: UpdateUserRolesDto })
  @ApiOkResponse({ description: 'Impacto calculado.', type: RelationshipImpactResponseDto })
  @ApiBadRequestResponse({ description: 'El identificador o el cuerpo no son válidos.' })
  @ApiNotFoundResponse({ description: 'Usuario o rol no encontrado o inactivo.' })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiForbiddenResponse({ description: 'Permisos insuficientes.' })
  @Permissions('app_aim', 'resource_iam_users', '644')
  getUserRolesImpact(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserRolesDto) {
    return this.usersService.getUserRolesImpact(id, dto);
  }

  @Put(':id/roles')
  @ApiOperation({
    summary: 'Reemplazar roles del usuario',
    description: `
    Reemplaza completamente la asignación de roles del usuario.

    Comportamiento:

    Roles actuales
    ↓
    Desactivar relaciones existentes
    ↓
    Aplicar nueva asignación
    ↓
    Permission Cache Auto-Rebuild
    ↓
    JWT actualizado en siguiente autenticación

    Importante:

    La lista enviada representa la configuración final.
    Los roles no incluidos serán desactivados.

    Tablas involucradas:

    - public.user_roles
    - public.role_permissions
    - security.permission_cache

    Permiso requerido:

    IAM / USERS / 644
    `,
  })
  @ApiParam({
    name: 'id',
    description: 'UUID del usuario',
    format: 'uuid',
  })
  @ApiBody({ type: UpdateUserRolesDto })
  @ApiBadRequestResponse({ description: 'El identificador o el cuerpo no son válidos.' })
  @ApiResponse({
    status: 200,
    description: 'Roles actualizados correctamente',
    schema: {
      example: {
        success: true,
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Usuario o rol no encontrado',
  })
  @ApiUnauthorizedResponse({ description: 'Autenticación requerida.' })
  @ApiResponse({
    status: 403,
    description: 'Permisos insuficientes',
  })
  @Permissions('app_aim', 'resource_iam_users', '644')
  updateUserRoles(@Param('id') id: string, @Body() dto: UpdateUserRolesDto) {
    return this.usersService.updateUserRoles(id, dto);
  }
}
