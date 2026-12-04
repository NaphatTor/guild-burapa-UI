import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, HostListener } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subscription, forkJoin, take } from 'rxjs';
import { MemberApiService } from '../../../../core/api/member-api.service';
import { FlowerApiService } from '../../../../core/api/flower-api.service';
import { toApiError } from '../../../../core/api/api-error';
import { FlowerSummary, MemberSummary, MemberFlowerInventory } from '../../../../core/api/api.models';
import { AuthService } from '../../../../core/auth/auth.service';
import { AuthProfile } from '../../../../core/auth/auth.models';
import {
  SeedSaveAttempt,
  SaveOutcome,
  compareSeedReadback,
  saveOutcomeMessages,
  uncertainSeedWrite,
} from './flower-inventory-save-verification';

@Component({
  standalone: false,
  selector: 'app-member-flower-inventory-page',
  templateUrl: './member-flower-inventory-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./member-flower-inventory-page.component.scss'],
})
export class MemberFlowerInventoryPageComponent implements OnInit, OnDestroy {
  get emptyFlowersMessage(): string {
    if (this.hiddenByFilter) return 'ดอกไม้ชื่อนี้ยังไม่ได้เลือก กดปุ่ม ทั้งหมด เพื่อดูและเลือก';
    if (this.filter === 'selected' && !this.searchTerm.trim()) {
      return this.selectedSeeds.length ? 'ไม่มีการ์ดให้แสดง ดอกไม้ที่เลือกไว้ถูกปิดใช้งานทั้งหมด' : 'ยังไม่มีดอกไม้ที่เลือก';
    }
    return 'ไม่พบดอกไม้ที่ตรงกัน ดูปุ่มเพิ่มดอกไม้ใหม่ด้านบน';
  }

  /** บันทึกส่วนที่เกี่ยวกับ Status Message */
  get saveStatusMessage(): string {
    if (this.saving) return 'กำลังบันทึก…';
    if (this.saveVerificationPending) return '● ยังไม่ยืนยันผลการบันทึก';
    if (this.dirty) return '● มีรายการที่ยังไม่ได้บันทึก';
    return this.justSaved ? this.savedMessage : '✓ ไม่มีรายการค้างบันทึก';
  }

  /** บันทึกส่วนที่เกี่ยวกับ Button Label */
  get saveButtonLabel(): string {
    if (this.saving) return 'กำลังบันทึก…';
    return this.justSaved ? 'บันทึกแล้ว' : 'บันทึกคลังดอกไม้';
  }

  members: MemberSummary[] = [];
  flowers: FlowerSummary[] = [];
  currentMemberId = '';
  selectedSeeds: string[] = [];
  static readonly PAGE = 24;
  searchTerm = '';
  filter: 'all' | 'selected' = 'all';
  shown = MemberFlowerInventoryPageComponent.PAGE;
  savedMessage = '';
  flowerMessage = '';
  /** ข้อความสำเร็จหลังเพิ่มดอกไม้ใหม่ (แยกจาก flowerMessage ที่ใช้กับข้อผิดพลาด) */
  flowerNotice = '';
  /** flowerMessage มาจากเซิร์ฟเวอร์ (โหลดรายชื่อล่าสุดอาจช่วยได้) ไม่ใช่การตรวจชื่อในหน้า */
  flowerReloadOffered = false;
  /** ข้อความบันทึกไม่สำเร็จแบบสั้น แสดงในแถบบันทึกลอย ให้เห็นบนมือถือที่ข้อความด้านบนอยู่นอกจอ */
  saveError = '';
  /** แบบร่างถูกทิ้งเพราะสิทธิ์ของบัญชีเดิมเปลี่ยน (role หรือสมาชิกที่ผูก) แสดงแจ้งจนกว่าผู้ใช้กดรับทราบ */
  draftDiscarded = false;

