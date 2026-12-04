import { HttpErrorResponse } from '@angular/common/http';
import { TimeoutError } from 'rxjs';
import type { BackendErrorCode } from './api.models';

export type ApiErrorCode = BackendErrorCode | 'NETWORK_ERROR' | 'TIMEOUT' | 'BACKEND_NOT_CONFIGURED' | 'UNKNOWN_ERROR';

const messages: Record<ApiErrorCode, string> = {
  AUTHENTICATION_REQUIRED: 'กรุณาเข้าสู่ระบบอีกครั้ง',
  ACCESS_DENIED: 'บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้',
  INVALID_REQUEST: 'ข้อมูลที่ส่งไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง',
  NOT_FOUND: 'ไม่พบข้อมูลที่ต้องการ',
  CONFLICT: 'ข้อมูลซ้ำหรือถูกเปลี่ยนแปลงแล้ว กรุณาโหลดข้อมูลล่าสุด',
  DATA_UNAVAILABLE: 'ระบบข้อมูลไม่พร้อมใช้งาน กรุณาลองใหม่ภายหลัง',
  NETWORK_ERROR: 'เชื่อมต่อระบบกลางไม่ได้ กรุณาตรวจสอบการเชื่อมต่อ',
  TIMEOUT: 'ระบบใช้เวลาตอบกลับนานเกินไป กรุณาตรวจสอบข้อมูลล่าสุดก่อนทำรายการซ้ำ',
  BACKEND_NOT_CONFIGURED: 'ยังไม่ได้ตั้งค่าที่อยู่ระบบกลาง',
  UNKNOWN_ERROR: 'ทำรายการไม่สำเร็จ กรุณาลองใหม่ภายหลัง',
};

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
  /** สร้าง error จาก code โดยใช้ข้อความไทยที่ตั้งไว้ใน messages (เก็บเฉพาะ code กับ status ไม่เก็บ body หรือ token) */
  constructor(
    readonly code: ApiErrorCode,
    readonly status: number = 0,
  ) {
    super(messages[code]);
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
