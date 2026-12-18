import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { And, FindOptionsWhere, LessThan, MoreThanOrEqual, Repository } from 'typeorm';
import { applyDateRangeBounds, getDateRange } from '../../common/utils/date-range.util';
import { UserSession } from '../auth/entities/user-session.entity';
import { UserProfile } from '../users/entities/user-profile.entity';
import { SessionQueryDto } from './dto/session-query.dto';

type SessionWithEmail = UserSession & { user_email: string | null };

function getSessionDateRange(filters: SessionQueryDto): { start?: Date; endExclusive?: Date } {
  const { startAt, endBefore, startDate, endDate } = filters;
  if (startAt === undefined && endBefore === undefined) return getDateRange(filters);
  if (startDate !== undefined || endDate !== undefined) {
    throw new BadRequestException('No se pueden combinar fechas e instantes UTC');
  }
  const start = startAt === undefined ? undefined : new Date(startAt);
  const endExclusive = endBefore === undefined ? undefined : new Date(endBefore);
  if (
    (start && !Number.isFinite(start.getTime())) ||
    (endExclusive && !Number.isFinite(endExclusive.getTime()))
  ) {
    throw new BadRequestException('Instantes UTC inválidos');
  }
  if (start && endExclusive && start >= endExclusive) {
    throw new BadRequestException('startAt debe ser anterior a endBefore');
  }
  return { start, endExclusive };
}

@Injectable()
export class SessionsService {
  constructor(
    @InjectRepository(UserSession)
    private readonly sessionRepository: Repository<UserSession>
  ) {}

  async findAll(filters: SessionQueryDto = {}): Promise<SessionWithEmail[]> {
    return this.listSessions(filters);
  }

  private async listSessions(
    filters: SessionQueryDto,
    criteria?: { active?: boolean; userId?: string }
  ): Promise<SessionWithEmail[]> {
    const query = this.sessionRepository
      .createQueryBuilder('session')
      .leftJoin(UserProfile, 'profile', 'profile.id = session.user_id')
      .addSelect('profile.email', 'user_email')
      .orderBy('session.login_at', 'DESC');

    if (criteria?.active !== undefined) {
      query.andWhere('session.active = :active', { active: criteria.active });
    }
    if (criteria?.userId) {
      query.andWhere('session.user_id = :userId', { userId: criteria.userId });
    }
    applyDateRangeBounds(query, 'session.login_at', getSessionDateRange(filters));

    const { entities, raw } = await query.getRawAndEntities<{
      session_id: string;
      user_email: string | null;
    }>();

    const emails = new Map(raw.map((row) => [row.session_id, row.user_email]));
    return entities.map((session) => ({
      ...session,
      user_email: emails.get(session.id) ?? null,
    }));
  }

  findActive(filters: SessionQueryDto = {}): Promise<SessionWithEmail[]> {
    return this.listSessions(filters, { active: true });
  }

  findOwn(userId: string, filters: SessionQueryDto = {}): Promise<SessionWithEmail[]> {
    if (!userId) {
      throw new UnauthorizedException('Usuario autenticado no disponible');
    }
    return this.listSessions(filters, { userId });
  }

  async findOne(id: string): Promise<UserSession> {
    const session = await this.sessionRepository.findOne({
      where: {
        id,
      },
    });

    if (!session) {
      throw new NotFoundException(`Session ${id} not found`);
    }

    return session;
  }

  findByUser(userId: string): Promise<UserSession[]> {
    return this.sessionRepository.find({
      where: {
        user_id: userId,
      },
      order: {
        login_at: 'DESC',
      },
    });
  }

  async getStats(
    filters: SessionQueryDto = {}
  ): Promise<{ total: number; active: number; inactive: number }> {
    const { start, endExclusive } = getSessionDateRange(filters);
    const where: FindOptionsWhere<UserSession> = {};
    if (start && endExclusive) {
      where.login_at = And(MoreThanOrEqual(start), LessThan(endExclusive));
    } else if (start) {
      where.login_at = MoreThanOrEqual(start);
    } else if (endExclusive) {
      where.login_at = LessThan(endExclusive);
    }
    const [total, active] = await Promise.all([
      this.sessionRepository.count({ where }),
      this.sessionRepository.count({
        where: {
          ...where,
          active: true,
        },
      }),
    ]);

    return {
      total,
      active,
      inactive: total - active,
    };
  }
}
