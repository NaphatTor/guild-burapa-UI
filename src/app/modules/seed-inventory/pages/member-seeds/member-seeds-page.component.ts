import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { Subscription, forkJoin, take } from 'rxjs';
import { MemberApiService } from '../../../../core/api/member-api.service';
import { FlowerApiService } from '../../../../core/api/flower-api.service';
import { toApiError } from '../../../../core/api/api-error';
import { FlowerSummary, MemberSummary, SeedInventory } from '../../../../core/api/api.models';
import { AuthService } from '../../../../core/auth/auth.service';
import { AuthProfile } from '../../../../core/auth/auth.models';
import { SeedSaveAttempt, SaveOutcome, compareSeedReadback, saveOutcomeMessages, uncertainSeedWrite } from './seed-save-outcome';

@Component({
  standalone: false,
  selector: 'app-member-seeds-page',
  templateUrl: './member-seeds-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./member-seeds-page.component.scss'],
})
export class MemberSeedsPageComponent implements OnInit, OnDestroy {
  members: MemberSummary[] = [];
  flowers: FlowerSummary[] = [];
  currentMemberId = '';
  selectedSeeds: string[] = [];
  static readonly PAGE = 24;
  searchTerm = '';
  filter: 'all' | 'selected' = 'all';
  shown = MemberSeedsPageComponent.PAGE;
  savedMessage = '';
  flowerMessage = '';

  errorMessage = '';
  loading = false;
  saving = false;
  creatingFlower = false;
  conflict = false;
  loaded = false;
  authorizationPending = false;
  retryAuthorization(): void { this.auth.retryProfile(); }
  seedVersion: number | null = null;
  // Selection removed by "ล้างรายการ", kept so one click can bring it back (cleared by any other edit, save or reload).
  clearedSeeds: string[] | null = null;
  saveOutcome: SaveOutcome = 'none';
  private pendingSave: SeedSaveAttempt | null = null;
  private verifiedInventory: SeedInventory | null = null;
  get saveVerificationPending(): boolean { return this.pendingSave !== null; }
  get justSaved(): boolean { return !!this.savedMessage && !this.dirty && !this.saving; }
  get saveVerificationMessage(): string { return saveOutcomeMessages[this.saveOutcome]; }
  get canCheckSave(): boolean {
    return this.saveVerificationPending && !!this.profile && !this.authorizationPending && !this.accessRejected && !this.busy;
  }
  private accessRejected = false;
  private originalSeeds: string[] = [];
  private profile: AuthProfile | null = null;
  private authSubscription = new Subscription();
  private requests = new Subscription();
  private seedRequest = new Subscription();

  constructor(private readonly memberApi: MemberApiService,
    private readonly flowerApi: FlowerApiService, private readonly auth: AuthService,
    private readonly changeDetector: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.authSubscription = this.auth.state$.subscribe((state) => {
      // Retain the draft owner, but never retain write permission during verification.
      if (state.uid === this.profile?.uid && (state.status === 'loadingProfile'
          || (state.status === 'error' && state.profileUnavailable))) {
        this.authorizationPending = true;
        this.changeDetector.markForCheck();
        return;
      }
      this.authorizationPending = false;
      const next = state.status === 'authenticated' && state.profile?.active ? state.profile : null;
      if (JSON.stringify(next) === JSON.stringify(this.profile)) {
        if (next && !this.busy && (!this.loaded || this.seedVersion === null)) this.loadPage();
        this.changeDetector.markForCheck();
        return;
      }
      this.requests.unsubscribe(); this.seedRequest.unsubscribe();
      this.requests = new Subscription(); this.profile = next; this.accessRejected = false;
      this.members = []; this.flowers = []; this.currentMemberId = ''; this.filter = 'all'; this.shown = MemberSeedsPageComponent.PAGE;
      this.selectedSeeds = []; this.originalSeeds = []; this.seedVersion = null; this.searchTerm = '';
      this.loaded = false; this.loading = false; this.saving = false; this.creatingFlower = false;
      this.clearSaveVerification(); this.clearedSeeds = null;
      this.conflict = false; this.savedMessage = ''; this.flowerMessage = ''; this.errorMessage = '';
      if (next) this.loadPage();
      this.changeDetector.markForCheck();
    });
  }

