import { Injectable, inject } from '@angular/core';
import { ApiClient } from './api-client.service';
import { apiSegment } from './api-config';
import type { MemberSummary, SaveSeedsRequest, SeedInventory } from './api.models';

@Injectable({ providedIn: 'root' })
export class MemberApiService {
  private readonly api = inject(ApiClient);
  /** ดึงรายชื่อสมาชิกที่ active ทั้งหมด (API ไม่กรองตาม role หน้าที่เรียกต้องกรองเองถ้าต้องการให้ MEMBER เห็นเฉพาะสมาชิกที่ผูกกับบัญชี) */
  list() {
    return this.api.get<MemberSummary[]>('/members');
  }
  /** ดึงรายการเมล็ดพันธุ์ของสมาชิกหนึ่งคนพร้อม seedVersion ใช้ตรวจ conflict ตอนบันทึก */
  getSeeds(memberId: string) {
    return this.api.get<SeedInventory>(`/members/${apiSegment(memberId)}/seeds`);
  }
  /** บันทึกรายการเมล็ดพันธุ์ทั้งชุดโดยส่ง expectedVersion ถ้าเวอร์ชันไม่ตรงเซิร์ฟเวอร์ตอบ CONFLICT */
  saveSeeds(memberId: string, request: SaveSeedsRequest) {
    return this.api.put<SeedInventory>(`/members/${apiSegment(memberId)}/seeds`, request);
  }
}
