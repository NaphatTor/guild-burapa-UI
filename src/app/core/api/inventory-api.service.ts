import { Injectable, inject } from '@angular/core';
import { ApiClient } from './api-client.service';
import type { InventoryRow } from './api.models';

@Injectable({ providedIn: 'root' })
export class InventoryApiService {
  private readonly api = inject(ApiClient);
  list() { return this.api.get<InventoryRow[]>('/inventory'); }
}