  ngOnDestroy(): void {
    this.authSubscription.unsubscribe(); this.requests.unsubscribe(); this.seedRequest.unsubscribe();
  }

  /** Name for the read-only performance strip; it does not affect seed loading or saving. */
  get currentMemberName(): string {
    const member = this.members.find((m) => m.memberId === this.currentMemberId);
    return member ? this.memberName(member) : '';
  }

  memberName(member: MemberSummary): string {
    return member.nickname ? `${member.gameName} (${member.nickname})` : member.gameName;
  }

  flowerName(id: string): string {
    return this.flowers.find((flower) => flower.flowerId === id)?.name ?? `ดอกไม้ที่ไม่อยู่ในรายการ (${id})`;
  }

  get canEdit(): boolean {
    return !this.saveVerificationPending && !this.authorizationPending && !this.accessRejected && !!this.profile && this.loaded && this.seedVersion !== null && !!this.currentMemberId
      && (this.profile.role === 'ADMIN' || this.profile.memberId === this.currentMemberId);
  }
  get busy(): boolean { return this.loading || this.saving || this.creatingFlower || this.saveOutcome === 'checking'; }
  get dirty(): boolean {
    return [...this.selectedSeeds].sort().join('\n') !== [...this.originalSeeds].sort().join('\n');
  }

  get isAdmin(): boolean { return this.profile?.role === 'ADMIN'; }

  /** Flowers matching the search box and the "all / selected" filter. */
  get filteredFlowers(): FlowerSummary[] {
    const q = this.normalize(this.searchTerm);
    return this.flowers.filter((flower) => (!q || this.normalize(flower.name).includes(q))
      && (this.filter === 'all' || this.selectedSeeds.includes(flower.flowerId)));
  }
  get visibleFlowers(): FlowerSummary[] { return this.filteredFlowers.slice(0, this.shown); }
  get hiddenFlowerCount(): number { return Math.max(0, this.filteredFlowers.length - this.shown); }
  isSelected(flowerId: string): boolean { return this.selectedSeeds.includes(flowerId); }
  trackFlower(_: number, flower: FlowerSummary): string { return flower.flowerId; }
  onSearch(value: string): void { this.searchTerm = value; this.shown = MemberSeedsPageComponent.PAGE; }
  setFilter(filter: 'all' | 'selected'): void { this.filter = filter; this.shown = MemberSeedsPageComponent.PAGE; }
  showMore(): void { this.shown += MemberSeedsPageComponent.PAGE; }

  /** Card tap: add the flower, or take it out when it is already selected. Keeps the search so several flowers can be picked in a row. */
  toggleSeed(flower: FlowerSummary): void {
    if (!this.canEdit || this.busy) return;
    if (this.isSelected(flower.flowerId)) {
      this.selectedSeeds = this.selectedSeeds.filter((id) => id !== flower.flowerId);
    } else if (this.selectedSeeds.length < 400) {
      this.selectedSeeds = [...this.selectedSeeds, flower.flowerId];
    } else return;
    this.savedMessage = ''; this.flowerMessage = ''; this.clearedSeeds = null;
  }

  get canCreateFlower(): boolean {
    const q = this.normalize(this.searchTerm);
    return !!q && !this.flowers.some((flower) => this.normalize(flower.name) === q);
  }

