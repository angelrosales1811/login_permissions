import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { TreeSnapshotService } from './tree-snapshot.service';

describe('TreeSnapshotService', () => {
  const isPayload = (value: unknown): value is { value: string } =>
    typeof value === 'object' &&
    value !== null &&
    'value' in value &&
    typeof value.value === 'string';

  let dataSource: Pick<DataSource, 'query'>;
  let service: TreeSnapshotService;

  beforeEach(() => {
    dataSource = {
      query: jest.fn(),
    };
    service = new TreeSnapshotService(dataSource as DataSource);
    jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('devuelve snapshots cuya revision coincide con la fuente', async () => {
    const query = jest.mocked(dataSource.query);
    query.mockResolvedValueOnce([
      {
        global_revision: '4',
        user_revision: '2',
        snapshot_global_revision: '4',
        snapshot_user_revision: '2',
        payload: { value: 'cached' },
      },
    ]);
    const buildLive = jest.fn().mockResolvedValue({ value: 'live' });

    await expect(service.getOrBuild('user-1', isPayload, buildLive)).resolves.toEqual({
      payload: { value: 'cached' },
      cacheHit: true,
    });

    expect(buildLive).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('reconstruye y guarda cuando cambia la revision', async () => {
    const query = jest.mocked(dataSource.query);
    query
      .mockResolvedValueOnce([
        {
          global_revision: '5',
          user_revision: '3',
          snapshot_global_revision: '4',
          snapshot_user_revision: '3',
          payload: { value: 'old' },
        },
      ])
      .mockResolvedValueOnce([]);
    const buildLive = jest.fn().mockResolvedValue({ value: 'fresh' });

    await expect(service.getOrBuild('user-1', isPayload, buildLive)).resolves.toEqual({
      payload: { value: 'fresh' },
      cacheHit: false,
    });

    expect(buildLive).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[1][0]).toContain('WHERE current_revision.global_revision = $2::bigint');
    expect(query.mock.calls[1][1]).toEqual(['user-1', '5', '3', '{"value":"fresh"}']);
  });

  it('reconstruye snapshots cuando cambia la revision individual del usuario', async () => {
    const query = jest.mocked(dataSource.query);
    query
      .mockResolvedValueOnce([
        {
          global_revision: '5',
          user_revision: '4',
          snapshot_global_revision: '5',
          snapshot_user_revision: '3',
          payload: { value: 'stale' },
        },
      ])
      .mockResolvedValueOnce([]);
    const buildLive = jest.fn().mockResolvedValue({ value: 'fresh' });

    await expect(service.getOrBuild('user-1', isPayload, buildLive)).resolves.toEqual({
      payload: { value: 'fresh' },
      cacheHit: false,
    });

    expect(buildLive).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[1][1]).toEqual(['user-1', '5', '4', '{"value":"fresh"}']);
  });

  it('devuelve el resultado live y registra el error si falla la lectura cacheada', async () => {
    const query = jest.mocked(dataSource.query);
    query.mockRejectedValueOnce(new Error('cache table unavailable'));
    const buildLive = jest.fn().mockResolvedValue({ value: 'live' });

    await expect(service.getOrBuild('user-1', isPayload, buildLive)).resolves.toEqual({
      payload: { value: 'live' },
      cacheHit: false,
    });

    expect(buildLive).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('devuelve el resultado live y registra el error si falla la escritura cacheada', async () => {
    const query = jest.mocked(dataSource.query);
    query
      .mockResolvedValueOnce([
        {
          global_revision: '5',
          user_revision: '0',
          snapshot_global_revision: null,
          snapshot_user_revision: null,
          payload: null,
        },
      ])
      .mockRejectedValueOnce(new Error('cache write failed'));
    const buildLive = jest.fn().mockResolvedValue({ value: 'live' });

    await expect(service.getOrBuild('user-1', isPayload, buildLive)).resolves.toEqual({
      payload: { value: 'live' },
      cacheHit: false,
    });

    expect(buildLive).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledTimes(2);
  });
});
