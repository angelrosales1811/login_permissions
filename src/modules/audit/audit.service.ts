import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { AuditHistoryQueryDto } from './dto/audit-history-query.dto';
import { AuditLog } from './entities/audit-log.entity';
import { UserAccessLog } from './entities/user-access-log.entity';

import { Injectable } from '@nestjs/common';

import { AUDIT_ACTIONS } from '../../common/constants/audit-actions.constant';
import { IAM_APPLICATION_ID } from '../../common/constants/iam-application.constant';
import { DateRangeQueryDto } from '../../common/dto/date-range-query.dto';
import { applyDateRange, rejectMixedDateFilters } from '../../common/utils/date-range.util';
import { addUserEmails } from '../../common/utils/user-email.util';
import { CreateAuditDto } from './dto/create-audit.dto';
import { AuditResponseDto } from './dto/audit-response.dto';
import { GetAuditQueryDto } from './dto/get-audit-query.dto';
import { UpdateAuditDto } from './dto/update-audit.dto';
import { UserAccessHistoryQueryDto } from './dto/user-access-history-query.dto';

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditRepository: Repository<AuditLog>,
    @InjectRepository(UserAccessLog)
    private readonly accessRepository: Repository<UserAccessLog>
  ) {}

  async getHistory(filters: AuditHistoryQueryDto) {
    rejectMixedDateFilters(filters, [filters.fromDate, filters.toDate]);
    const page = Number(filters.page ?? 1);

    const limit = Number(filters.limit ?? 50);

    const query: SelectQueryBuilder<AuditLog> = this.auditRepository.createQueryBuilder('audit');

    if (filters.entity) {
      query.andWhere('UPPER(audit.entity_name) = UPPER(:entity)', {
        entity: filters.entity,
      });
    }

    if (filters.action) {
      query.andWhere('UPPER(audit.action) = UPPER(:action)', {
        action: filters.action,
      });
    }

    if (filters.userId) {
      query.andWhere('audit.user_id = :userId', {
        userId: filters.userId,
      });
    }

    if (filters.fromDate) {
      query.andWhere('audit.created_at >= :fromDate', {
        fromDate: filters.fromDate,
      });
    }

    if (filters.toDate) {
      query.andWhere('audit.created_at <= :toDate', {
        toDate: filters.toDate,
      });
    }
    applyDateRange(query, 'audit.created_at', filters);

    query
      .orderBy('audit.created_at', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [items, total] = await query.getManyAndCount();

    return {
      total,
      page,
      limit,
      items: await addUserEmails(items, this.auditRepository.manager, (item) => item.userId),
    };
  }

  async getRbacHistory(filters: GetAuditQueryDto) {
    rejectMixedDateFilters(filters, [filters.from, filters.to]);
    const page = filters.page ?? 1;
    const limit = filters.limit ?? 50;
    const query = this.auditRepository.createQueryBuilder('audit');

    query.andWhere('audit.application_id = :applicationId', {
      applicationId: filters.applicationId ?? IAM_APPLICATION_ID,
    });

    if (filters.entity) {
      query.andWhere('LOWER(audit.entity_name) = LOWER(:entity)', {
        entity: filters.entity,
      });
    }
    if (filters.action) {
      query.andWhere('UPPER(audit.action) = UPPER(:action)', {
        action: filters.action,
      });
    }
    if (filters.userId) {
      query.andWhere('audit.user_id = :userId', { userId: filters.userId });
    }
    if (filters.from) {
      query.andWhere('audit.created_at >= :from', { from: filters.from });
    }
    if (filters.to) {
      query.andWhere('audit.created_at <= :to', { to: filters.to });
    }
    applyDateRange(query, 'audit.created_at', filters);

    const [items, total] = await query
      .orderBy('audit.created_at', 'DESC')
      .addOrderBy('audit.id', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      total,
      page,
      limit,
      items: (await addUserEmails(items, this.auditRepository.manager, (item) => item.userId)).map(
        (item) => this.toAuditResponse(item)
      ),
    };
  }

  async getRbacEntityHistory(
    entity: string,
    filters: DateRangeQueryDto = {}
  ): Promise<AuditResponseDto[]> {
    const query = this.auditRepository
      .createQueryBuilder('audit')
      .where('audit.application_id = :applicationId', { applicationId: IAM_APPLICATION_ID })
      .andWhere('LOWER(audit.entity_name) = LOWER(:entity)', { entity })
      .orderBy('audit.created_at', 'DESC')
      .addOrderBy('audit.id', 'DESC');
    applyDateRange(query, 'audit.created_at', filters);
    const items = await query.getMany();
    return (await addUserEmails(items, this.auditRepository.manager, (item) => item.userId)).map(
      (item) => this.toAuditResponse(item)
    );
  }

  async getRbacRecordHistory(
    entity: string,
    id: string,
    filters: DateRangeQueryDto = {}
  ): Promise<AuditResponseDto[]> {
    const query = this.auditRepository
      .createQueryBuilder('audit')
      .where('audit.application_id = :applicationId', { applicationId: IAM_APPLICATION_ID })
      .andWhere('LOWER(audit.entity_name) = LOWER(:entity)', { entity })
      .andWhere('audit.record_id = :recordId', { recordId: id })
      .orderBy('audit.created_at', 'DESC')
      .addOrderBy('audit.id', 'DESC');
    applyDateRange(query, 'audit.created_at', filters);
    const items = await query.getMany();
    return (await addUserEmails(items, this.auditRepository.manager, (item) => item.userId)).map(
      (item) => this.toAuditResponse(item)
    );
  }

  private toAuditResponse(item: AuditLog & { user_email: string | null }): AuditResponseDto {
    return {
      id: item.id,
      userId: item.userId,
      user_email: item.user_email,
      moduleName: item.moduleName,
      entityName: item.entityName,
      recordId: item.recordId,
      action: item.action,
      oldValues: item.oldValues,
      newValues: item.newValues,
      ip: item.ip,
      createdAt: item.created_at,
      applicationId: item.applicationId,
      success: item.success,
    };
  }

  async getEntityHistory(entity: string, id: string) {
    return this.auditRepository.find({
      where: {
        entityName: entity,
        recordId: id,
      },
      order: {
        created_at: 'DESC',
      },
    });
  }

  async getAccessHistory(filters: UserAccessHistoryQueryDto = {}) {
    rejectMixedDateFilters(filters, [filters.fromDate, filters.toDate]);
    const query = this.accessRepository
      .createQueryBuilder('access')
      .orderBy('access.created_at', 'DESC')
      .take(500);
    applyDateRange(query, 'access.created_at', filters);
    const items = await query.getMany();
    return addUserEmails(items, this.accessRepository.manager, (item) => item.user_id);
  }

  async findEntities() {
    return this.auditRepository
      .createQueryBuilder('audit')
      .select('audit.entityName')
      .distinct(true)
      .orderBy('audit.entityName', 'ASC')
      .getRawMany();
  }

  create(createAuditDto: CreateAuditDto) {
    console.log(createAuditDto);
    return 'This action adds a new audit';
  }

  findAll() {
    return `This action returns all audit`;
  }

  findOne(id: number) {
    return `This action returns a #${id} audit`;
  }

  update(id: number, updateAuditDto: UpdateAuditDto) {
    console.log(updateAuditDto);
    return `This action updates a #${id} audit`;
  }

  remove(id: number) {
    return `This action removes a #${id} audit`;
  }

  async getRbacMetrics() {
    const [
      cacheHit,
      cacheMiss,
      cacheRecovered,
      permissionDenied,
      invalidSession,
      refreshTokenReused,
    ] = await Promise.all([
      this.auditRepository.count({
        where: {
          action: AUDIT_ACTIONS.CACHE_HIT,
        },
      }),

      this.auditRepository.count({
        where: {
          action: AUDIT_ACTIONS.CACHE_MISS,
        },
      }),

      this.auditRepository.count({
        where: {
          action: AUDIT_ACTIONS.CACHE_RECOVERED,
        },
      }),

      this.auditRepository.count({
        where: {
          action: AUDIT_ACTIONS.PERMISSION_DENIED,
        },
      }),

      this.auditRepository.count({
        where: {
          action: AUDIT_ACTIONS.INVALID_SESSION,
        },
      }),

      this.auditRepository.count({
        where: {
          action: AUDIT_ACTIONS.REFRESH_TOKEN_REUSE_DETECTED,
        },
      }),
    ]);

    return {
      cacheHit,
      cacheMiss,
      cacheRecovered,
      permissionDenied,
      invalidSession,
      refreshTokenReused,
    };
  }
}
