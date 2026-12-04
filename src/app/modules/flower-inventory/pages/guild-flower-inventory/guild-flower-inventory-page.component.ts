import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { Subject, Subscription, debounceTime, distinctUntilChanged, forkJoin } from 'rxjs';
import { InventoryApiService } from '../../../../core/api/inventory-api.service';
import { MemberApiService } from '../../../../core/api/member-api.service';
import { FlowerApiService } from '../../../../core/api/flower-api.service';
import { toApiError } from '../../../../core/api/api-error';
import { GuildFlowerInventoryRow } from '../../../../core/api/api.models';
import { AuthService } from '../../../../core/auth/auth.service';

/** Flowers rendered per page: each row carries its owner chips, so rendering all ~300 at once builds about 10,000 DOM nodes. */
const PAGE_SIZE = 50;

@Component({
  standalone: false,
  selector: 'app-guild-flower-inventory-page',
  templateUrl: './guild-flower-inventory-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./guild-flower-inventory-page.component.scss'],
})
export class GuildFlowerInventoryPageComponent implements OnInit, OnDestroy {
  query = '';
  inventory: GuildFlowerInventoryRow[] = [];
  expandedFlower = '';
  /** How many of the matching flowers are rendered; "แสดงเพิ่ม" raises it by PAGE_SIZE. */
  visibleLimit = PAGE_SIZE;
  activeCount = 0;
  masterCount = 0;
  loading = false;
  loaded = false;
  errorMessage = '';
  private uid: string | null = null;
  /** คำค้นที่ผ่าน debounce แล้ว (normalize แล้ว) หัวข้อ จำนวน และข้อความว่างใช้ค่านี้ ให้ตรงกับรายการที่แสดงอยู่เสมอ */
  appliedQuery = '';
  private readonly queryChanges = new Subject<string>();
  private readonly subscriptions = new Subscription();
  private request = new Subscription();

  /** รับ API ของ inventory/สมาชิก/ดอกไม้ AuthService และ ChangeDetectorRef */
  constructor(
    private readonly inventoryApi: InventoryApiService,
    private readonly memberApi: MemberApiService,
    private readonly flowerApi: FlowerApiService,
    private readonly auth: AuthService,
    private readonly changeDetector: ChangeDetectorRef,
  ) {}

  /** ผูก stream ค้นหา (debounce 250ms) และติดตามสถานะล็อกอิน: เปลี่ยนบัญชีจริงเท่านั้นจึงล้างข้อมูลและโหลดใหม่ การ refresh token ของบัญชีเดิมไม่ทำให้หน้ากระพริบ */
  ngOnInit(): void {
    this.subscriptions.add(
      this.queryChanges.pipe(debounceTime(250), distinctUntilChanged()).subscribe((query) => {
        this.appliedQuery = this.normalize(query);
        this.visibleLimit = PAGE_SIZE;
        this.changeDetector.markForCheck();
      }),
    );
    this.subscriptions.add(
      this.auth.state$.subscribe((state) => {
        // A token refresh for the same account need not reload or flash the overview.
        if (state.status === 'loadingProfile' && state.uid === this.uid) return;
        const uid = state.status === 'authenticated' && state.profile?.active ? state.uid : null;
        if (uid === this.uid) return;
        this.request.unsubscribe();
        this.uid = uid;
        this.resetData();
        this.query = '';
        this.appliedQuery = '';
        this.queryChanges.next('');
        if (uid) this.refresh();
        this.changeDetector.markForCheck();
      }),
    );
  }

  /** ยกเลิก request และ subscription ทั้งหมดเมื่อออกจากหน้า */
  ngOnDestroy(): void {
    this.request.unsubscribe();
    this.subscriptions.unsubscribe();
    this.queryChanges.complete();
  }

  /** จำนวนดอกไม้ (ที่เปิดใช้งาน) ที่มีสมาชิก Active ถืออย่างน้อยหนึ่งคน */
  get ownedCount(): number {
    return this.inventory.filter((row) => row.owners.length > 0).length;
  }

  /** รายการดอกไม้ตามคำค้นที่ผ่าน debounce แล้ว ค้นจากชื่อที่แสดงในแถว (ยังไม่แสดงอะไรจนกว่าโหลดครบ) */
  get rows(): GuildFlowerInventoryRow[] {
    if (!this.loaded) return [];
    // Spaces are ignored on both sides: "กุหลาบ ชมพู" finds "กุหลาบชมพู" (the same rule as the seeds page).
    const query = this.appliedQuery.replace(/\s/gu, '');
    return this.inventory.filter((row) => this.normalize(row.name).replace(/\s/gu, '').includes(query));
  }

  /** ดอกไม้ที่วาดจริงในหน้านี้ (ตัดจากผลค้นหาตาม visibleLimit) */
  get visibleRows(): GuildFlowerInventoryRow[] {
    return this.rows.slice(0, this.visibleLimit);
  }

  /** Offer the handoff only after the results reflect the current search. */
  get settledQuery(): string {
    return this.appliedQuery && this.appliedQuery === this.normalize(this.query) ? this.query.trim() : '';
  }

  /** ข้อความสรุปผลค้นหาสำหรับ screen reader (role=status) อัปเดตตามคำค้นที่ผ่าน debounce แล้วเท่านั้น ใส่คำค้นไว้ด้วยเพื่อให้ประกาศซ้ำเมื่อคำค้นเปลี่ยน */
  get resultSummary(): string {
    if (!this.loaded) return '';
    const count = this.rows.length;
    if (!this.appliedQuery) return `ดอกไม้ทั้งหมดในกิลด์ ${count} ชนิด`;
    return count ? `พบดอกไม้ที่ตรงกับ “${this.appliedQuery}” ${count} ชนิด` : `ไม่พบดอกไม้ที่ตรงกับคำค้นหา “${this.appliedQuery}”`;
  }

