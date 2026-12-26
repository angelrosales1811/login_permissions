import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { BlockList, isIP } from 'node:net';
import { normalizeClientIp } from './security-events.service';

const unavailableAddresses = new BlockList();
unavailableAddresses.addSubnet('127.0.0.0', 8, 'ipv4');
unavailableAddresses.addAddress('0.0.0.0', 'ipv4');
unavailableAddresses.addAddress('::1', 'ipv6');
unavailableAddresses.addAddress('::', 'ipv6');
const unspecifiedAddresses = new BlockList();
unspecifiedAddresses.addAddress('0.0.0.0', 'ipv4');
unspecifiedAddresses.addAddress('::', 'ipv6');

@Injectable()
export class ClientIpService {
  private readonly logger = new Logger(ClientIpService.name);
  private readonly source: 'direct' | 'vercel';
  private readonly lastWarnings = new Map<string, number>();

  constructor(config: ConfigService) {
    const source = config.get<string>('CLIENT_IP_SOURCE') ?? 'direct';
    if (source !== 'direct' && source !== 'vercel') {
      throw new Error('CLIENT_IP_SOURCE must be direct or vercel');
    }
    if (source === 'vercel' && config.get<string>('VERCEL') !== '1') {
      throw new Error('CLIENT_IP_SOURCE=vercel requires VERCEL=1');
    }
    this.source = source;
    this.logger.log(`[CLIENT_IP_CONFIG] source=${source}`);
    if (source === 'direct' && config.get<string>('VERCEL') === '1') {
      this.logger.warn('[CLIENT_IP_CONFIG_WARNING] source=direct environment=vercel');
    }
  }

  resolve(request: Request): string | null {
    if (this.source === 'direct') {
      const ip = normalizeClientIp(request.socket?.remoteAddress);
      if (!ip || unspecifiedAddresses.check(ip, isIP(ip) === 4 ? 'ipv4' : 'ipv6')) {
        this.warn('[CLIENT_IP_UNAVAILABLE] source=direct');
        return null;
      }
      return ip;
    }

    const vercelHeader = request.headers['x-vercel-forwarded-for'];
    const headerName = vercelHeader === undefined ? 'x-forwarded-for' : 'x-vercel-forwarded-for';
    const header = request.headers[headerName];
    const ip = typeof header === 'string' ? normalizeClientIp(header) : null;
    const unavailable = ip && unavailableAddresses.check(ip, isIP(ip) === 4 ? 'ipv4' : 'ipv6');
    if (!ip || unavailable) {
      this.warn(`[CLIENT_IP_UNAVAILABLE] source=vercel header=${headerName}`);
      return null;
    }
    if (headerName === 'x-vercel-forwarded-for') {
      const forwarded = request.headers['x-forwarded-for'];
      const otherIp = typeof forwarded === 'string' ? normalizeClientIp(forwarded) : null;
      if (otherIp && otherIp !== ip) {
        this.warn('[CLIENT_IP_HEADER_MISMATCH] source=vercel');
      }
    }
    return ip;
  }

  private warn(message: string): void {
    const now = Date.now();
    const previous = this.lastWarnings.get(message);
    if (previous !== undefined && now >= previous && now - previous < 60_000) return;
    this.lastWarnings.set(message, now);
    this.logger.warn(message);
  }
}
