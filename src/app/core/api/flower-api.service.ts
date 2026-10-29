import { Injectable, inject } from '@angular/core';
import { ApiClient } from './api-client.service';
import type { CreateFlowerRequest, FlowerSummary } from './api.models';

@Injectable({ providedIn: 'root' })
export class FlowerApiService {
  private readonly api = inject(ApiClient);
  /** ดึงรายชื่อดอกไม้ทั้งหมดที่ใช้งานอยู่ */
  list() { return this.api.get<FlowerSummary[]>('/flowers'); }
  /** เพิ่มชื่อดอกไม้ใหม่ เซิร์ฟเวอร์เป็นคนตัดสินว่าชื่อซ้ำหรือไม่ (normalizedName) */
  create(request: CreateFlowerRequest) { return this.api.post<FlowerSummary>('/flowers', request); }
}
