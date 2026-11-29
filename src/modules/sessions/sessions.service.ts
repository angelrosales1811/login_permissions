import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserSession } from '../auth/entities/user-session.entity';

@Injectable()
export class SessionsService {
  constructor(
    @InjectRepository(UserSession)
    private readonly sessionRepository: Repository<UserSession>
  ) {}

  findAll(): Promise<UserSession[]> {
    return this.sessionRepository.find({
      order: {
        login_at: 'DESC',
      },
    });
  }

  findActive(): Promise<UserSession[]> {
    return this.sessionRepository.find({
      where: {
        active: true,
      },
      order: {
        login_at: 'DESC',
      },
    });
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

  async getStats(): Promise<{ total: number; active: number; inactive: number }> {
    const [total, active] = await Promise.all([
      this.sessionRepository.count(),
      this.sessionRepository.count({
        where: {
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
