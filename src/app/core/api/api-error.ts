import { HttpErrorResponse } from '@angular/common/http';
import { TimeoutError } from 'rxjs';
import { translate } from '../i18n/translate';
import type { BackendErrorCode } from './api.models';

export type ApiErrorCode = BackendErrorCode | 'NETWORK_ERROR' | 'TIMEOUT' | 'BACKEND_NOT_CONFIGURED' | 'UNKNOWN_ERROR';

const backendCodes = new Set<BackendErrorCode>([
  'AUTHENTICATION_REQUIRED',
  'ACCESS_DENIED',
  'INVALID_REQUEST',
  'NOT_FOUND',
  'CONFLICT',
  'DATA_UNAVAILABLE',
]);

// Keep only safe metadata; do not retain response bodies, URLs, tokens or request payloads.
export class ApiError extends Error {
  /** สร้าง error จาก code แล้วใช้ข้อความใน bundle โดยเก็บเฉพาะ code กับ status */
  constructor(
    readonly code: ApiErrorCode,
    readonly status: number = 0,
  ) {
    super(translate(`apiError.${code}`));
    this.name = 'ApiError';
  }
}

/** แปลง error ทุกชนิด (timeout, HTTP, ApiError, อื่น ๆ) เป็น ApiError เดียว ใช้ code จาก body ของ backend ก่อน แล้วค่อยเดาจาก HTTP status */
export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof TimeoutError) return new ApiError('TIMEOUT');
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) return new ApiError('NETWORK_ERROR');
    const body: unknown = error.error;
    if (body && typeof body === 'object' && 'error' in body) {
      const detail: unknown = body.error;
      if (
        detail &&
        typeof detail === 'object' &&
        'code' in detail &&
        typeof detail.code === 'string' &&
        backendCodes.has(detail.code as BackendErrorCode)
      ) {
        return new ApiError(detail.code as BackendErrorCode, error.status);
      }
    }
    const fallback: Partial<Record<number, BackendErrorCode>> = {
      400: 'INVALID_REQUEST',
      401: 'AUTHENTICATION_REQUIRED',
      403: 'ACCESS_DENIED',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      503: 'DATA_UNAVAILABLE',
    };
    return new ApiError(fallback[error.status] ?? 'UNKNOWN_ERROR', error.status);
  }
  return new ApiError('UNKNOWN_ERROR');
}