  errorMessage = '';
  loading = false;
  saving = false;
  creatingFlower = false;
  conflict = false;
  loaded = false;
  authorizationPending = false;
  /** ขอให้ AuthService ตรวจสิทธิ์ซ้ำเมื่อยืนยันโปรไฟล์ไม่ได้ (ปุ่ม 'ลองยืนยันสิทธิ์อีกครั้ง') แบบร่างที่แก้ไว้ยังอยู่ */
  retryAuthorization(): void {
    this.auth.retryProfile();
  }
  seedVersion: number | null = null;
  // Selection removed by "ล้างรายการ", kept so one click can bring it back (cleared by any other edit, save or reload).
  clearedSeeds: string[] | null = null;
  saveOutcome: SaveOutcome = 'none';
  private pendingSave: SeedSaveAttempt | null = null;
  private verifiedInventory: MemberFlowerInventory | null = null;
  /** มีคำขอบันทึกที่ยังยืนยันผลไม่ได้อยู่หรือไม่ ระหว่างนั้นห้ามแก้และห้ามส่งซ้ำ */
  get saveVerificationPending(): boolean {
    return this.pendingSave !== null;
  }
  /** แสดงสถานะ 'บันทึกแล้ว' เฉพาะเมื่อมีข้อความสำเร็จและไม่มีรายการที่แก้ค้าง */
  get justSaved(): boolean {
    return !!this.savedMessage && !this.dirty && !this.saving;
  }
  /** ข้อความอธิบายผลการตรวจย้อนหลังของการบันทึกที่ไม่ชัดเจน */
  get saveVerificationMessage(): string {
    return saveOutcomeMessages[this.saveOutcome];
  }
  /** ปุ่ม 'ตรวจผลอีกครั้ง' ใช้ได้เมื่อมีคำขอรอตรวจ มีสิทธิ์ครบ และไม่ได้ทำงานอยู่ */
  get canCheckSave(): boolean {
    return (
      this.saveVerificationPending && !!this.profile && !this.authorizationPending && !this.accessRejected && !this.busy
    );
  }
  /** API ตอบ 401/403 กับคำขอล่าสุด ปิดการแก้ไขไว้จนกว่าโหลดสวนของสมาชิกสำเร็จหรือยืนยันสิทธิ์บัญชีเดิมได้อีกครั้ง */
  accessRejected = false;
  /** ทิ้งผลบันทึกที่ยืนยันไม่ได้หรือยังไม่เกิดขึ้น แล้วโหลดข้อมูลล่าสุดได้ (ปุ่มในกล่องตรวจผลบันทึก) */
  get canDiscardUnconfirmed(): boolean {
    return (
      (this.saveOutcome === 'unconfirmed' || this.saveOutcome === 'notCommitted') &&
      !!this.profile &&
      !this.authorizationPending &&
      !this.busy
    );
  }
  private originalSeeds: string[] = [];
  /** ชื่อของดอกไม้ที่ถูกปิดใช้งาน (ไม่อยู่ใน flowers) ใช้แสดงชิปของดอกไม้ที่เลือกไว้ก่อนถูกปิด */
  private inactiveFlowerNames = new Map<string, string>();
  private profile: AuthProfile | null = null;
  private authSubscription = new Subscription();
  private requests = new Subscription();
  private seedRequest = new Subscription();
  private pendingFlowerSearch = '';

  /** รับ API สมาชิก/ดอกไม้ AuthService และ ChangeDetectorRef */
  constructor(
    private readonly memberApi: MemberApiService,
    private readonly flowerApi: FlowerApiService,
    private readonly auth: AuthService,
    private readonly changeDetector: ChangeDetectorRef,
    private readonly route: ActivatedRoute,
  ) {}

  /** ติดตามสถานะล็อกอิน: ระหว่างตรวจโปรไฟล์ใหม่ยังเก็บแบบร่างไว้แต่ปิดสิทธิ์เขียน ถ้าเปลี่ยนบัญชีจริงจะล้างข้อมูลทั้งหมดและโหลดใหม่ ถ้าบัญชีเดิมแต่ยังไม่โหลดก็โหลดต่อ */
  ngOnInit(): void {
    this.pendingFlowerSearch = this.route.snapshot.queryParamMap.get('flower')?.trim() ?? '';
    this.authSubscription = this.auth.state$.subscribe((state) => {
      // Retain the draft owner, but never retain write permission during verification.
      if (
        state.uid === this.profile?.uid &&
        (state.status === 'loadingProfile' || (state.status === 'error' && state.profileUnavailable))
      ) {
        this.authorizationPending = true;
        this.changeDetector.markForCheck();
        return;
      }
      this.authorizationPending = false;
      const next = state.status === 'authenticated' && state.profile?.active ? state.profile : null;
      if (JSON.stringify(next) === JSON.stringify(this.profile)) {
        // The same account passed a fresh profile check, so an earlier 401/403 no longer blocks editing.
        if (next && !this.busy && (!this.loaded || this.seedVersion === null)) this.loadPage();
        this.changeDetector.markForCheck();
        return;
      }
      // Same account, different access (role or bound member): the draft may belong to another owner, so it is wiped, but say so.
      this.draftDiscarded =
        !!this.profile && state.uid === this.profile.uid && (this.dirty || this.saveVerificationPending);
      this.requests.unsubscribe();
      this.seedRequest.unsubscribe();
      this.requests = new Subscription();
      this.profile = next;
      this.accessRejected = false;
      this.members = [];
      this.flowers = [];
      this.inactiveFlowerNames = new Map();
      this.saveError = '';
      this.flowerReloadOffered = false;
      this.currentMemberId = '';
      this.filter = 'all';
      this.shown = MemberFlowerInventoryPageComponent.PAGE;
      this.selectedSeeds = [];
      this.originalSeeds = [];
      this.seedVersion = null;
      this.searchTerm = '';
      this.loaded = false;
      this.loading = false;
      this.saving = false;
      this.creatingFlower = false;
      this.clearSaveVerification();
      this.clearedSeeds = null;
      this.conflict = false;
      this.savedMessage = '';
      this.flowerMessage = '';
      this.flowerNotice = '';
      this.errorMessage = '';
      if (next) this.loadPage();
      this.changeDetector.markForCheck();
    });
  }

