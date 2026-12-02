import { InjectDataSource } from '@nestjs/typeorm';
import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';

interface TreeRevisionRow {
  global_revision: string;
  user_revision: string;
  snapshot_global_revision: string | null;
  snapshot_user_revision: string | null;
  payload: unknown;
}

export interface TreeSnapshotResult<T> {
  payload: T;
  cacheHit: boolean;
}

@Injectable()
export class TreeSnapshotService {
  private readonly logger = new Logger(TreeSnapshotService.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async getOrBuild<T>(
    userId: string,
    isValidPayload: (payload: unknown) => payload is T,
    buildLive: () => Promise<T>
  ): Promise<TreeSnapshotResult<T>> {
    let revision: { global: string; user: string };

    try {
      const rows = await this.dataSource.query<TreeRevisionRow[]>(
        `
          SELECT
            global_state.revision::text AS global_revision,
            COALESCE(user_state.revision, 0)::text AS user_revision,
            snapshot.global_revision::text AS snapshot_global_revision,
            snapshot.user_revision::text AS snapshot_user_revision,
            snapshot.payload
          FROM security.permission_tree_cache_state global_state
          LEFT JOIN security.permission_tree_user_state user_state
            ON user_state.user_id = $1
          LEFT JOIN security.permission_tree_snapshots snapshot
            ON snapshot.user_id = $1
          WHERE global_state.singleton_id = 1
        `,
        [userId]
      );

      const state = rows[0];
      if (!state) {
        throw new Error('Permission tree cache revision state is missing');
      }

      revision = {
        global: state.global_revision,
        user: state.user_revision,
      };

      if (
        state.snapshot_global_revision === revision.global &&
        state.snapshot_user_revision === revision.user &&
        isValidPayload(state.payload)
      ) {
        this.logger.debug(`Tree snapshot hit for user ${userId}`);
        return { payload: state.payload, cacheHit: true };
      }
    } catch (error) {
      this.logger.warn(
        `Tree snapshot read failed for user ${userId}; building live: ${this.errorMessage(error)}`
      );
      return { payload: await buildLive(), cacheHit: false };
    }

    const payload = await buildLive();

    try {
      await this.dataSource.query(
        `
          WITH current_revision AS (
            SELECT
              global_state.revision AS global_revision,
              COALESCE(user_state.revision, 0) AS user_revision
            FROM security.permission_tree_cache_state global_state
            LEFT JOIN security.permission_tree_user_state user_state
              ON user_state.user_id = $1
            WHERE global_state.singleton_id = 1
          )
          INSERT INTO security.permission_tree_snapshots (
            user_id,
            global_revision,
            user_revision,
            payload,
            generated_at
          )
          SELECT $1, current_revision.global_revision, current_revision.user_revision,
                 $4::jsonb, now()
          FROM current_revision
          WHERE current_revision.global_revision = $2::bigint
            AND current_revision.user_revision = $3::bigint
          ON CONFLICT (user_id) DO UPDATE
          SET global_revision = EXCLUDED.global_revision,
              user_revision = EXCLUDED.user_revision,
              payload = EXCLUDED.payload,
              generated_at = EXCLUDED.generated_at
          WHERE security.permission_tree_snapshots.global_revision <= EXCLUDED.global_revision
            AND security.permission_tree_snapshots.user_revision <= EXCLUDED.user_revision
        `,
        [userId, revision.global, revision.user, JSON.stringify(payload)]
      );
      this.logger.debug(`Tree snapshot refreshed for user ${userId}`);
    } catch (error) {
      this.logger.error(
        `Tree snapshot write failed for user ${userId}; returning live result: ${this.errorMessage(error)}`
      );
    }

    return { payload, cacheHit: false };
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'Unknown database error';
  }
}
