import { ExecutionContext, Injectable, Logger, UnauthorizedException } from '@nestjs/common';

import { AuthGuard } from '@nestjs/passport';

import { RequestContextService } from '../../../common/context/request-context.service';
import { IAM_APPLICATION_ID } from '../../../common/constants/iam-application.constant';

import { AuthUser } from '../interfaces/auth-user.interface';
import { SecurityEventsService } from '../../../common/services/security-events.service';
import { SessionRejectedException } from '../session-rejected.exception';
import { Request } from 'express';
import { ClientIpService } from '../../../common/services/client-ip.service';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  private readonly logger = new Logger(JwtAuthGuard.name);

  constructor(
    private readonly requestContextService: RequestContextService,
    private readonly securityEvents: SecurityEventsService,
    private readonly clientIpService: ClientIpService
  ) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    let result: boolean;
    try {
      result = (await super.canActivate(context)) as boolean;
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        const request = context
          .switchToHttp()
          .getRequest<Request & { authInfo?: { name?: string; message?: string } }>();
        let action = 'JWT_INVALID';
        if (error instanceof SessionRejectedException) action = error.reason;
        else if (request.authInfo?.name === 'TokenExpiredError') action = 'JWT_EXPIRED';
        else if (request.authInfo?.name === 'JsonWebTokenError') {
          if (request.authInfo.message === 'invalid signature') action = 'JWT_INVALID_SIGNATURE';
          else if (
            request.authInfo.message === 'jwt malformed' ||
            request.authInfo.message === 'invalid token'
          ) {
            action = 'JWT_MALFORMED';
          }
        }
        const route: unknown = request.route;
        try {
          await this.securityEvents.recordUnknown({
            action,
            ip: this.clientIpService.resolve(request),
            metadata: {
              method: request.method,
              route:
                typeof route === 'object' &&
                route !== null &&
                'path' in route &&
                typeof route.path === 'string'
                  ? route.path
                  : '<unknown>',
            },
          });
        } catch {
          this.logger.error(`[SECURITY_EVENT_RECORD_FAILED] action=${action} code=UNAVAILABLE`);
        }
      }
      throw error;
    }

    const request = context.switchToHttp().getRequest<{
      user?: AuthUser;
    }>();

    const user = request.user;

    if (user) {
      this.requestContextService.setUserId(user.id);

      this.requestContextService.setModuleName('AUTH');

      this.requestContextService.setApplicationId(IAM_APPLICATION_ID);
    }

    return result;
  }
}
