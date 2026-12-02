import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from '../../modules/audit/entities/audit-log.entity';
import { AuditLogEvent } from '../interfaces/audit-log-event.interface';
import { AuditContextService } from './audit-context.service';
import { IAM_APPLICATION_ID } from '../constants/iam-application.constant';

const ENTITY_NAMES: Record<string, string> = {
  APPLICATION: 'applications',
  ROLE: 'roles',
  MODULE: 'modules',
  RESOURCE: 'resources',
  PERMISSION: 'permissions',
  MENU: 'menus',
  MENU_ITEM: 'menu_items',
  USER: 'users',
  USER_PROFILE: 'users',
  USER_ROLE: 'user_roles',
  ROLE_MODULE: 'role_modules',
  ROLE_PERMISSION: 'role_permissions',
  ROLE_MENU: 'role_menus',
  MODULE_RESOURCE: 'module_resources',
  MENU_PERMISSION: 'menu_permissions',
};

const RELATION_ACTIONS: Record<string, { assign: string; remove: string }> = {
  user_roles: { assign: 'ASSIGN_ROLE', remove: 'REMOVE_ROLE' },
  role_modules: { assign: 'ASSIGN_MODULE', remove: 'REMOVE_MODULE' },
  module_resources: { assign: 'ASSIGN_RESOURCE', remove: 'REMOVE_RESOURCE' },
  role_permissions: { assign: 'ASSIGN_PERMISSION', remove: 'REMOVE_PERMISSION' },
  role_menus: { assign: 'ASSIGN_MENU', remove: 'REMOVE_MENU' },
  menu_permissions: { assign: 'ASSIGN_MENU', remove: 'REMOVE_MENU' },
};

function normalizeEntityName(entityName?: string): string | undefined {
  if (!entityName) {
    return entityName;
  }
  return ENTITY_NAMES[entityName.toUpperCase()] ?? entityName.toLowerCase();
}

function normalizeAction(action: string, entityName?: string): string {
  if (entityName === 'role_menus' && action.startsWith('ROLE_MENU_')) {
    return action;
  }

  const relationActions = entityName ? RELATION_ACTIONS[entityName] : undefined;
  if (relationActions) {
    if (
      action === 'CREATE' ||
      action.endsWith('_ASSIGNED') ||
      action.endsWith('_REACTIVATED') ||
      action === 'ASSIGN_MENU_PERMISSION' ||
      action === 'ROLE_ASSIGN' ||
      action === 'ASSIGN_GUEST_ROLE'
    ) {
      return relationActions.assign;
    }
    if (
      action.endsWith('_DEACTIVATED') ||
      action === 'REMOVE_MENU_PERMISSION' ||
      action === 'ROLE_REMOVE'
    ) {
      return relationActions.remove;
    }
  }

  if (action.startsWith('CREATE_')) {
    return 'CREATE';
  }
  if (entityName === 'users' && action === 'GOOGLE_REGISTER') {
    return 'CREATE';
  }
  if (action.startsWith('UPDATE_')) {
    return 'UPDATE';
  }
  if (action.startsWith('REACTIVATE_') || action === 'REACTIVATE') {
    return 'ACTIVATE';
  }
  if (action.startsWith('DEACTIVATE_')) {
    return 'DEACTIVATE';
  }
  if (action.startsWith('ACTIVATE_')) {
    return 'ACTIVATE';
  }
  return action;
}

@Injectable()
export class AuditLogService {
  constructor(
    private readonly auditContextService: AuditContextService,

    @InjectRepository(AuditLog)
    private readonly auditRepository: Repository<AuditLog>
  ) {}

  async record(event: AuditLogEvent): Promise<void> {
    const context = this.auditContextService.getContext();
    const entityName = normalizeEntityName(event.entityName);

    const log = this.auditRepository.create({
      userId: event.userId ?? context.userId ?? undefined,
      moduleName: event.moduleName,
      entityName,
      recordId: event.recordId,
      action: normalizeAction(event.action, entityName),
      oldValues: event.oldValues,
      newValues: event.newValues,
      ip: context.ip ?? undefined,
      applicationId: IAM_APPLICATION_ID,
      success: event.success ?? true,
    });

    await this.auditRepository.save(log);
  }
}
