import { Injectable, inject } from '@angular/core';
import { ApiClient } from './api-client.service';
import type { CreateFlowerRequest, FlowerSummary } from './api.models';

@Injectable({ providedIn: 'root' })
export class FlowerApiService {
  private readonly api = inject(ApiClient);
  /** ดึงรายชื่อดอกไม้ที่ใช้งานอยู่ หรือรวมที่ปิดใช้งานแล้วด้วย (includeInactive) เพื่อแสดงชื่อดอกไม้ที่สมาชิกถืออยู่ก่อนถูกปิด */
  list(includeInactive = false) {
    return this.api.get<FlowerSummary[]>(includeInactive ? '/flowers?includeInactive=true' : '/flowers');
  }
  /** เพิ่มชื่อดอกไม้ใหม่ เซิร์ฟเวอร์เป็นคนตัดสินว่าชื่อซ้ำหรือไม่ (normalizedName) */
  create(request: CreateFlowerRequest) {
    return this.api.post<FlowerSummary>('/flowers', request);
  }
}
