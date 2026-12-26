import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { normalizeClientIp } from './security-events.service';

@Injectable()
export class ClientIpService {
  private readonly logger = new Logger(ClientIpService.name);
  private readonly source: 'direct' | 'vercel';

  constructor(config: ConfigService) {
    const source = config.get<string>('CLIENT_IP_SOURCE') ?? 'direct';
    if (source !== 'direct' && source !== 'vercel') {
      throw new Error('CLIENT_IP_SOURCE must be direct or vercel');
    }
    if (source === 'vercel' && config.get<string>('VERCEL') !== '1') {
      throw new Error('CLIENT_IP_SOURCE=vercel requires VERCEL=1');
    }
    this.source = source;
  }

  resolve(request: Request): string | null {
    if (this.source === 'direct') {
      return normalizeClientIp(request.socket?.remoteAddress);
    }

    const header = request.headers['x-forwarded-for'];
    const ip = typeof header === 'string' ? normalizeClientIp(header) : null;
    if (!ip) this.logger.warn('[CLIENT_IP_UNAVAILABLE] source=vercel');
    return ip;
  }
}
