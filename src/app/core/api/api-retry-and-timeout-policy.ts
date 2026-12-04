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
  readTimeoutMs: 30_000,
  writeTimeoutMs: 25_000,
  readRetries: 2,
  retryDelayMs: 1_000,
});
export const BACKEND_HTTP_POLICY = new InjectionToken<Readonly<BackendHttpPolicy>>('BACKEND_HTTP_POLICY', {
  providedIn: 'root',
  factory: () => DEFAULT_BACKEND_HTTP_POLICY,
});

/** true เมื่อ error น่าจะชั่วคราว (timeout, เครือข่าย, 502/503/504) จึงควรลองใหม่ได้ เช่น ตอนเซิร์ฟเวอร์ฟรีกำลังตื่น */
export function transientBackendError(error: unknown): boolean {
  if (error instanceof TimeoutError) return true;
  if (error instanceof ApiError)
    return error.code === 'NETWORK_ERROR' || error.code === 'TIMEOUT' || [502, 503, 504].includes(error.status);
  return error instanceof HttpErrorResponse && [0, 502, 503, 504].includes(error.status);
}

/**
 * ใส่ timeout ให้ทุก request และ retry เฉพาะ GET/HEAD ที่ error ชั่วคราว (หน่วงเพิ่มขึ้นทีละรอบ)
 * request ที่เขียนข้อมูลไม่ถูก retry เพื่อกันบันทึกซ้ำ
 */
// Apply only inside the interceptor's exact backend URL boundary. Mutation requests are never retried.
export function backendHttpPolicy<T>(method: string, policy: Readonly<BackendHttpPolicy>): MonoTypeOperatorFunction<T> {
  const read = method === 'GET' || method === 'HEAD';
  return (source) => {
    const bounded = source.pipe(timeout(read ? policy.readTimeoutMs : policy.writeTimeoutMs));
    return read
      ? bounded.pipe(
          retry({
            count: policy.readRetries,
            delay: (error: unknown, attempt) =>
              transientBackendError(error) ? timer(policy.retryDelayMs * attempt) : throwError(() => error),
          }),
        )
      : bounded;
  };
}
