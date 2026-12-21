import { Observable, catchError, defer, map, of, startWith } from 'rxjs';
import { ApiError, toApiError } from './api-error';

export type ApiRequestState<T> =
  { status: 'idle' } | { status: 'loading' } | { status: 'success'; data: T } | { status: 'error'; error: ApiError };

/** ห่อ request เป็นสถานะ loading, success, error เพื่อให้หน้าจอแสดงผลง่าย ๆ โดยไม่ต้องดัก error เอง */
// Use inside switchMap when the selected member/search changes; cancelled requests cannot publish stale state.
export function apiRequestState<T>(request: Observable<T>): Observable<ApiRequestState<T>> {
  return defer(() =>
    request.pipe(
      map((data): ApiRequestState<T> => ({ status: 'success', data })),
      catchError((error: unknown) => {
        const apiError = toApiError(error);
        console.debug('API request state changed to error', apiError.code, apiError.status);
        return of<ApiRequestState<T>>({ status: 'error', error: apiError });
      }),
      startWith<ApiRequestState<T>>({ status: 'loading' }),
    ),
  );
}
