import { InjectionToken } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { MonoTypeOperatorFunction, TimeoutError, retry, throwError, timeout, timer } from 'rxjs';
import { ApiError } from './api-error';

export interface BackendHttpPolicy {
  readTimeoutMs: number;
  writeTimeoutMs: number;
  readRetries: number;
  retryDelayMs: number;
}

export const DEFAULT_BACKEND_HTTP_POLICY: Readonly<BackendHttpPolicy> = Object.freeze({
  readTimeoutMs: 30_000, writeTimeoutMs: 10_000, readRetries: 2, retryDelayMs: 1_000
});
export const BACKEND_HTTP_POLICY = new InjectionToken<Readonly<BackendHttpPolicy>>('BACKEND_HTTP_POLICY', {
  providedIn: 'root', factory: () => DEFAULT_BACKEND_HTTP_POLICY
});

export function transientBackendError(error: unknown): boolean {
  if (error instanceof TimeoutError) return true;
  if (error instanceof ApiError) return error.code === 'NETWORK_ERROR' || error.code === 'TIMEOUT'
    || [502, 503, 504].includes(error.status);
  return error instanceof HttpErrorResponse && [0, 502, 503, 504].includes(error.status);
}

// Apply only inside the interceptor's exact backend URL boundary. Mutation requests are never retried.
export function backendHttpPolicy<T>(method: string, policy: Readonly<BackendHttpPolicy>): MonoTypeOperatorFunction<T> {
  const read = method === 'GET' || method === 'HEAD';
  return (source) => {
    const bounded = source.pipe(timeout(read ? policy.readTimeoutMs : policy.writeTimeoutMs));
    return read ? bounded.pipe(retry({ count: policy.readRetries, delay: (error: unknown, attempt) =>
      transientBackendError(error) ? timer(policy.retryDelayMs * attempt) : throwError(() => error)
    })) : bounded;
  };
}
