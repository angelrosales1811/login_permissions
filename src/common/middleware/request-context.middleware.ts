import { Injectable, NestMiddleware } from '@nestjs/common';

import { NextFunction, Request, Response } from 'express';

import { RequestContextService } from '../context/request-context.service';
import { normalizeClientIp } from '../services/security-events.service';

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  constructor(private readonly requestContextService: RequestContextService) {}

  use(request: Request, response: Response, next: NextFunction): void {
    this.requestContextService.run(() => {
      this.requestContextService.clear();

      this.requestContextService.setIp(
        normalizeClientIp(request.ip ?? request.socket.remoteAddress)
      );

      next();
    });
  }
}
