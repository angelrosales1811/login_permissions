import { UnauthorizedException } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { UserSession } from '../auth/entities/user-session.entity';
import { UserProfile } from '../users/entities/user-profile.entity';
import { SessionsService } from './sessions.service';

describe('SessionsService.findAll', () => {
  it('preserves application_id in individual and user session results', async () => {
    const session = { id: 'session', user_id: 'user', application_id: 'app' };
    const repository = {
      findOne: jest.fn().mockResolvedValue(session),
      find: jest.fn().mockResolvedValue([session]),
    };
    const service = new SessionsService(repository as unknown as Repository<UserSession>);
    await expect(service.findOne('session')).resolves.toEqual(session);
    await expect(service.findByUser('user')).resolves.toEqual([session]);
  });

  it('does not expose sessions when the current user id is missing', () => {
    const repository = { createQueryBuilder: jest.fn() };
    const service = new SessionsService(repository as unknown as Repository<UserSession>);
    expect(() => service.findOwn('')).toThrow(UnauthorizedException);
    expect(repository.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('builds a PostgreSQL query joining the profile id and selecting the email', async () => {
    const dataSource = new DataSource({
      type: 'postgres',
      entities: [UserSession, UserProfile],
    });
    jest.spyOn(dataSource.driver, 'connect').mockResolvedValue(undefined);
    jest.spyOn(dataSource.driver, 'afterConnect').mockResolvedValue(undefined);
    jest.spyOn(dataSource.driver, 'disconnect').mockResolvedValue(undefined);
    await dataSource.initialize();

    try {
      const repository = dataSource.getRepository(UserSession);
      const query = repository.createQueryBuilder('session');
      jest.spyOn(repository, 'createQueryBuilder').mockReturnValue(query);
      jest.spyOn(query, 'getRawAndEntities').mockResolvedValue({ entities: [], raw: [] });

      await new SessionsService(repository).findAll();

      expect(query.getSql()).toContain('LEFT JOIN "public"."user_profiles" "profile"');
      expect(query.getSql()).toContain('"profile"."id" = "session"."user_id"');
      expect(query.getSql()).toContain('"profile"."email" AS "user_email"');
      expect(query.getSql()).toContain('"session"."id" AS "session_id"');
      expect(query.getSql()).toContain('"session"."application_id" AS "session_application_id"');
    } finally {
      await dataSource.destroy();
    }
  });

  it('returns the saved metadata and current email without dropping sessions without a profile', async () => {
    const sessions = [
      {
        id: 'first',
        user_id: 'user-1',
        application_id: 'app-1',
        ip: '192.0.2.1',
        user_agent: 'browser',
      },
      { id: 'second', user_id: 'missing', application_id: 'app-2', ip: null, user_agent: null },
    ];
    const query = {
      leftJoin: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getRawAndEntities: jest.fn().mockResolvedValue({
        entities: sessions,
        raw: [
          { session_id: 'second', user_email: null },
          { session_id: 'first', user_email: 'user@example.test' },
        ],
      }),
    };
    const repository = { createQueryBuilder: jest.fn().mockReturnValue(query) };
    const service = new SessionsService(repository as unknown as Repository<UserSession>);

    await expect(service.findAll()).resolves.toEqual([
      { ...sessions[0], user_email: 'user@example.test' },
      { ...sessions[1], user_email: null },
    ]);
    expect(query.leftJoin).toHaveBeenCalledWith(
      UserProfile,
      'profile',
      'profile.id = session.user_id'
    );
    expect(query.orderBy).toHaveBeenCalledWith('session.login_at', 'DESC');
  });
});
