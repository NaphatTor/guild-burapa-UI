import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, defer, switchMap, throwError, timeout } from 'rxjs';
import { API_BASE_URL, isApiUrl } from './api-config';
import { toApiError } from './api-error';
import { ApiTokenService } from './api-token.service';

export const firebaseBearerInterceptor: HttpInterceptorFn = (request, next) => {
  if (!isApiUrl(request.url, inject(API_BASE_URL))) return next(request);
  const tokens = inject(ApiTokenService);
  return defer(() => tokens.getToken()).pipe(
    switchMap((token) => next(request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }))),
    timeout(10000),
    // No automatic retry: account creation or a timed-out transaction may already have committed.
    catchError((error: unknown) => throwError(() => toApiError(error)))
  );
};
