import { Injectable, inject } from '@angular/core';
import { ApiClient } from './api-client.service';
import type { CreateFlowerRequest, FlowerSummary } from './api.models';

@Injectable({ providedIn: 'root' })
export class FlowerApiService {
  private readonly api = inject(ApiClient);
  list() { return this.api.get<FlowerSummary[]>('/flowers'); }
  create(request: CreateFlowerRequest) { return this.api.post<FlowerSummary>('/flowers', request); }
}