  /** trackBy ของรายการดอกไม้ ใช้ flowerId */
  trackFlower(_: number, row: GuildFlowerInventoryRow): string {
    return row.flowerId;
  }

  /** แสดงดอกไม้เพิ่มอีกหนึ่งหน้า แล้วย้าย focus ไปแถวแรกที่เพิ่งโผล่ เพื่อให้คนใช้คีย์บอร์ดอ่านต่อได้ (ปุ่มเดิมถูกดันลงไป) */
  showMore(): void {
    const firstNew = this.rows[this.visibleLimit];
    this.visibleLimit += PAGE_SIZE;
    this.changeDetector.detectChanges();
    if (firstNew) document.getElementById('flower-head-' + firstNew.flowerId)?.focus();
  }

  /** ชื่อเจ้าของคนที่ ownerIndex ของดอกไม้นั้น: ชื่อในเกม และชื่อเล่นในวงเล็บถ้ามี */
  ownerName(ownerIndex: number, row: GuildFlowerInventoryRow): string {
    const owner = row.owners[ownerIndex];
    return owner.nickname ? `${owner.gameName} (${owner.nickname})` : owner.gameName;
  }
  /** Share of active members who own the flower, 0-100, for the popularity bar. */
  popularity(row: GuildFlowerInventoryRow): number {
    return this.activeCount ? Math.min(100, Math.round((row.owners.length / this.activeCount) * 100)) : 0;
  }
  /** เปิด/พับรายชื่อเจ้าของของดอกไม้ (เปิดได้ทีละดอก) */
  toggle(flowerId: string): void {
    this.expandedFlower = this.expandedFlower === flowerId ? '' : flowerId;
  }
  /** รับคำค้นจากช่องค้นหา แล้วส่งเข้า stream เพื่อ debounce */
  onQueryChange(query: string): void {
    this.query = query;
    this.queryChanges.next(query);
  }

  /** โหลด inventory สมาชิก และดอกไม้พร้อมกัน บันทึกผลเมื่อได้ครบทุกอย่างเท่านั้น เพื่อไม่ให้การอ่านที่พลาดดูเหมือน 'ไม่มีเจ้าของ' restoreFocus = กดจากปุ่ม จึงคืน focus หลังโหลดเสร็จ (การ์ดถูกซ่อนระหว่างโหลด) */
  refresh(restoreFocus = false): void {
    if (!this.uid) return;
    this.request.unsubscribe();
    this.resetData();
    this.loading = true;
    // Commit a complete result only. A failed read must not look like "no owners".
    this.request = forkJoin({
      inventory: this.inventoryApi.list(),
      members: this.memberApi.list(),
      flowers: this.flowerApi.list(),
    }).subscribe({
      next: ({ inventory, members, flowers }) => {
        // One rule for the stats and the list ("สมาชิก Active คนไหนมีเมล็ดนั้น"): only flowers not switched off in the flower list,
        // each flowerId once, and only active owners. A row whose flower is missing from the flower list is kept (cannot tell).
        const flowerActive = new Map<string, boolean>(flowers.map((flower) => [flower.flowerId, flower.active]));
        const seen = new Set<string>();
        this.inventory = inventory
          .filter(
            (row) => flowerActive.get(row.flowerId) !== false && !seen.has(row.flowerId) && !!seen.add(row.flowerId),
          )
          .map((row) => ({ ...row, owners: (row.owners ?? []).filter((owner) => owner.active !== false) }))
          // Thai dictionary order, not the API's code-point order (which put every name starting with เ แ โ ใ ไ last).
          .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', 'th'));
        this.activeCount = members.filter((member) => member.active).length;
        this.masterCount = new Set(flowers.filter((flower) => flower.active).map((flower) => flower.flowerId)).size;
        this.appliedQuery = this.normalize(this.query);
        this.loading = false;
        this.loaded = true;
        this.changeDetector.markForCheck();
        // The pressed button was removed with the card while loading: put focus back on it, else the search box.
        if (restoreFocus) this.restoreFocus('overview-refresh', 'overview-search');
      },
      error: (error: unknown) => {
        this.loading = false;
        this.errorMessage = toApiError(error).message;
        this.changeDetector.markForCheck();
        if (restoreFocus) this.restoreFocus('overview-retry');
      },
    });
  }

  /** วาดหน้าใหม่ทันทีแล้วย้าย focus ไป element แรกตาม id ที่มีอยู่ */
  private restoreFocus(...ids: string[]): void {
    this.changeDetector.detectChanges();
    for (const id of ids) {
      const element = document.getElementById(id);
      if (element) {
        element.focus();
        return;
      }
    }
  }

  /** ล้างข้อมูลที่โหลดไว้ทั้งหมดกลับสถานะเริ่มต้น */
  private resetData(): void {
    this.inventory = [];
    this.activeCount = 0;
    this.masterCount = 0;
    this.loading = false;
    this.loaded = false;
    this.errorMessage = '';
    this.expandedFlower = '';
    this.visibleLimit = PAGE_SIZE;
  }
  /** ทำข้อความให้เทียบกันได้: NFC, ตัดช่องว่างซ้ำ, ตัวพิมพ์เล็ก (null/undefined จาก API ถือเป็นข้อความว่าง) */
  private normalize(value: string | null | undefined): string {
    return (value ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
  }
}
