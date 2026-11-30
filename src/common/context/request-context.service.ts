import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';

interface RequestContextState {
  userId: string | null;
  ip: string | null;
  applicationId: string | null;
  moduleName: string | null;
}

@Injectable()
export class RequestContextService {
  private readonly storage = new AsyncLocalStorage<RequestContextState>();
  private readonly defaultState: RequestContextState = {
    userId: null,
    ip: null,
    applicationId: null,
    moduleName: null,
  };

  run<T>(callback: () => T): T {
    return this.storage.run(
      { userId: null, ip: null, applicationId: null, moduleName: null },
      callback
    );
  }

  private get state(): RequestContextState {
    return this.storage.getStore() ?? this.defaultState;
  }

  setUserId(userId: string | null): void {
    this.state.userId = userId;
  }

  getUserId(): string | null {
    return this.state.userId;
  }

  setIp(ip: string | null): void {
    this.state.ip = ip;
  }

  getIp(): string | null {
    return this.state.ip;
  }

  setApplicationId(applicationId: string | null): void {
    this.state.applicationId = applicationId;
  }

  getApplicationId(): string | null {
    return this.state.applicationId;
  }

  setModuleName(moduleName: string | null): void {
    this.state.moduleName = moduleName;
  }

  getModuleName(): string | null {
    return this.state.moduleName;
  }

  clear(): void {
    const state = this.state;
    state.userId = null;
    state.ip = null;
    state.applicationId = null;
    state.moduleName = null;
  }
}
