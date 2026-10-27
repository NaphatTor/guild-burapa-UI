import { Injectable, inject } from '@angular/core';
import { ApiClient } from './api-client.service';
import { apiSegment } from './api-config';
import type { MemberSummary, SaveSeedsRequest, SeedInventory } from './api.models';

@Injectable({ providedIn: 'root' })
export class MemberApiService {
  private readonly api = inject(ApiClient);
  list() { return this.api.get<MemberSummary[]>('/members'); }
  getSeeds(memberId: string) { return this.api.get<SeedInventory>(`/members/${apiSegment(memberId)}/seeds`); }
  saveSeeds(memberId: string, request: SaveSeedsRequest) {
    return this.api.put<SeedInventory>(`/members/${apiSegment(memberId)}/seeds`, request);
  }
}
