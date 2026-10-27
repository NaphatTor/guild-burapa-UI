import { Observable, catchError, defer, map, of, startWith } from 'rxjs';
import { ApiError, toApiError } from './api-error';

export type ApiRequestState<T> = { status: 'idle' } | { status: 'loading' }
  | { status: 'success'; data: T } | { status: 'error'; error: ApiError };

// Use inside switchMap when the selected member/search changes; cancelled requests cannot publish stale state.
export function apiRequestState<T>(request: Observable<T>): Observable<ApiRequestState<T>> {
  return defer(() => request.pipe(
    map((data): ApiRequestState<T> => ({ status: 'success', data })),
    catchError((error: unknown) => of<ApiRequestState<T>>({ status: 'error', error: toApiError(error) })),
    startWith<ApiRequestState<T>>({ status: 'loading' })
  ));
}