  /** ยกเลิก subscription และ request ทั้งหมดเมื่อออกจากหน้า */
  ngOnDestroy(): void {
    this.authSubscription.unsubscribe();
    this.requests.unsubscribe();
    this.seedRequest.unsubscribe();
  }

  /** Name for the read-only performance strip; it does not affect seed loading or saving. */
  get currentMemberName(): string {
    const member = this.members.find((m) => m.memberId === this.currentMemberId);
    return member ? this.memberName(member) : '';
  }

  /** ชื่อที่แสดงของสมาชิก: ชื่อในเกม และชื่อเล่นในวงเล็บถ้ามี */
  /** คำที่พิมพ์ค้นหาสมาชิกเหนือช่องเลือก (เฉพาะแอดมิน) */
  memberQuery = '';
  /** สมาชิกที่ชื่อตรงกับคำค้น (ชื่อในเกมหรือชื่อเล่น ไม่สนตัวพิมพ์เล็กใหญ่และช่องว่าง เหมือนช่องค้นหาดอกไม้) */
  private get matchedMembers(): MemberSummary[] {
    const query = this.matchKey(this.memberQuery);
    return query
      ? this.members.filter((member) => this.matchKey(this.memberName(member)).includes(query))
      : this.members;
  }
  get matchedMemberCount(): number {
    return this.matchedMembers.length;
  }
  /** รายการใน select: ตัวที่ตรงคำค้น และคงสมาชิกที่เลือกอยู่ไว้เสมอ ไม่งั้น select จะว่างและสวนที่เปิดอยู่ดูเหมือนหลุด */
  get filteredMembers(): MemberSummary[] {
    const matched = this.matchedMembers;
    const current = this.members.find((member) => member.memberId === this.currentMemberId);
    return current && !matched.includes(current) ? [current, ...matched] : matched;
  }
  /** กด Enter ในช่องค้นหา: ถ้ามีสมาชิกตรงคำค้นคนเดียวให้เลือกคนนั้นเลย (ไม่ส่งฟอร์มหรือทำอย่างอื่น) */
  pickOnlyMatch(event: Event): void {
    event.preventDefault();
    const matched = this.matchedMembers;
    if (this.memberQuery.trim() && matched.length === 1) this.onMemberChange(matched[0].memberId);
  }

  memberName(member: MemberSummary): string {
    return member.nickname ? `${member.gameName} (${member.nickname})` : member.gameName;
  }

  /** ชื่อดอกไม้จาก id ถ้าไม่อยู่ในรายการที่เปิดใช้งาน แสดงชื่อเดิมพร้อม '(ปิดใช้งานแล้ว)' หรือ 'ดอกไม้ที่ถูกปิดใช้งาน' แทนที่จะซ่อนหรือแสดง id */
  flowerName(id: string): string {
    const flower = this.flowers.find((item) => item.flowerId === id);
    if (flower) return flower.name ?? '';
    const inactiveName = this.inactiveFlowerNames.get(id);
    return inactiveName ? `${inactiveName} (ปิดใช้งานแล้ว)` : `ดอกไม้ที่ไม่อยู่ในรายการ (${id})`;
  }

  /** จำนวนดอกไม้ที่เลือกไว้แต่ไม่อยู่ในรายการที่เปิดใช้งาน (ไม่มีการ์ดให้แสดง แต่ยังนับและยังส่งไปตอนบันทึก) */
  get inactiveSelectedCount(): number {
    return this.selectedSeeds.filter((id) => !this.flowers.some((flower) => flower.flowerId === id)).length;
  }

  /** แก้ไขได้หรือไม่: ต้องโหลดครบ มี version มีสมาชิกที่เลือก ไม่ติดการตรวจผลบันทึก และเป็น ADMIN หรือเจ้าของสวนที่ผูกกับบัญชีเท่านั้น (เป็นด่านสิทธิ์ฝั่งหน้า ไม่แทนการตรวจของ API) */
  get canEdit(): boolean {
    return (
      !this.saveVerificationPending &&
      !this.authorizationPending &&
      !this.accessRejected &&
      !!this.profile &&
      this.loaded &&
      this.seedVersion !== null &&
      !!this.currentMemberId &&
      (this.profile.role === 'ADMIN' || this.profile.memberId === this.currentMemberId)
    );
  }
  /** กำลังทำงานอยู่หรือไม่ (โหลด บันทึก สร้างดอกไม้ หรือตรวจผลบันทึก) ใช้ปิดปุ่มกันกดซ้อน */
  get busy(): boolean {
    return this.loading || this.saving || this.creatingFlower || this.saveOutcome === 'checking';
  }
  /** มีรายการที่แก้แล้วยังไม่บันทึกหรือไม่ เทียบรายการที่เลือกกับค่าที่โหลดมา โดยไม่สนลำดับ */
  get dirty(): boolean {
    return [...this.selectedSeeds].sort().join('\n') !== [...this.originalSeeds].sort().join('\n');
  }

