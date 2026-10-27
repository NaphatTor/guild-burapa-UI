import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, defer } from 'rxjs';
import { API_BASE_URL, apiBaseUrl } from './api-config';

@Injectable({ providedIn: 'root' })
export class ApiClient {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);

  get<T>(path: string): Observable<T> { return defer(() => this.http.get<T>(`${apiBaseUrl(this.base)}${path}`)); }
  post<T>(path: string, body: unknown): Observable<T> { return defer(() => this.http.post<T>(`${apiBaseUrl(this.base)}${path}`, body)); }
  put<T>(path: string, body: unknown): Observable<T> { return defer(() => this.http.put<T>(`${apiBaseUrl(this.base)}${path}`, body)); }
  patch<T>(path: string, body: unknown): Observable<T> { return defer(() => this.http.patch<T>(`${apiBaseUrl(this.base)}${path}`, body)); }
}
