import { Injectable, inject } from '@angular/core';
import { ApiClient } from './api-client.service';
import type { GuildFlowerInventoryRow } from './api.models';

@Injectable({ providedIn: 'root' })
export class InventoryApiService {
  private readonly api = inject(ApiClient);
  /** ดึงภาพรวมดอกไม้ในกิลด์: ดอกไม้แต่ละชนิดและสมาชิกที่ถือเมล็ด */
  list() {
    return this.api.get<GuildFlowerInventoryRow[]>('/inventory');
  }
}
