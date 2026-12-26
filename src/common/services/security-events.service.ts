import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';
import { DataSource } from 'typeorm';
import { isIP } from 'node:net';

export function normalizeClientIp(value?: string | null): string | null {
  if (!value) return null;
  const ip = value.trim().toLowerCase();
  if (ip.startsWith('::ffff:') && isIP(ip.slice(7)) === 4) return ip.slice(7);
  if (isIP(ip) === 4) return ip;
  if (isIP(ip) === 6 && !ip.includes('%')) {
    const normalized = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
    const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(normalized);
    if (mapped) {
      const upper = parseInt(mapped[1], 16);
      const lower = parseInt(mapped[2], 16);
      return [upper >> 8, upper & 255, lower >> 8, lower & 255].join('.');
    }
    return normalized;
  }
  return null;
}

export function securityErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = error.code;
    if (typeof code === 'string' && /^[A-Z0-9]{5}$/.test(code)) return code;
  }
  return 'UNAVAILABLE';
}

@Injectable()
export class SecurityEventsService {
  private readonly logger = new Logger(SecurityEventsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService
  ) {}

  async recordUnknown(event: {
    action: string;
    ip?: string | null;
    userId?: string;
    metadata?: Record<string, string | number | boolean | null>;
  }): Promise<void> {
    try {
      await this.dataSource.query(
        `INSERT INTO security.security_events
          (action, severity, application_attribution, user_id, ip, metadata)
         VALUES ($1, 'WARNING', 'UNKNOWN', $2, $3, $4::jsonb)`,
        [
          event.action,
          event.userId ?? null,
          normalizeClientIp(event.ip),
          JSON.stringify(event.metadata ?? {}),
        ]
      );
    } catch (error) {
      this.logger.error(
        `[SECURITY_EVENT_RECORD_FAILED] action=${event.action} code=${securityErrorCode(error)}`
      );
      return;
    }
    try {
      const ip = normalizeClientIp(event.ip);
      if (ip && event.action === 'JWT_EXPIRED') {
        await this.detectRepeated('JWT_EXPIRED', ip);
      } else if (
        ip &&
        ['JWT_INVALID', 'JWT_INVALID_SIGNATURE', 'JWT_MALFORMED'].includes(event.action)
      ) {
        await this.detectRepeated('JWT_INVALID', ip);
      }
    } catch (error) {
      this.logger.error(`[SECURITY_DETECTION_FAILED] code=${securityErrorCode(error)}`);
    }
  }

  async observeRbacDenial(userId: string, targetApplication: string): Promise<void> {
    try {
      await this.detectRepeated('RBAC_USER', userId, targetApplication);
    } catch (error) {
      this.logger.error(`[SECURITY_DETECTION_FAILED] code=${securityErrorCode(error)}`);
    }
  }

  private async detectRepeated(
    kind: 'JWT_EXPIRED' | 'JWT_INVALID' | 'RBAC_USER',
    identity: string,
    targetApplication?: string
  ): Promise<void> {
    const enabled = this.configService.get<string>('SECURITY_REPEAT_ALERTS_ENABLED');
    if (enabled === undefined || enabled === 'false') return;
    if (enabled !== 'true') throw new Error('Invalid SECURITY_REPEAT_ALERTS_ENABLED');
    const threshold = Number(this.configService.get<string>('SECURITY_REPEAT_THRESHOLD') ?? 5);
    const windowSeconds = Number(
      this.configService.get<string>('SECURITY_REPEAT_WINDOW_SECONDS') ?? 120
    );
    if (
      !Number.isInteger(threshold) ||
      threshold < 2 ||
      !Number.isInteger(windowSeconds) ||
      windowSeconds < 1
    ) {
      throw new Error('Invalid security repetition settings');
    }
    const cooldown = Number(
      this.configService.get<string>('SECURITY_EPISODE_COOLDOWN_SECONDS') ?? 120
    );
    if (!Number.isInteger(cooldown) || cooldown < windowSeconds || cooldown < 120) {
      throw new Error('Invalid security episode cooldown');
    }
    const hash = createHmac('sha256', this.configService.getOrThrow<string>('JWT_SECRET'))
      .update(`aura:security-detection:v1:${kind}:`)
      .update(targetApplication ?? '')
      .update(':')
      .update(identity)
      .digest('hex');
    await this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
        `${kind}:${hash}`,
      ]);
      const timestamps: Array<{ at: Date }> = await manager.query('SELECT clock_timestamp() AS at');
      const at = timestamps[0].at;
      const start = new Date(at.getTime() - windowSeconds * 1000);
      const countRows: Array<{ count: number }> =
        kind === 'RBAC_USER'
          ? await manager.query(
              `SELECT count(*)::int AS count FROM security.audit_log
                 WHERE action = 'PERMISSION_DENIED' AND user_id = $1 AND created_at >= $2
                   AND created_at <= $3 AND new_values->>'application' = $4`,
              [identity, start, at, targetApplication]
            )
          : await manager.query(
              `SELECT count(*)::int AS count FROM security.security_events
                 WHERE ip = $1 AND occurred_at >= $2 AND occurred_at <= $3
                   AND action = ANY($4::varchar[])`,
              [
                identity,
                start,
                at,
                kind === 'JWT_EXPIRED'
                  ? ['JWT_EXPIRED']
                  : ['JWT_INVALID', 'JWT_INVALID_SIGNATURE', 'JWT_MALFORMED'],
              ]
            );
      const state: Array<{ alert_id: string | null }> = await manager.query(
        `INSERT INTO security.security_detection_keys (kind, key_hash, last_failure_at)
           VALUES ($1,$2,$3)
           ON CONFLICT (kind, key_hash) DO UPDATE SET
             alert_id = CASE WHEN security.security_detection_keys.last_failure_at < $4
               THEN NULL ELSE security.security_detection_keys.alert_id END,
             last_failure_at = EXCLUDED.last_failure_at
           RETURNING alert_id`,
        [kind, hash, at, new Date(at.getTime() - cooldown * 1000)]
      );
      if (countRows[0].count < threshold || state[0].alert_id) return;
      const action =
        kind === 'JWT_EXPIRED'
          ? 'REPEATED_EXPIRED_TOKEN_USE'
          : kind === 'JWT_INVALID'
            ? 'REPEATED_INVALID_TOKEN_USE'
            : 'REPEATED_RBAC_ACCESS_DENIED';
      const alerts: Array<{ id: string }> = await manager.query(
        `INSERT INTO security.security_events
            (action, severity, application_attribution, occurred_at, metadata)
           VALUES ($1, 'HIGH', 'UNKNOWN', $2, $3::jsonb) RETURNING id`,
        [
          action,
          at,
          JSON.stringify({
            count: countRows[0].count,
            windowSeconds,
            keyHash: hash,
            targetApplication: targetApplication ?? null,
          }),
        ]
      );
      await manager.query(
        'UPDATE security.security_detection_keys SET alert_id = $3 WHERE kind = $1 AND key_hash = $2',
        [kind, hash, alerts[0].id]
      );
    });
  }
}
