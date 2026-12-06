import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';

import { DataSource, Repository } from 'typeorm';

import { RolePermission } from '../roles/entities/role-permission.entity';
import { Role } from '../roles/entities/role.entity';
import { UserRole } from '../roles/entities/user-role.entity';
import { UserProfile } from '../users/entities/user-profile.entity';

import { PermissionCache } from './entities/permission-cache.entity';
import { Permission } from './entities/permission.entity';

@Injectable()
export class PermissionCacheService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,

    @InjectRepository(PermissionCache)
    private readonly permissionCacheRepository: Repository<PermissionCache>,

    @InjectRepository(UserRole)
    private readonly userRoleRepository: Repository<UserRole>,

    @InjectRepository(RolePermission)
    private readonly rolePermissionRepository: Repository<RolePermission>,

    @InjectRepository(Permission)
    private readonly permissionRepository: Repository<Permission>,

    @InjectRepository(UserProfile)
    private readonly userProfileRepository: Repository<UserProfile>
  ) {}

  /**
   * permission_cache es una tabla derivada.
   *
   * El borrado físico está permitido porque:
   * - No es información maestra.
   * - No requiere historial.
   * - Se reconstruye automáticamente.
   * - No forma parte del alcance de Soft Delete (4A.18).
   */
  async invalidateUser(userId: string): Promise<void> {
    await this.permissionCacheRepository.delete({
      user_id: userId,
    });
  }

  async invalidateUsers(userIds: string[]): Promise<void> {
    if (!userIds.length) {
      return;
    }

    await this.permissionCacheRepository
      .createQueryBuilder()
      .delete()
      .where('user_id IN (:...userIds)', { userIds })
      .execute();
  }

  async invalidateByUserRole(userId: string): Promise<void> {
    await this.invalidateUser(userId);
  }

  async invalidateByRole(roleId: string): Promise<void> {
    const userRoles = await this.userRoleRepository.find({
      where: {
        role_id: roleId,
        active: true,
      },
    });

    const userIds = userRoles.map((item) => item.user_id);

    await this.invalidateUsers(userIds);
  }

  async invalidateByPermission(permissionId: string): Promise<void> {
    const relations = await this.rolePermissionRepository.find({
      where: {
        permission_id: permissionId,
        active: true,
      },
    });

    const roleIds = [...new Set(relations.map((r) => r.role_id))];

    for (const roleId of roleIds) {
      await this.invalidateByRole(roleId);
    }
  }

  async rebuildUserPermissionCache(userId: string): Promise<number> {
    return this.generateUserPermissionCache(userId);
  }

  async rebuildUsersByRole(roleId: string): Promise<void> {
    console.log(`[RBAC] rebuilding role ${roleId}`);
    const userRoles = await this.userRoleRepository
      .createQueryBuilder('ur')
      .select('DISTINCT ur.user_id', 'user_id')
      .where('ur.role_id = :roleId', { roleId })
      .andWhere('ur.active = true')
      .getRawMany<{ user_id: string }>();

    await this.processConcurrently(
      [...new Set(userRoles.map((item) => item.user_id))],
      async (userId) => {
        await this.rebuildUserPermissionCache(userId);
      }
    );
  }

  /**
   * permission_cache es una tabla derivada.
   *
   * El borrado físico está permitido porque:
   * - No es información maestra.
   * - No requiere historial.
   * - Se reconstruye automáticamente.
   * - No forma parte del alcance de Soft Delete (4A.18).
   */
  async generateUserPermissionCache(userId: string): Promise<number> {
    return this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [userId]);

      const grants = await manager
        .createQueryBuilder()
        .select('ur.user_id', 'user_id')
        .addSelect('rp.role_id', 'role_id')
        .addSelect('rp.resource_id', 'resource_id')
        .addSelect('rp.application_id', 'application_id')
        .addSelect('rp.permission_id', 'permission_id')
        .addSelect('p.permission_code', 'permission_code')
        .from(UserRole, 'ur')
        .innerJoin(Role, 'role', 'role.id = ur.role_id')
        .innerJoin(RolePermission, 'rp', 'rp.role_id = ur.role_id')
        .innerJoin(Permission, 'p', 'p.id = rp.permission_id')
        .where('ur.user_id = :userId', { userId })
        .andWhere('ur.active = true')
        .andWhere('role.active = true')
        .andWhere('role.application_id = rp.application_id')
        .andWhere('rp.active = true')
        .andWhere('p.active = true')
        .getRawMany<{
          user_id: string;
          role_id: string;
          resource_id: string;
          application_id: string | null;
          permission_id: string;
          permission_code: string;
        }>();

      await manager.delete(PermissionCache, { user_id: userId });

      const calculatedAt = new Date();
      const deduplicated = new Map<string, Partial<PermissionCache>>();

      for (const grant of grants) {
        if (!grant.application_id) {
          continue;
        }

        const key = [
          grant.user_id,
          grant.application_id,
          grant.resource_id,
          grant.permission_code,
        ].join(':');

        if (!deduplicated.has(key)) {
          deduplicated.set(key, {
            user_id: userId,
            role_id: grant.role_id,
            resource_id: grant.resource_id,
            application_id: grant.application_id,
            permission_id: grant.permission_id,
            permission_code: grant.permission_code,
            calculated_at: calculatedAt,
            active: true,
          });
        }
      }

      const cacheRows = [...deduplicated.values()];
      if (cacheRows.length) {
        await manager.save(PermissionCache, cacheRows);
      }

      return cacheRows.length;
    });
  }

  async ensureUserCache(userId: string): Promise<boolean> {
    const count = await this.permissionCacheRepository.count({
      where: {
        user_id: userId,
        active: true,
      },
    });

    return count > 0;
  }

  async hasUserCache(userId: string): Promise<boolean> {
    const count = await this.permissionCacheRepository.count({
      where: {
        user_id: userId,
        active: true,
      },
    });

    return count > 0;
  }

  async repairUserCache(userId: string): Promise<number> {
    return this.rebuildUserPermissionCache(userId);
  }

  async rebuildAllCaches(): Promise<{
    processed: number;
    failed: number;
    errors: Array<{ userId: string; message: string }>;
  }> {
    const users = await this.userProfileRepository.find({
      where: {
        active: true,
      },
      select: ['id'],
    });

    const errors: Array<{ userId: string; message: string }> = [];
    let processed = 0;

    await this.processConcurrently(users, async (user) => {
      try {
        await this.rebuildUserPermissionCache(user.id);
        processed++;
      } catch (error) {
        errors.push({
          userId: user.id,
          message: error instanceof Error ? error.message : 'Unknown rebuild error',
        });
      }
    });

    return {
      processed,
      failed: errors.length,
      errors,
    };
  }

  async getCacheHealth() {
    const [totalUsers, cacheHealth] = await Promise.all([
      this.userProfileRepository.count({
        where: {
          active: true,
        },
      }),
      this.permissionCacheRepository
        .createQueryBuilder('cache')
        .select('COUNT(DISTINCT cache.user_id)', 'usersWithCache')
        .where('cache.active = true')
        .getRawOne<{ usersWithCache: string }>(),
    ]);

    const usersWithCache = Number(cacheHealth?.usersWithCache ?? 0);
    const usersWithoutCache = Math.max(totalUsers - usersWithCache, 0);

    return {
      totalUsers,
      usersWithCache,
      usersWithoutCache,
    };
  }

  private async processConcurrently<T>(
    items: T[],
    operation: (item: T) => Promise<void>,
    concurrency = 5
  ): Promise<void> {
    let index = 0;

    const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (index < items.length) {
        const current = items[index++];
        await operation(current);
      }
    });

    await Promise.all(workers);
  }
}
