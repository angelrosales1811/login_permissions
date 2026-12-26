import { Injectable, NestMiddleware } from '@nestjs/common';

import { NextFunction, Request, Response } from 'express';

import { RequestContextService } from '../context/request-context.service';
import { ClientIpService } from '../services/client-ip.service';

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  constructor(
    private readonly requestContextService: RequestContextService,
    private readonly clientIpService: ClientIpService
  ) {}

  use(request: Request, response: Response, next: NextFunction): void {
    this.requestContextService.run(() => {
      this.requestContextService.clear();

      this.requestContextService.setIp(this.clientIpService.resolve(request));

      next();
    });
  }
}
