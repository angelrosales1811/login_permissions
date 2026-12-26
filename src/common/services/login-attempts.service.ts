import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';
import { normalizeClientIp, securityErrorCode } from './security-events.service';

type Method = 'PASSWORD' | 'GOOGLE';
type Kind = 'IP' | 'EMAIL';

export interface LoginAttempt {
  method: Method;
  applicationCode: string;
  email?: string | null;
  authUserId?: string | null;
  ip?: string | null;
  success: boolean;
  failureReason?: string;
}

interface Group {
  kind: Kind;
  value: string;
  hash: string;
  count: number;
  contextualCount: number;
  alertId: string | null;
}

interface Evidence {
  kind: Kind;
  keyHash: string;
  scope: 'GLOBAL' | 'DECLARED';
  applicationId: string | null;
  count: number;
}

interface AlertMetadata {
  windowSeconds: number;
  evidence: Evidence[];
  relatedAlertIds: string[];
}

@Injectable()
export class LoginAttemptsService {
  private readonly logger = new Logger(LoginAttemptsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService
  ) {}

  async record(attempt: LoginAttempt): Promise<void> {
    try {
      await this.dataSource.transaction(async (manager) => {
        await this.recordInTransaction(manager, attempt);
      });
    } catch (error) {
      this.logger.error(`[LOGIN_ATTEMPT_RECORD_FAILED] code=${securityErrorCode(error)}`);
    }
  }

