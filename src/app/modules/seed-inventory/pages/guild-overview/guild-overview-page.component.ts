import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { Subject, Subscription, debounceTime, distinctUntilChanged, forkJoin } from 'rxjs';
import { InventoryApiService } from '../../../../core/api/inventory-api.service';
import { MemberApiService } from '../../../../core/api/member-api.service';
import { FlowerApiService } from '../../../../core/api/flower-api.service';
import { toApiError } from '../../../../core/api/api-error';
import { InventoryRow } from '../../../../core/api/api.models';
import { AuthService } from '../../../../core/auth/auth.service';

@Component({
  standalone: false,
  selector: 'app-guild-overview-page',
  templateUrl: './guild-overview-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./guild-overview-page.component.scss'],
})
export class GuildOverviewPageComponent implements OnInit, OnDestroy {
  /** Which half of the overview is shown. The flower view and its loading are unchanged. */
  view: 'flowers' | 'members' = 'flowers';
  query = '';
  inventory: InventoryRow[] = [];
  expandedFlower = '';
  activeCount = 0;
  masterCount = 0;
  loading = false;
  loaded = false;
  errorMessage = '';
  private uid: string | null = null;
  private appliedQuery = '';
  private flowerNames = new Map<string, string>();
  private readonly queryChanges = new Subject<string>();
  private readonly subscriptions = new Subscription();
  private request = new Subscription();

  constructor(private readonly inventoryApi: InventoryApiService,
    private readonly memberApi: MemberApiService, private readonly flowerApi: FlowerApiService,
    private readonly auth: AuthService, private readonly changeDetector: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.subscriptions.add(this.queryChanges.pipe(debounceTime(250), distinctUntilChanged()).subscribe((query) => {
      this.appliedQuery = this.normalize(query);
      this.changeDetector.markForCheck();
    }));
    this.subscriptions.add(this.auth.state$.subscribe((state) => {
      // A token refresh for the same account need not reload or flash the overview.
      if (state.status === 'loadingProfile' && state.uid === this.uid) return;
      const uid = state.status === 'authenticated' && state.profile?.active ? state.uid : null;
      if (uid === this.uid) return;
      this.request.unsubscribe();
      this.uid = uid;
      this.resetData();
      this.query = ''; this.appliedQuery = ''; this.queryChanges.next('');
      if (uid) this.refresh();
      this.changeDetector.markForCheck();
    }));
  }

  ngOnDestroy(): void {
    this.request.unsubscribe(); this.subscriptions.unsubscribe(); this.queryChanges.complete();
  }

  get ownedCount(): number { return this.inventory.filter((row) => row.owners.length > 0).length; }

  get rows(): InventoryRow[] {
    if (!this.loaded) return [];
    return this.inventory.filter((row) => (this.flowerNames.get(row.flowerId) ?? this.normalize(row.name)).includes(this.appliedQuery));
  }

  ownerName(ownerIndex: number, row: InventoryRow): string {
    const owner = row.owners[ownerIndex];
    return owner.nickname ? `${owner.gameName} (${owner.nickname})` : owner.gameName;
  }
  /** Share of active members who own the flower, 0-100, for the popularity bar. */
  popularity(row: InventoryRow): number {
    return this.activeCount ? Math.min(100, Math.round((row.owners.length / this.activeCount) * 100)) : 0;
  }
  toggle(flowerId: string): void { this.expandedFlower = this.expandedFlower === flowerId ? '' : flowerId; }
  onQueryChange(query: string): void { this.query = query; this.queryChanges.next(query); }

  refresh(): void {
    if (!this.uid) return;
    this.request.unsubscribe();
    this.resetData();
    this.loading = true;
    // Commit a complete result only. A failed read must not look like "no owners".
    this.request = forkJoin({ inventory: this.inventoryApi.list(), members: this.memberApi.list(), flowers: this.flowerApi.list() }).subscribe({
      next: ({ inventory, members, flowers }) => {
        this.inventory = inventory;
        this.activeCount = members.filter((member) => member.active).length;
        this.masterCount = flowers.filter((flower) => flower.active).length;
        this.flowerNames = new Map(flowers.map((flower) => [flower.flowerId, this.normalize(flower.name)]));
        this.appliedQuery = this.normalize(this.query);
        this.loading = false; this.loaded = true;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        this.loading = false;
        this.errorMessage = toApiError(error).message;
        this.changeDetector.markForCheck();
      }
    });
  }

  private resetData(): void {
    this.inventory = []; this.flowerNames.clear(); this.activeCount = 0; this.masterCount = 0;
    this.loading = false; this.loaded = false; this.errorMessage = ''; this.expandedFlower = '';
  }
  private normalize(value: string): string { return value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase(); }
}