  loadPage(): void {
    if (this.saveVerificationPending || this.authorizationPending || !this.profile || this.busy) return;
    this.loading = true; this.loaded = false; this.errorMessage = '';
    this.requests.add(forkJoin({ members: this.memberApi.list(), flowers: this.flowerApi.list() }).subscribe({
      next: ({ members, flowers }) => {
        this.members = members.filter((member) => member.active
          && (this.profile?.role === 'ADMIN' || member.memberId === this.profile?.memberId));
        this.flowers = flowers.filter((flower) => flower.active);
        // A MEMBER opens the one garden bound to the account. An ADMIN always chooses; nobody is picked for them.
        this.currentMemberId = this.members.find((m) => m.memberId === this.currentMemberId)?.memberId
          ?? (this.isAdmin ? '' : this.members[0]?.memberId ?? '');
        this.loading = false; this.loaded = true;
        if (this.currentMemberId) this.loadMember();
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => { this.loading = false; this.errorMessage = toApiError(error).message; this.changeDetector.markForCheck(); }
    }));
  }

  onMemberChange(memberId: string): void {
    if (this.saveVerificationPending || this.authorizationPending || this.busy || !this.members.some((member) => member.memberId === memberId)) return;
    if (this.dirty && !window.confirm('มีรายการที่ยังไม่ได้บันทึก ต้องการเปลี่ยนสมาชิกและทิ้งรายการที่แก้ไว้หรือไม่?')) return;
    this.currentMemberId = memberId;
    this.selectedSeeds = []; this.originalSeeds = []; this.conflict = false; this.clearedSeeds = null;
    this.filter = 'all'; this.shown = MemberSeedsPageComponent.PAGE;
    this.loadMember();
  }

  reloadMember(): void {
    if (this.authorizationPending || this.busy || (this.saveVerificationPending && this.saveOutcome !== 'conflict')) return;
    if (this.dirty && !window.confirm('โหลดข้อมูลล่าสุดและทิ้งรายการที่ยังไม่ได้บันทึกหรือไม่?')) return;
    this.clearSaveVerification();
    this.loadMember();
  }

  addSeed(flower: FlowerSummary): void {
    if (!this.canEdit || this.busy || this.selectedSeeds.length >= 400) return;
    if (!this.selectedSeeds.includes(flower.flowerId)) this.selectedSeeds = [...this.selectedSeeds, flower.flowerId];
    this.searchTerm = '';
    this.savedMessage = '';
    this.flowerMessage = '';
    this.clearedSeeds = null;
  }

  createFlower(): void {
    if (!this.canEdit || this.busy || !this.canCreateFlower || this.selectedSeeds.length >= 400) return;
    const name = this.searchTerm.normalize('NFC').trim().replace(/\s+/gu, ' ');
    if (!name || name.length > 100) { this.flowerMessage = 'ชื่อดอกไม้ต้องยาว 1–100 ตัวอักษร'; return; }
    if (!window.confirm(`เพิ่ม “${name}” เป็นดอกไม้ใหม่ใช่ไหม?\nตรวจสอบการสะกดก่อนเพิ่มนะคะ`)) return;
    this.creatingFlower = true; this.flowerMessage = '';
    this.requests.add(this.flowerApi.create({ name }).subscribe({
      next: (flower) => {
        this.flowers = [...this.flowers, flower]; this.creatingFlower = false;
        this.addSeed(flower); this.flowerMessage = `เพิ่ม “${flower.name}” ลงรายการดอกไม้แล้ว ✓`;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        const failure = toApiError(error); this.creatingFlower = false;
        if (failure.status === 401 || failure.status === 403) this.accessRejected = true;
        // The list only shows active flowers, so a conflict means the name exists: either just added by someone else,
        // or switched off by an administrator (only an ADMIN can switch it back on).
        this.flowerMessage = failure.code === 'CONFLICT'
          ? 'ชื่อดอกไม้นี้มีอยู่ในระบบแล้ว โหลดรายชื่อล่าสุดแล้วค้นหาอีกครั้ง หากยังไม่พบ แปลว่าผู้ดูแลปิดชื่อนี้ไว้ กรุณาแจ้งผู้ดูแลให้เปิดกลับ'
          : failure.message;
        this.changeDetector.markForCheck();
      }
    }));
  }

  refreshFlowers(): void {
    if (!this.canEdit || this.busy) return;
    this.creatingFlower = true;
    this.requests.add(this.flowerApi.list().subscribe({
      next: (flowers) => { this.flowers = flowers.filter((f) => f.active); this.creatingFlower = false; this.flowerMessage = ''; this.changeDetector.markForCheck(); },
      error: (error: unknown) => { this.creatingFlower = false; this.flowerMessage = toApiError(error).message; this.changeDetector.markForCheck(); }
    }));
  }

  removeSeed(index: number): void {
    if (!this.canEdit || this.busy) return;
    this.selectedSeeds = this.selectedSeeds.filter((_, itemIndex) => itemIndex !== index);
    this.savedMessage = ''; this.clearedSeeds = null;
  }

  clearSeeds(): void {
    if (!this.canEdit || this.busy || !this.selectedSeeds.length) return;
    this.clearedSeeds = [...this.selectedSeeds];
    this.selectedSeeds = []; this.savedMessage = '';
  }

  undoClear(): void {
    if (!this.canEdit || this.busy || !this.clearedSeeds) return;
    this.selectedSeeds = [...this.clearedSeeds]; this.clearedSeeds = null; this.savedMessage = '';
  }

  save(): void {
    if (!this.canEdit || this.busy || this.conflict || !this.dirty) return;
    const attempt: SeedSaveAttempt = { memberId: this.currentMemberId, expectedVersion: this.seedVersion!, flowerIds: [...this.selectedSeeds] };
    this.saving = true; this.errorMessage = ''; this.savedMessage = ''; this.clearedSeeds = null;
    this.requests.add(this.memberApi.saveSeeds(attempt.memberId, {
      expectedVersion: attempt.expectedVersion, flowerIds: [...attempt.flowerIds]
    }).subscribe({
      next: (inventory) => {
        this.applyInventory(inventory); this.saving = false; this.savedMessage = 'บันทึกข้อมูลแล้ว ✓';
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        this.saving = false;
        if (uncertainSeedWrite(error)) {
          this.pendingSave = attempt; this.saveOutcome = 'unconfirmed';
          this.checkSaveResult(); this.changeDetector.markForCheck();
          return;
        }
        const failure = toApiError(error);
        if (failure.status === 401 || failure.status === 403) this.accessRejected = true;
        this.conflict = failure.code === 'CONFLICT' || failure.status === 409;
        this.errorMessage = this.conflict
          ? 'ข้อมูลถูกแก้จากที่อื่น รายการที่คุณเลือกยังอยู่ กรุณาโหลดข้อมูลล่าสุดแล้วเลือกใหม่ก่อนบันทึก' : failure.message;
        this.changeDetector.markForCheck();
      }
    }));
  }

  checkSaveResult(): void {
    if (!this.canCheckSave) return;
    const attempt = this.pendingSave!;
    this.saveOutcome = 'checking'; this.verifiedInventory = null;
    this.requests.add(this.memberApi.getSeeds(attempt.memberId).pipe(take(1)).subscribe({
      next: (latest) => {
        this.saveOutcome = compareSeedReadback(attempt, latest);
        this.conflict = this.saveOutcome === 'conflict';
        if (this.saveOutcome === 'matched') this.verifiedInventory = { ...latest, flowerIds: [...latest.flowerIds] };
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        this.saveOutcome = 'unconfirmed';
        const failure = toApiError(error);
        if (failure.status === 401 || failure.status === 403) {
          this.accessRejected = true; this.errorMessage = failure.message;
        }
        this.changeDetector.markForCheck();
      }
    }));
  }

  useVerifiedInventory(): void {
    if (!this.canCheckSave || this.saveOutcome !== 'matched' || !this.verifiedInventory) return;
    this.applyInventory(this.verifiedInventory);
    this.clearSaveVerification(); this.conflict = false; this.errorMessage = '';
    this.savedMessage = 'ตรวจข้อมูลล่าสุดแล้ว รายการตรงกับที่ส่ง ✓';
  }

  private clearSaveVerification(): void {
    this.pendingSave = null; this.verifiedInventory = null; this.saveOutcome = 'none';
  }

  private loadMember(): void {
    if (this.authorizationPending || !this.currentMemberId || !this.profile) return;
    this.seedRequest.unsubscribe(); this.loading = true; this.seedVersion = null; this.clearedSeeds = null;
    this.errorMessage = ''; this.savedMessage = ''; this.flowerMessage = ''; this.searchTerm = '';
    this.seedRequest = this.memberApi.getSeeds(this.currentMemberId).subscribe({
      next: (inventory) => { this.applyInventory(inventory); this.loading = false; this.conflict = false; this.changeDetector.markForCheck(); },
      error: (error: unknown) => { this.loading = false; this.errorMessage = toApiError(error).message; this.changeDetector.markForCheck(); }
    });
  }

  private applyInventory(inventory: SeedInventory): void {
    this.seedVersion = inventory.seedVersion;
    this.selectedSeeds = [...inventory.flowerIds]; this.originalSeeds = [...inventory.flowerIds]; this.clearedSeeds = null;
  }
  private normalize(value: string): string { return value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase(); }
}
