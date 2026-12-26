import { UnauthorizedException } from '@nestjs/common';

export class SessionRejectedException extends UnauthorizedException {
  constructor(readonly reason: 'SESSION_NOT_FOUND' | 'SESSION_INACTIVE' | 'SESSION_USER_MISMATCH') {
    super('Sesión inválida');
  }
}
