import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { SecurityEventsService } from './security-events.service';

describe('SecurityEventsService', () => {
  it.each([
    ['::ffff:c000:201', '192.0.2.1'],
    [null, null],
  ])('persists normalized or unavailable IP %s', async (ip, expected) => {
    const query = jest.fn().mockResolvedValue([]);
    const module = await Test.createTestingModule({
      providers: [
        SecurityEventsService,
        { provide: DataSource, useValue: { query } },
        { provide: ConfigService, useValue: { get: () => undefined } },
      ],
    }).compile();

    try {
      await module.get(SecurityEventsService).recordUnknown({ action: 'JWT_INVALID', ip });
      expect(query).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO security.security_events'),
        ['JWT_INVALID', null, expected, '{}']
      );
    } finally {
      await module.close();
    }
  });
});
