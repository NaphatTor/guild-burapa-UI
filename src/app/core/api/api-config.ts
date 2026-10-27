import { InjectionToken } from '@angular/core';
import { environment } from '../../../environments/environment';
import { ApiError } from './api-error';

export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root', factory: () => environment.apiBaseUrl
});

export function apiBaseUrl(configured: string): string {
  try {
    if (configured.includes('REPLACE_WITH_')) throw new Error();
    const url = new URL(configured);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error();
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    throw new ApiError('BACKEND_NOT_CONFIGURED');
  }
}

export function isApiUrl(requestUrl: string, configured: string): boolean {
  try {
    const base = new URL(apiBaseUrl(configured));
    const request = new URL(requestUrl);
    return !request.username && !request.password && request.origin === base.origin
      && (request.pathname === base.pathname || request.pathname.startsWith(`${base.pathname}/`));
  } catch {
    return false;
  }
}

export function apiSegment(id: string): string {
  if (!id || id === '.' || id === '..' || id.includes('/')) throw new ApiError('INVALID_REQUEST', 400);
  return encodeURIComponent(id);
}
