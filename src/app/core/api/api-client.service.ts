import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, defer } from 'rxjs';
import { API_BASE_URL, apiBaseUrl } from './api-url-config';

@Injectable({ providedIn: 'root' })
export class ApiClient {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);

  /** GET ไปยัง API กลาง ใช้ defer เพื่อให้อ่าน base URL ตอน subscribe และ error ตั้งค่าผิดถูกโยนผ่าน Observable */
  get<T>(path: string): Observable<T> {
    return defer(() => this.http.get<T>(`${apiBaseUrl(this.base)}${path}`));
  }
  /** POST พร้อม body ไปยัง API กลาง (ไม่ retry เพราะเป็นการเขียนข้อมูล) */
  post<T>(path: string, body: unknown): Observable<T> {
    return defer(() => this.http.post<T>(`${apiBaseUrl(this.base)}${path}`, body));
  }
  /** PUT แทนที่ทั้งชุดข้อมูล เช่น บันทึกคลังเมล็ดพันธุ์ทั้งรายการ */
  put<T>(path: string, body: unknown): Observable<T> {
    return defer(() => this.http.put<T>(`${apiBaseUrl(this.base)}${path}`, body));
  }
  /** PATCH แก้เฉพาะบางฟิลด์ของทรัพยากร */
  patch<T>(path: string, body: unknown): Observable<T> {
    return defer(() => this.http.patch<T>(`${apiBaseUrl(this.base)}${path}`, body));
  }
}
