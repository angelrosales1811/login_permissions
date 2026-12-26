import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { LoginAttemptsService } from './login-attempts.service';

describe('LoginAttemptsService', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['::ffff:c000:201', '192.0.2.1'],
    [null, null],
  ])('persists normalized or unavailable IP %s', async (ip, expected) => {
    const query = jest.fn<Promise<unknown[]>, [string, unknown[]?]>((sql) => {
      if (sql.includes('FROM public.applications')) return Promise.resolve([{ id: 'app-id' }]);
      if (sql.includes('clock_timestamp()')) {
        return Promise.resolve([{ at: new Date('2026-01-01T00:00:00Z') }]);
      }
      return Promise.resolve([]);
    });
    const module = await Test.createTestingModule({
      providers: [
        LoginAttemptsService,
        {
          provide: DataSource,
          useValue: {
            transaction: (callback: (manager: { query: typeof query }) => unknown) =>
              callback({ query }),
          },
        },
        { provide: ConfigService, useValue: {} },
      ],
    }).compile();

    try {
      await module.get(LoginAttemptsService).record({
        method: 'PASSWORD',
        applicationCode: 'app',
        ip,
        success: true,
      });
      const insert = query.mock.calls.find(([sql]) =>
        sql.includes('INSERT INTO security.login_attempts')
      );
      expect(insert?.[1]?.[2]).toBe(expected);
    } finally {
      await module.close();
    }
  });

  it.each(['secret', 'lock', 'detection'])(
    'preserves an individual attempt when %s fails',
    async (failure) => {
      const errorLog = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const query = jest.fn(async (sql: string) => {
        if (sql.includes('FROM public.applications')) return [{ id: 'app-id' }];
        if (sql.includes('clock_timestamp()')) return [{ at: new Date('2026-01-01T00:00:00Z') }];
        if (failure === 'lock' && sql.includes('pg_advisory_xact_lock')) throw new Error('lock');
        if (failure === 'detection' && sql.includes('SELECT count(*)')) throw new Error('detect');
        return [];
      });
      const module = await Test.createTestingModule({
        providers: [
          LoginAttemptsService,
          {
            provide: DataSource,
            useValue: {
              transaction: (callback: (manager: { query: typeof query }) => unknown) =>
                callback({ query }),
            },
          },
          {
            provide: ConfigService,
            useValue: {
              getOrThrow: () => {
                if (failure === 'secret') throw new Error('secret');
                return 'test-secret';
              },
              get: () => undefined,
            },
          },
        ],
      }).compile();

      try {
        await module.get(LoginAttemptsService).record({
          method: 'PASSWORD',
          applicationCode: 'app',
          email: 'user@example.test',
          ip: '192.0.2.1',
          success: false,
        });
        const statements = query.mock.calls.map(([sql]) => sql);
        expect(statements.some((sql) => sql.includes('INSERT INTO security.login_attempts'))).toBe(
          true
        );
        expect(statements).toContain(
          failure === 'detection'
            ? 'ROLLBACK TO SAVEPOINT security_detection'
            : 'ROLLBACK TO SAVEPOINT security_detection_lock'
        );
        expect(errorLog).toHaveBeenCalledWith('[SECURITY_DETECTION_FAILED] code=UNAVAILABLE');
      } finally {
        await module.close();
      }
    }
  );
});
