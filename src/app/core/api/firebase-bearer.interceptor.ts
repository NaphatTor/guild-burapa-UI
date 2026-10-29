import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, defer, switchMap, throwError } from 'rxjs';
import { API_BASE_URL, isApiUrl } from './api-config';
import { toApiError } from './api-error';
import { ApiTokenService } from './api-token.service';
import { BACKEND_HTTP_POLICY, backendHttpPolicy } from './backend-http-policy';

/**
 * แนบ Authorization: Bearer <Firebase ID token> เฉพาะ request ที่ไปยัง API ของเรา แล้วใช้ timeout/retry policy
 * และแปลง error เป็น ApiError ส่วน URL อื่นปล่อยผ่านโดยไม่แนบ token
 */
export const firebaseBearerInterceptor: HttpInterceptorFn = (request, next) => {
  if (!isApiUrl(request.url, inject(API_BASE_URL))) return next(request);
  const tokens = inject(ApiTokenService);
  const policy = inject(BACKEND_HTTP_POLICY);
  return defer(() => tokens.getToken()).pipe(
    switchMap((token) => next(request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }))),
    backendHttpPolicy(request.method, policy),
    catchError((error: unknown) => throwError(() => toApiError(error)))
  );
};
