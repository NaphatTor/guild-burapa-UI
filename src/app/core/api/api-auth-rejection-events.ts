import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

/**
 * แจ้งว่า API ตอบ 401 หรือ 403 กลางการใช้งาน ให้ AuthService ตรวจโปรไฟล์ใหม่
 * ไม่มี dependency เพื่อไม่ให้เกิดวงจร DI (AuthService -> HttpClient -> interceptor)
 */
@Injectable({ providedIn: 'root' })
export class ApiAuthRejectionEvents {
  private readonly events = new Subject<void>();
  readonly unauthorized$ = this.events.asObservable();

  /** เรียกจาก interceptor เมื่อคำขอไปยัง API ได้ 401 หรือ 403 */
  notify(): void {
    this.events.next();
  }
}
