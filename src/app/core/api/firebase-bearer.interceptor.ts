import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, defer, switchMap, throwError } from 'rxjs';
import { API_BASE_URL, isApiUrl } from './api-url-config';
import { toApiError } from './api-error';
import { ApiTokenService } from './api-token.service';
import { ApiAuthRejectionEvents } from './api-auth-rejection-events';
import { BACKEND_HTTP_POLICY, backendHttpPolicy } from './api-retry-and-timeout-policy';

/**
 * แนบ Authorization: Bearer <Firebase ID token> เฉพาะ request ที่ไปยัง API ของเรา แล้วใช้ timeout/retry policy
 * และแปลง error เป็น ApiError ส่วน URL อื่นปล่อยผ่านโดยไม่แนบ token
 */
export const firebaseBearerInterceptor: HttpInterceptorFn = (request, next) => {
  if (!isApiUrl(request.url, inject(API_BASE_URL))) return next(request);
  const tokens = inject(ApiTokenService);
  const policy = inject(BACKEND_HTTP_POLICY);
  const unauthorized = inject(ApiAuthRejectionEvents);
  return defer(() => tokens.getToken()).pipe(
    switchMap((token) => next(request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }))),
    backendHttpPolicy(request.method, policy),
    catchError((error: unknown) => {
      const apiError = toApiError(error);
      console.warn('API request failed', apiError.code, apiError.status);
      // 401 (token rejected) or 403 (deactivated or role changed): let AuthService re-check the session.
      // It ignores this while it is already checking /auth/me and throttles it to once per 30 s.
      if (apiError.status === 401 || apiError.status === 403) unauthorized.notify();
      return throwError(() => apiError);
    }),
  );
};