  private async recordInTransaction(manager: EntityManager, attempt: LoginAttempt): Promise<void> {
    const email = attempt.email?.trim().toLowerCase() || null;
    const ip = normalizeClientIp(attempt.ip);
    const applications: Array<{ id: string }> = await manager.query(
      'SELECT id FROM public.applications WHERE code = $1 AND active = true',
      [attempt.applicationCode]
    );
    const applicationId = applications[0]?.id ?? null;
    const groups: Group[] = [];

    if (!attempt.success) {
      await manager.query('SAVEPOINT security_detection_lock');
      try {
        const secret = this.configService.getOrThrow<string>('JWT_SECRET');
        for (const [kind, value] of [
          ['IP', ip],
          ['EMAIL', email],
        ] as const) {
          if (value) {
            const hash = createHmac('sha256', secret)
              .update(`aura:security-detection:v1:${kind}:`)
              .update(value)
              .digest('hex');
            groups.push({ kind, value, hash, count: 0, contextualCount: 0, alertId: null });
          }
        }
        groups.sort((a, b) => `${a.kind}:${a.hash}`.localeCompare(`${b.kind}:${b.hash}`));
        for (const group of groups) {
          await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
            `${group.kind}:${group.hash}`,
          ]);
        }
        await manager.query('RELEASE SAVEPOINT security_detection_lock');
      } catch (error) {
        await manager.query('ROLLBACK TO SAVEPOINT security_detection_lock');
        await manager.query('RELEASE SAVEPOINT security_detection_lock');
        groups.length = 0;
        this.logger.error(`[SECURITY_DETECTION_FAILED] code=${securityErrorCode(error)}`);
      }
    }

    const timestamps: Array<{ at: Date }> = await manager.query('SELECT clock_timestamp() AS at');
    const at = timestamps[0].at;
    const values = [
      email,
      attempt.authUserId ?? null,
      ip,
      null,
      attempt.success,
      attempt.success ? null : (attempt.failureReason ?? 'UNKNOWN_AUTH_FAILURE'),
      attempt.method,
      at,
    ];
    if (applicationId) {
      await manager.query(
        `INSERT INTO security.login_attempts
          (email, auth_user_id, ip, user_agent, success, failure_reason, auth_method,
           attempted_at, application_id, application_attribution)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'DECLARED')`,
        [...values, applicationId]
      );
    } else {
      await manager.query(
        `INSERT INTO security.unattributed_login_attempts
          (email, auth_user_id, ip, user_agent, success, failure_reason, auth_method, attempted_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        values
      );
    }

    if (!groups.length) return;
    await manager.query('SAVEPOINT security_detection');
    try {
      await this.detect(manager, groups, applicationId, at);
      await manager.query('RELEASE SAVEPOINT security_detection');
    } catch (error) {
      await manager.query('ROLLBACK TO SAVEPOINT security_detection');
      await manager.query('RELEASE SAVEPOINT security_detection');
      this.logger.error(`[SECURITY_DETECTION_FAILED] code=${securityErrorCode(error)}`);
    }
  }

  private async detect(
    manager: EntityManager,
    groups: Group[],
    applicationId: string | null,
    at: Date
  ): Promise<void> {
    const configured = this.configService.get<string>('SECURITY_EPISODE_COOLDOWN_SECONDS');
    const cooldown = configured === undefined ? 120 : Number(configured);
    if (!Number.isInteger(cooldown) || cooldown < 120) {
      throw new Error('SECURITY_EPISODE_COOLDOWN_SECONDS must be an integer of at least 120');
    }
    const threshold = Number(this.configService.get<string>('SECURITY_BRUTE_FORCE_THRESHOLD') ?? 5);
    const windowSeconds = Number(
      this.configService.get<string>('SECURITY_BRUTE_FORCE_WINDOW_SECONDS') ?? 120
    );
    if (
      !Number.isInteger(threshold) ||
      threshold < 2 ||
      threshold > 2_147_483_647 ||
      !Number.isInteger(windowSeconds) ||
      windowSeconds < 1 ||
      windowSeconds > 3600
    ) {
      throw new Error('Invalid brute-force detection settings');
    }
    const windowStart = new Date(at.getTime() - windowSeconds * 1000);
    const episodeStart = new Date(at.getTime() - cooldown * 1000);

    for (const group of groups) {
      const column = group.kind === 'IP' ? 'ip' : 'lower(email)';
      const counts: Array<{ count: number; contextual_count: number }> = await manager.query(
        `SELECT count(*)::int AS count,
          count(*) FILTER (WHERE application_id = $3 AND application_attribution = 'DECLARED')::int
            AS contextual_count
         FROM (
           SELECT ip, email, application_id, application_attribution, attempted_at
           FROM security.login_attempts WHERE success = false
           UNION ALL
           SELECT ip, email, NULL::uuid AS application_id, NULL::varchar AS application_attribution,
                  attempted_at
           FROM security.unattributed_login_attempts WHERE success = false
         ) AS attempts
         WHERE ${column} = $1 AND attempted_at >= $2 AND attempted_at <= $4`,
        [group.value, windowStart, applicationId, at]
      );
      group.count = counts[0].count;
      group.contextualCount = counts[0].contextual_count;
      const state: Array<{ alert_id: string | null }> = await manager.query(
        `INSERT INTO security.security_detection_keys (kind, key_hash, last_failure_at)
         VALUES ($1,$2,$3)
         ON CONFLICT (kind, key_hash) DO UPDATE SET
           alert_id = CASE WHEN security.security_detection_keys.last_failure_at < $4
             THEN NULL ELSE security.security_detection_keys.alert_id END,
           last_failure_at = EXCLUDED.last_failure_at
         RETURNING alert_id`,
        [group.kind, group.hash, at, episodeStart]
      );
      group.alertId = state[0].alert_id;
    }

    const evidence = groups.flatMap((group): Evidence[] => {
      const items: Evidence[] = [];
      if (group.count >= threshold) {
        items.push({
          kind: group.kind,
          keyHash: group.hash,
          scope: 'GLOBAL',
          applicationId: null,
          count: group.count,
        });
      }
      if (applicationId && group.contextualCount >= threshold) {
        items.push({
          kind: group.kind,
          keyHash: group.hash,
          scope: 'DECLARED',
          applicationId,
          count: group.contextualCount,
        });
      }
      return items;
    });
    if (!evidence.length) return;

    const ids = [...new Set(groups.flatMap((group) => (group.alertId ? [group.alertId] : [])))];
    let alertId: string;
    let metadata: AlertMetadata;
    if (ids.length) {
      const alerts: Array<{ id: string; occurred_at: Date; metadata: AlertMetadata }> =
        await manager.query(
          `SELECT id, occurred_at, metadata FROM security.security_events
           WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
          [ids]
        );
      alerts.sort((a, b) => a.occurred_at.getTime() - b.occurred_at.getTime());
      alertId = alerts[0].id;
      metadata = alerts[0].metadata;
      for (const other of alerts.slice(1)) {
        if (!metadata.relatedAlertIds.includes(other.id)) metadata.relatedAlertIds.push(other.id);
        for (const item of other.metadata.evidence) this.mergeEvidence(metadata.evidence, item);
        if (!other.metadata.relatedAlertIds.includes(alertId)) {
          other.metadata.relatedAlertIds.push(alertId);
          await manager.query(
            'UPDATE security.security_events SET metadata = $2::jsonb WHERE id = $1',
            [other.id, JSON.stringify(other.metadata)]
          );
        }
      }
    } else {
      metadata = { windowSeconds, evidence: [], relatedAlertIds: [] };
      const inserted: Array<{ id: string }> = await manager.query(
        `INSERT INTO security.security_events
          (action, severity, application_attribution, occurred_at, metadata)
         VALUES ('BRUTE_FORCE_SUSPECTED', 'CRITICAL', 'UNKNOWN', $1, $2::jsonb) RETURNING id`,
        [at, JSON.stringify(metadata)]
      );
      alertId = inserted[0].id;
    }

    for (const item of evidence) this.mergeEvidence(metadata.evidence, item);
    await manager.query('UPDATE security.security_events SET metadata = $2::jsonb WHERE id = $1', [
      alertId,
      JSON.stringify(metadata),
    ]);
    for (const group of groups) {
      await manager.query(
        'UPDATE security.security_detection_keys SET alert_id = $3 WHERE kind = $1 AND key_hash = $2',
        [group.kind, group.hash, alertId]
      );
    }
  }

  private mergeEvidence(items: Evidence[], next: Evidence): void {
    const existing = items.find(
      (item) =>
        item.kind === next.kind &&
        item.keyHash === next.keyHash &&
        item.scope === next.scope &&
        item.applicationId === next.applicationId
    );
    if (existing) existing.count = Math.max(existing.count, next.count);
    else items.push(next);
  }
}
