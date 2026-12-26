import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { Request } from 'express';
import { ClientIpService } from './client-ip.service';

describe('ClientIpService', () => {
  let warn: jest.SpyInstance;

  async function create(values: Record<string, string> = {}) {
    const module = await Test.createTestingModule({
      providers: [
        ClientIpService,
        { provide: ConfigService, useValue: { get: (name: string) => values[name] } },
      ],
    }).compile();
    return module.get(ClientIpService);
  }

  function client(remoteAddress?: string, headers: Record<string, string> = {}): Request {
    return { socket: { remoteAddress }, headers } as unknown as Request;
  }

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['192.0.2.1', '192.0.2.1'],
    ['2001:db8:0:0::1', '2001:db8::1'],
    ['127.0.0.1', '127.0.0.1'],
    ['::1', '::1'],
    ['10.0.0.2', '10.0.0.2'],
    ['::ffff:192.0.2.1', '192.0.2.1'],
    ['::ffff:c000:201', '192.0.2.1'],
    ['192.0.2.1:8080', null],
    ['0.0.0.0', null],
    ['::', null],
    [undefined, null],
  ])('normalizes the direct socket %s without trusting headers', async (input, expected) => {
    const service = await create();
    expect(service.resolve(client(input, { 'x-forwarded-for': '203.0.113.5' }))).toBe(expected);
  });

  it('warns if direct mode is used in a Vercel runtime', async () => {
    await create({ VERCEL: '1' });
    expect(warn).toHaveBeenCalledWith(
      '[CLIENT_IP_CONFIG_WARNING] source=direct environment=vercel'
    );
  });

  it('keeps private addresses from a configured Vercel header', async () => {
    const service = await create({ CLIENT_IP_SOURCE: 'vercel', VERCEL: '1' });
    expect(service.resolve(client('127.0.0.1', { 'x-forwarded-for': '10.0.0.2' }))).toBe(
      '10.0.0.2'
    );
  });

  it('limits repeated warnings without logging IPs or headers', async () => {
    const service = await create({ CLIENT_IP_SOURCE: 'vercel', VERCEL: '1' });
    jest
      .spyOn(Date, 'now')
      .mockReturnValueOnce(1_000)
      .mockReturnValueOnce(1_001)
      .mockReturnValueOnce(61_000);
    const request = client('127.0.0.1', { 'x-forwarded-for': 'not-an-ip' });
    expect(service.resolve(request)).toBeNull();
    expect(service.resolve(request)).toBeNull();
    expect(service.resolve(request)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith(
      '[CLIENT_IP_UNAVAILABLE] source=vercel header=x-forwarded-for'
    );
  });
});