  /** จำนวนดอกไม้ที่เพิ่มหรือเอาออกเทียบกับที่บันทึกไว้ ใช้แสดงตัวเลขบนปุ่มบันทึกลอย */
  get pendingCount(): number {
    const before = new Set(this.originalSeeds),
      after = new Set(this.selectedSeeds);
    return [...after].filter((id) => !before.has(id)).length + [...before].filter((id) => !after.has(id)).length;
  }

  /** พาไปที่ช่องค้นหา ให้ผู้ใช้พิมพ์ชื่อดอกไม้ที่อยากเพิ่ม */
  focusSearch(input: HTMLInputElement): void {
    input.focus();
    input.select();
  }

  /** บัญชีปัจจุบันเป็น ADMIN หรือไม่ ใช้ตัดสินว่าจะเลือกสมาชิกได้หรือไม่ */
  get isAdmin(): boolean {
    return this.profile?.role === 'ADMIN';
  }

  /** Flowers matching the search box and the "all / selected" filter. */
  get filteredFlowers(): FlowerSummary[] {
    const q = this.matchKey(this.searchTerm);
    return this.flowers.filter(
      (flower) =>
        (!q || this.matchKey(flower.name).includes(q)) &&
        (this.filter === 'all' || this.selectedSeeds.includes(flower.flowerId)),
    );
  }
  /** จำนวนดอกไม้ทั้งหมดที่ชื่อมีคำค้นอยู่ (ไม่สนตัวกรองเลือกแล้ว) ใช้บอกว่าพบชื่อใกล้เคียงหรือไม่พบเลย */
  /** ตัวกรอง 'เลือกแล้ว' ซ่อนการ์ดที่ตรงกับคำค้น ทั้งที่ชื่อมีอยู่ในรายการ */
  get hiddenByFilter(): boolean {
    return this.filter === 'selected' && this.nameMatchCount > 0 && !this.filteredFlowers.length;
  }

  /** ชื่อที่ตรงคำค้นแต่ถูกตัวกรอง 'เลือกแล้ว' ซ่อนไว้ (ยังไม่ได้เลือก) ใช้เตือนก่อนเพิ่มชื่อซ้ำ ไม่นับกรณีซ่อนหมด (hiddenByFilter บอกแล้ว) */
  get hiddenMatchCount(): number {
    if (this.filter !== 'selected' || !this.filteredFlowers.length) return 0;
    return Math.max(0, this.nameMatchCount - this.filteredFlowers.length);
  }

  get nameMatchCount(): number {
    const q = this.matchKey(this.searchTerm);
    return q ? this.flowers.filter((flower) => this.matchKey(flower.name).includes(q)).length : 0;
  }

  /** ถามก่อนออกจากหน้าเมื่อยังมีรายการที่ยังไม่ได้บันทึก (เรียกจาก canDeactivate ของ route) */
  confirmLeave(): boolean {
    return !this.dirty || window.confirm('มีรายการที่ยังไม่ได้บันทึก ถ้าออกจากหน้านี้ รายการที่แก้จะหายไป ต้องการออกใช่ไหม?');
  }

