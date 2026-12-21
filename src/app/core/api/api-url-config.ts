import { InjectionToken } from '@angular/core';
import { environment } from '../../../environments/environment';
import { ApiError } from './api-error';

export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: () => environment.apiBaseUrl,
});

/**
 * ตรวจและทำความสะอาด base URL ของ API: ต้องเป็น http(s) ไม่มี user/password/query/hash และไม่ใช่ค่า REPLACE_WITH_
 * ถ้าไม่ผ่านจะโยน BACKEND_NOT_CONFIGURED เพื่อไม่ให้ส่ง token ไปผิดที่
 */
export function apiBaseUrl(configured: string): string {
  try {
    if (configured.includes('REPLACE_WITH_')) throw new Error();
    const url = new URL(configured);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
      throw new Error();
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  } catch (error) {
    console.warn('Invalid API base URL configuration', error instanceof Error ? error.name : typeof error);
    throw new ApiError('BACKEND_NOT_CONFIGURED');
  }
}

/** true เมื่อ requestUrl อยู่ใน origin และ path ของ API เราเท่านั้น interceptor ใช้ตัดสินว่าจะแนบ Bearer token หรือไม่ */
export function isApiUrl(requestUrl: string, configured: string): boolean {
  try {
    const base = new URL(apiBaseUrl(configured));
    const request = new URL(requestUrl);
    return (
      !request.username &&
      !request.password &&
      request.origin === base.origin &&
      (request.pathname === base.pathname || request.pathname.startsWith(`${base.pathname}/`))
    );
  } catch (error) {
    console.debug('Could not parse request URL for API matching', error instanceof Error ? error.name : typeof error);
    return false;
  }
}

/** ทำให้ id ปลอดภัยสำหรับใส่ใน path: ปฏิเสธค่าว่าง . .. หรือมี / แล้ว encodeURIComponent */
export function apiSegment(id: string): string {
  if (!id || id === '.' || id === '..' || id.includes('/')) throw new ApiError('INVALID_REQUEST', 400);
  return encodeURIComponent(id);
}