  /** ปิดแท็บหรือรีเฟรชระหว่างที่ยังไม่บันทึก ให้เบราว์เซอร์ถามก่อน */
  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.dirty) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  /** ดอกไม้ที่แสดงตอนนี้ (ตัดตามจำนวนหน้า shown) */
  get visibleFlowers(): FlowerSummary[] {
    return this.filteredFlowers.slice(0, this.shown);
  }
  /** จำนวนดอกไม้ที่ยังซ่อนอยู่ ใช้ปุ่ม 'แสดงเพิ่ม' */
  get hiddenFlowerCount(): number {
    return Math.max(0, this.filteredFlowers.length - this.shown);
  }
  /** ดอกไม้นี้ถูกเลือกอยู่หรือไม่ */
  isSelected(flowerId: string): boolean {
    return this.selectedSeeds.includes(flowerId);
  }
  /** trackBy ของการ์ดดอกไม้ ใช้ flowerId */
  trackFlower(_: number, flower: FlowerSummary): string {
    return flower.flowerId;
  }
  /** เปลี่ยนคำค้น แล้วกลับไปหน้าแรกของรายการ */
  onSearch(value: string): void {
    this.searchTerm = value;
    this.shown = MemberFlowerInventoryPageComponent.PAGE;
  }
  /** เปลี่ยนตัวกรอง ทั้งหมด/เลือกแล้ว แล้วกลับไปหน้าแรกของรายการ */
  setFilter(filter: 'all' | 'selected'): void {
    this.filter = filter;
    this.shown = MemberFlowerInventoryPageComponent.PAGE;
  }
  /** แสดงดอกไม้เพิ่มอีกหนึ่งหน้า แล้วย้าย focus ไปการ์ดแรกที่เพิ่งโผล่ (แบบเดียวกับหน้าภาพรวมกิลด์) */
  showMore(): void {
    const firstNew = this.filteredFlowers[this.shown];
    this.shown += MemberFlowerInventoryPageComponent.PAGE;
    this.changeDetector.detectChanges();
    if (firstNew) document.getElementById('seed-card-' + firstNew.flowerId)?.focus();
  }

  /** Card tap: add the flower, or take it out when it is already selected. Keeps the search so several flowers can be picked in a row. */
  toggleSeed(flower: FlowerSummary): void {
    if (!this.canEdit || this.busy) return;
    if (this.isSelected(flower.flowerId)) {
      this.selectedSeeds = this.selectedSeeds.filter((id) => id !== flower.flowerId);
    } else if (this.selectedSeeds.length < 400) {
      this.selectedSeeds = [...this.selectedSeeds, flower.flowerId];
    } else return;
    this.savedMessage = '';
    this.flowerMessage = '';
    this.flowerNotice = '';
    this.clearedSeeds = null;
  }

  /** จำนวนตัวอักษรของชื่อที่จะใช้สร้างดอกไม้ใหม่ (ตัดช่องว่างแบบเดียวกับ createFlower) ใช้เตือนก่อนกดเมื่อเกิน 100 */
  get newNameLength(): number {
    return this.charCount(this.searchTerm.normalize('NFC').trim().replace(/\s+/gu, ' '));
  }

  /** ปุ่ม 'เพิ่มชื่อดอกไม้ใหม่' แสดงเมื่อมีคำค้นและยังไม่มีดอกไม้ชื่อเดียวกัน */
  get canCreateFlower(): boolean {
    // "กุหลาบ ชมพู" is the same flower as "กุหลาบชมพู": never offer a second card that differs only by spaces.
    const q = this.matchKey(this.searchTerm);
    return !!q && !this.flowers.some((flower) => this.matchKey(flower.name) === q);
  }

  /** โหลดสมาชิกกับดอกไม้ที่ active พร้อมกัน MEMBER เห็นเฉพาะสมาชิกที่ผูกกับบัญชี แล้วเปิดสวนของตัวเอง ส่วน ADMIN ต้องเลือกเอง */
  loadPage(): void {
    if (this.saveVerificationPending || this.authorizationPending || !this.profile || this.busy) return;
    this.loading = true;
    this.loaded = false;
    this.errorMessage = '';
    this.requests.add(
      forkJoin({ members: this.memberApi.list(), flowers: this.flowerApi.list(true) }).subscribe({
        next: ({ members, flowers }) => {
          // Thai dictionary order for the member picker (the API sorts by code point, so เ แ โ ใ ไ names ended up last).
          this.members = members
            .filter(
              (member) =>
                member.active && (this.profile?.role === 'ADMIN' || member.memberId === this.profile?.memberId),
            )
            .sort((a, b) => this.memberName(a).localeCompare(this.memberName(b), 'th'));
          this.setFlowers(flowers);
          // A MEMBER opens the one garden bound to the account. An ADMIN always chooses; nobody is picked for them.
          this.currentMemberId =
            this.members.find((m) => m.memberId === this.currentMemberId)?.memberId ??
            (this.isAdmin ? '' : (this.members[0]?.memberId ?? ''));
          this.loading = false;
          this.loaded = true;
          if (this.currentMemberId) this.loadMember();
          this.changeDetector.markForCheck();
        },
        error: (error: unknown) => {
          this.loading = false;
          this.errorMessage = toApiError(error).message;
          this.changeDetector.markForCheck();
        },
      }),
    );
  }

  /** เปลี่ยนสมาชิก (ADMIN) ถ้ามีรายการที่แก้ค้างจะถามยืนยันก่อนทิ้ง แล้วโหลดสวนของสมาชิกใหม่ */
  onMemberChange(memberId: string): void {
    if (
      this.saveVerificationPending ||
      this.authorizationPending ||
      this.busy ||
      !this.members.some((member) => member.memberId === memberId)
    )
      return;
    if (this.dirty && !window.confirm('มีรายการที่ยังไม่ได้บันทึก ต้องการเปลี่ยนสมาชิกและทิ้งรายการที่แก้ไว้หรือไม่?')) return;
    this.currentMemberId = memberId;
    this.selectedSeeds = [];
    this.originalSeeds = [];
    this.conflict = false;
    this.clearedSeeds = null;
    this.filter = 'all';
    this.shown = MemberFlowerInventoryPageComponent.PAGE;
    this.loadMember();
  }

  /** โหลดสวนล่าสุดของสมาชิกที่เลือกใหม่ ถามยืนยันถ้ามีรายการค้าง ใช้ได้ในสถานะ conflict เพื่อเลือกใหม่จากข้อมูลล่าสุด และใช้ทิ้งผลบันทึกที่ยืนยันไม่ได้ (unconfirmed/notCommitted) */
  reloadMember(): void {
    if (
      this.authorizationPending ||
      this.busy ||
      (this.saveVerificationPending && this.saveOutcome !== 'conflict' && !this.canDiscardUnconfirmed)
    )
      return;
    if (this.dirty && !window.confirm('โหลดข้อมูลล่าสุดและทิ้งรายการที่ยังไม่ได้บันทึกหรือไม่?')) return;
    this.clearSaveVerification();
    this.loadMember();
  }

  /** เพิ่มดอกไม้ลงรายการที่เลือก (ไม่เกิน 400 ชนิด) และล้างคำค้น */
  addSeed(flower: FlowerSummary): void {
    if (!this.canEdit || this.busy || this.selectedSeeds.length >= 400) return;
    if (!this.selectedSeeds.includes(flower.flowerId)) this.selectedSeeds = [...this.selectedSeeds, flower.flowerId];
    this.searchTerm = '';
    this.savedMessage = '';
    this.flowerMessage = '';
    this.flowerNotice = '';
    this.clearedSeeds = null;
  }

  /** สร้างชื่อดอกไม้ใหม่ในระบบ (ยืนยันก่อน ชื่อยาว 1-100 ตัวอักษร) สำเร็จแล้วเพิ่มลงรายการที่เลือกให้เลย */
  createFlower(): void {
    if (!this.canEdit || this.busy || !this.canCreateFlower || this.selectedSeeds.length >= 400) return;
    const name = this.searchTerm.normalize('NFC').trim().replace(/\s+/gu, ' ');
    // Local check: reloading the flower list cannot fix it, so no reload button with this message.
    if (!name || this.charCount(name) > 100) {
      this.flowerMessage = 'ชื่อดอกไม้ต้องยาว 1–100 ตัวอักษร';
      this.flowerReloadOffered = false;
      return;
    }
    if (!window.confirm(`เพิ่ม “${name}” เป็นดอกไม้ใหม่ใช่ไหม?\nตรวจสอบการสะกดก่อนเพิ่มนะคะ`)) return;
    this.creatingFlower = true;
    this.flowerMessage = '';
    this.flowerNotice = '';
    this.requests.add(
      this.flowerApi.create({ name }).subscribe({
        next: (flower) => {
          // The response may name a flower already in the list (for example added by someone else meanwhile): never a second card.
          this.flowers = [...this.flowers.filter((item) => item.flowerId !== flower.flowerId), flower];
          this.creatingFlower = false;
          this.addSeed(flower);
          this.flowerMessage = '';
          this.flowerNotice = `เพิ่ม “${flower.name}” ลงรายการดอกไม้แล้ว ✓`;
          this.changeDetector.markForCheck();
        },
        error: (error: unknown) => {
          const failure = toApiError(error);
          this.creatingFlower = false;
          if (failure.status === 401 || failure.status === 403) this.accessRejected = true;
          // The list only shows active flowers, so a conflict means the name exists: either just added by someone else,
          // or switched off by an administrator (only an ADMIN can switch it back on).
          this.flowerMessage =
            failure.code === 'CONFLICT'
              ? 'ชื่อดอกไม้นี้มีอยู่ในระบบแล้ว โหลดรายชื่อล่าสุดแล้วค้นหาอีกครั้ง หากยังไม่พบ แปลว่าผู้ดูแลปิดชื่อนี้ไว้'
              : failure.message;
          this.flowerReloadOffered = true;
          this.changeDetector.markForCheck();
        },
      }),
    );
  }

  /** โหลดรายชื่อดอกไม้ล่าสุด เผื่อมีคนเพิ่มชื่อใหม่ในระหว่างนั้น */
  refreshFlowers(): void {
    if (!this.canEdit || this.busy) return;
    this.creatingFlower = true;
    this.requests.add(
      this.flowerApi.list(true).subscribe({
        next: (flowers) => {
          this.setFlowers(flowers);
          this.creatingFlower = false;
          this.flowerMessage = '';
          this.flowerNotice = '';
          this.changeDetector.markForCheck();
        },
        error: (error: unknown) => {
          this.creatingFlower = false;
          this.flowerMessage = toApiError(error).message;
          this.flowerReloadOffered = true;
          this.changeDetector.markForCheck();
        },
      }),
    );
  }

  /** เอาดอกไม้ตามตำแหน่งออกจากรายการที่เลือก (ยังไม่บันทึกจนกว่าจะกดบันทึก) */
  removeSeed(index: number): void {
    if (!this.canEdit || this.busy) return;
    this.selectedSeeds = this.selectedSeeds.filter((_, itemIndex) => itemIndex !== index);
    this.savedMessage = '';
    this.clearedSeeds = null;
    // The pressed × button is gone: keep focus on the next chip's ×, else the previous one, else the search box.
    this.changeDetector.detectChanges();
    const buttons = document.getElementById('selected-chips')?.querySelectorAll<HTMLButtonElement>('button');
    (buttons?.[index] ?? buttons?.[index - 1] ?? document.getElementById('seed-search'))?.focus();
  }

  /** ล้างรายการทั้งหมดแต่เก็บสำเนาไว้ให้เลิกทำได้ครั้งเดียว */
  clearSeeds(): void {
    if (!this.canEdit || this.busy || !this.selectedSeeds.length) return;
    this.clearedSeeds = [...this.selectedSeeds];
    this.selectedSeeds = [];
    this.savedMessage = '';
    // "ล้างรายการ" is now disabled (nothing left to clear): keep the keyboard on the undo button once it has rendered.
    setTimeout(() => {
      if (typeof document !== 'undefined') document.querySelector<HTMLButtonElement>('.notice.undo button')?.focus();
    });
  }

  /** เลิกทำการล้างรายการ คืนรายการที่เก็บไว้ */
  undoClear(): void {
    if (!this.canEdit || this.busy || !this.clearedSeeds) return;
    this.selectedSeeds = [...this.clearedSeeds];
    this.clearedSeeds = null;
    this.savedMessage = '';
    // The undo notice is gone: move focus to "ล้างรายการ", or the first chip if that button cannot take focus.
    this.changeDetector.detectChanges();
    const clear = document.getElementById('clear-seeds') as HTMLButtonElement | null;
    (clear && !clear.disabled
      ? clear
      : document.getElementById('selected-chips')?.querySelector<HTMLButtonElement>('button')
    )?.focus();
  }

  /** บันทึกรายการดอกไม้พร้อม expectedVersion: ถ้าเซิร์ฟเวอร์ตอบ CONFLICT แปลว่ามีคนแก้ก่อน ให้โหลดใหม่และเลือกใหม่ ถ้าผลไม่ชัด (ตอบไม่ถึง/5xx) จะตรวจย้อนหลังและไม่ส่งซ้ำ */
  save(): void {
    if (!this.canEdit || this.busy || this.conflict || !this.dirty) return;
    this.sendSave({
      memberId: this.currentMemberId,
      expectedVersion: this.seedVersion!,
      flowerIds: [...this.selectedSeeds],
    });
  }

  /** ส่งบันทึกอีกครั้งเมื่อตรวจแล้วว่า version บนเซิร์ฟเวอร์ยังเป็น expectedVersion เดิม (notCommitted) ใช้ attempt เดิมทั้ง version และรายการ */
  resendSave(): void {
    if (!this.canCheckSave || this.saveOutcome !== 'notCommitted') return;
    // Same expectedVersion as the lost request: if that one commits later, the optimistic lock answers CONFLICT, never a second write.
    const attempt = this.pendingSave!;
    this.clearSaveVerification();
    this.sendSave(attempt);
  }

  /** ส่งคำขอบันทึกของ attempt: สำเร็จก็ใช้ข้อมูลที่ตอบกลับ ผลไม่ชัดก็เข้าสู่การตรวจย้อนหลัง CONFLICT ก็ให้โหลดใหม่ */
  private sendSave(attempt: SeedSaveAttempt): void {
    this.saving = true;
    this.errorMessage = '';
    this.saveError = '';
    this.savedMessage = '';
    this.clearedSeeds = null;
    this.requests.add(
      this.memberApi
        .saveSeeds(attempt.memberId, {
          expectedVersion: attempt.expectedVersion,
          flowerIds: [...attempt.flowerIds],
        })
        .subscribe({
          next: (inventory) => {
            this.applyInventory(inventory);
            this.saving = false;
            this.savedMessage = 'บันทึกข้อมูลแล้ว ✓';
            this.changeDetector.markForCheck();
          },
          error: (error: unknown) => {
            this.saving = false;
            if (uncertainSeedWrite(error)) {
              this.pendingSave = attempt;
              this.saveOutcome = 'unconfirmed';
              this.checkSaveResult();
              this.changeDetector.markForCheck();
              return;
            }
            const failure = toApiError(error);
            if (failure.status === 401 || failure.status === 403) this.accessRejected = true;
            this.conflict = failure.code === 'CONFLICT' || failure.status === 409;
            this.errorMessage = this.conflict
              ? 'ข้อมูลถูกแก้จากที่อื่น รายการที่คุณเลือกยังอยู่ กรุณาโหลดข้อมูลล่าสุดแล้วเลือกใหม่ก่อนบันทึก'
              : failure.message;
            // Repeat it next to the save button: on a phone the alert at the top of the page is off screen.
            this.saveError = this.conflict
              ? 'บันทึกไม่สำเร็จ: ข้อมูลถูกแก้จากที่อื่น กรุณาโหลดข้อมูลล่าสุดแล้วเลือกใหม่'
              : `บันทึกไม่สำเร็จ: ${failure.message}`;
            this.changeDetector.markForCheck();
          },
        }),
    );
  }

  /** อ่านข้อมูลล่าสุดมาเทียบกับสิ่งที่ตั้งใจบันทึก เพื่อตัดสินว่าบันทึกสำเร็จ (matched) ชนกัน (conflict) หรือยังยืนยันไม่ได้ */
  checkSaveResult(): void {
    if (!this.canCheckSave) return;
    const attempt = this.pendingSave!;
    this.saveOutcome = 'checking';
    this.verifiedInventory = null;
    this.requests.add(
      this.memberApi
        .getSeeds(attempt.memberId)
        .pipe(take(1))
        .subscribe({
          next: (latest) => {
            this.saveOutcome = compareSeedReadback(attempt, latest);
            this.conflict = this.saveOutcome === 'conflict';
            if (this.saveOutcome === 'matched')
              this.verifiedInventory = { ...latest, flowerIds: [...latest.flowerIds] };
            this.changeDetector.markForCheck();
          },
          error: (error: unknown) => {
            this.saveOutcome = 'unconfirmed';
            const failure = toApiError(error);
            if (failure.status === 401 || failure.status === 403) {
              this.accessRejected = true;
              this.errorMessage = failure.message;
            }
            this.changeDetector.markForCheck();
          },
        }),
    );
  }

  /** ผู้ใช้ยืนยันว่าใช้ข้อมูลที่ตรวจพบ (matched) เป็นข้อมูลปัจจุบัน แล้วเลิกสถานะรอตรวจ */
  useVerifiedInventory(): void {
    if (!this.canCheckSave || this.saveOutcome !== 'matched' || !this.verifiedInventory) return;
    this.applyInventory(this.verifiedInventory);
    this.clearSaveVerification();
    this.conflict = false;
    this.errorMessage = '';
    this.saveError = '';
    this.savedMessage = 'ตรวจข้อมูลล่าสุดแล้ว รายการตรงกับที่ส่ง ✓';
  }

  /** ล้างสถานะการตรวจผลบันทึกทั้งหมดกลับเป็นปกติ */
  private clearSaveVerification(): void {
    this.pendingSave = null;
    this.verifiedInventory = null;
    this.saveOutcome = 'none';
  }

  /** โหลด version และรายการดอกไม้ของสมาชิกที่เลือก (ยกเลิกคำขอเดิมก่อน และล้างแบบร่างเดิม) */
  private loadMember(): void {
    if (this.authorizationPending || !this.currentMemberId || !this.profile) return;
    this.seedRequest.unsubscribe();
    this.loading = true;
    this.seedVersion = null;
    this.clearedSeeds = null;
    this.errorMessage = '';
    this.saveError = '';
    this.savedMessage = '';
    this.flowerMessage = '';
    this.flowerNotice = '';
    this.searchTerm = '';
    this.seedRequest = this.memberApi.getSeeds(this.currentMemberId).subscribe({
      // A fresh read of this garden succeeded, so an earlier 401/403 no longer blocks editing.
      next: (inventory) => {
        this.applyInventory(inventory);
        this.loading = false;
        this.conflict = false;
        this.accessRejected = false;
        if (this.pendingFlowerSearch) {
          this.onSearch(this.pendingFlowerSearch);
          this.pendingFlowerSearch = '';
        }
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        this.loading = false;
        this.errorMessage = toApiError(error).message;
        this.changeDetector.markForCheck();
      },
    });
  }

  /** ตั้งรายการที่เลือกและค่า original จากข้อมูลเซิร์ฟเวอร์ พร้อมจำ seedVersion สำหรับตอนบันทึกครั้งต่อไป */
  private applyInventory(inventory: MemberFlowerInventory): void {
    this.seedVersion = inventory.seedVersion;
    // The UI works on a set: a duplicated id from the server is kept once in both lists, so loading never looks dirty.
    const flowerIds = [...new Set(inventory.flowerIds)];
    this.selectedSeeds = [...flowerIds];
    this.originalSeeds = [...flowerIds];
    this.clearedSeeds = null;
  }
  /** เก็บดอกไม้ที่เปิดใช้งานไว้ใน flowers (ไม่ซ้ำ flowerId) และจำชื่อของดอกที่ถูกปิดไว้แสดงในชิป */
  private setFlowers(flowers: FlowerSummary[]): void {
    const seen = new Set<string>();
    // Same Thai dictionary order as the guild overview, so a flower sits in the same place on both pages.
    this.flowers = flowers
      .filter((flower) => flower.active && !seen.has(flower.flowerId) && !!seen.add(flower.flowerId))
      .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', 'th'));
    this.inactiveFlowerNames = new Map<string, string>(
      flowers
        .filter((flower) => !flower.active && !seen.has(flower.flowerId))
        .map((flower) => [flower.flowerId, flower.name ?? '']),
    );
  }
  /**
   * จำนวน code point ของข้อความ ตรงกับที่เซิร์ฟเวอร์นับ (ภาษาไทยที่มีสระและวรรณยุกต์ซ้อนนับแยกตัว)
   * ห้ามนับแบบ grapheme เพราะเซิร์ฟเวอร์จะปฏิเสธชื่อที่เกิน 100 code point โดยหน้านี้ยังเห็นว่าไม่เกิน
   */
  charCount(value: string): number {
    return Array.from(value).length;
  }
  /** ทำข้อความให้เทียบกันได้: NFC, ตัดช่องว่างซ้ำ, ตัวพิมพ์เล็ก (null/undefined จาก API ถือเป็นข้อความว่าง) */
  private normalize(value: string | null | undefined): string {
    return (value ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
  }
  /** คีย์สำหรับจับคู่ชื่อ: normalize แล้วตัดช่องว่างทั้งหมด ชื่อภาษาไทยเขียนติดกัน ผู้ใช้ที่เว้นวรรคจึงยังเจอชื่อเดิม */
  private matchKey(value: string | null | undefined): string {
    return this.normalize(value).replace(/\s/gu, '');
  }
}
