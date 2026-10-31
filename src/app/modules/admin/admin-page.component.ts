import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { Observable, Subscription } from 'rxjs';
import { SharedModule } from '../../shared/shared.module';
import { AdminApiService } from '../../core/api/admin-api.service';
import { MemberApiService } from '../../core/api/member-api.service';
import { ApiError, toApiError } from '../../core/api/api-error';
import type { AccountSummary, MemberSummary, PatchAccountRequest } from '../../core/api/api.models';
import { AuthService } from '../../core/auth/auth.service';
import { ActiveChoice, AdminFormError, accountUid, memberId, createAccountPayload, patchAccountPayload,
  resetPasswordPayload, createMemberPayload, patchMemberPayload, memberMappingRequired, setsMemberWithoutMapping } from './admin-forms';

type Action = 'createAccount' | 'patchAccount' | 'resetPassword' | 'createMember' | 'patchMember';
interface ActionState { loading: boolean; error: string; success: string; }
/** สถานะ loading/error/success เริ่มต้นของทุกการกระทำในหน้า */
const blankStates = (): Record<Action, ActionState> => Object.fromEntries(
  ['createAccount', 'patchAccount', 'resetPassword', 'createMember', 'patchMember']
    .map((key) => [key, { loading: false, error: '', success: '' }])
) as Record<Action, ActionState>;
/** ฟอร์มสร้างบัญชีว่าง (ค่าเริ่มต้น MEMBER) */
const accountForm = () => ({ username: '', password: '', role: 'MEMBER', memberId: '' });
/** ฟอร์มแก้บัญชีว่าง (ไม่แก้ memberId) */
const accountPatch = () => ({ uid: '', role: '', mapping: 'keep', memberId: '', active: '' as ActiveChoice });
/** ฟอร์มตั้งรหัสผ่านใหม่ว่าง */
const resetForm = () => ({ uid: '', password: '', confirmation: '' });
/** ฟอร์มสร้างสมาชิกว่าง (active เป็นค่าเริ่มต้น) */
const memberForm = () => ({ gameName: '', nickname: '', active: true });
/** ฟอร์มแก้สมาชิกว่าง */
const memberPatch = () => ({ memberId: '', gameName: '', changeNickname: false, nickname: '', active: '' as ActiveChoice });

@Component({
  standalone: true,
  selector: 'app-admin-page',
  imports: [SharedModule],
  templateUrl: './admin-page.component.html',
  styleUrls: ['./admin-page.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AdminPageComponent implements OnInit, OnDestroy {
  createAccountForm = accountForm();
  patchAccountForm = accountPatch();
  resetPasswordForm = resetForm();
  createMemberForm = memberForm();
  patchMemberForm = memberPatch();
  states = blankStates();
  members: MemberSummary[] = [];
  accounts: AccountSummary[] = [];
  membersLoading = false;
  membersError = '';
  authorized = false;
  denied = false;
  authorizationPending = false;
  /** ขอยืนยันสิทธิ์ใหม่หลังเชื่อมต่อไม่ได้ */
  retryAuthorization(): void { this.auth.retryProfile(); }
  private uid: string | null = null;
  private authSubscription = new Subscription();
  private requests = new Subscription();
  private memberRequest = new Subscription();
  /** สมาชิกที่สร้าง/แก้ระหว่างกำลังโหลดรายชื่อ รอรวมเข้ากับผลโหลด (key = memberId) */
  private membersWrittenDuringLoad = new Map<string, MemberSummary>();

  /** รับ service ที่ใช้เรียก API ผู้ดูแลและตรวจสิทธิ์ ไม่มี logic เพิ่ม */
  constructor(private readonly adminApi: AdminApiService, private readonly memberApi: MemberApiService,
    private readonly auth: AuthService, private readonly changeDetector: ChangeDetectorRef) {}

  /** ฟังสถานะ auth: โหลดข้อมูลและเปิดฟอร์มเฉพาะ ADMIN ที่ active เมื่อบัญชีเปลี่ยนจะล้างฟอร์ม คำขอค้าง และรหัสผ่านทั้งหมด */
  ngOnInit(): void {
    this.authSubscription = this.auth.state$.subscribe((state) => {
      if (this.uid && state.uid === this.uid && (state.status === 'loadingProfile'
          || (state.status === 'error' && state.profileUnavailable))) {
        this.authorizationPending = true; this.clearPasswords();
        this.changeDetector.markForCheck();
        return;
      }
      this.authorizationPending = false;
      const uid = state.status === 'authenticated' && state.profile?.active && state.profile.role === 'ADMIN' ? state.uid : null;
      if (uid === this.uid) { this.changeDetector.markForCheck(); return; }
      this.requests.unsubscribe(); this.memberRequest.unsubscribe(); this.requests = new Subscription();
      this.uid = uid; this.authorized = !!uid; this.denied = false;
      this.members = []; this.accounts = []; this.states = blankStates();
      this.membersLoading = false; this.membersError = '';
      this.createAccountForm = accountForm(); this.patchAccountForm = accountPatch();
      this.resetPasswordForm = resetForm(); this.createMemberForm = memberForm(); this.patchMemberForm = memberPatch();
      if (uid) this.loadMembers();
      this.changeDetector.markForCheck();
    });
  }

  /** ยกเลิก subscription ทั้งหมดและล้างรหัสผ่านที่ค้างในฟอร์ม */
  ngOnDestroy(): void {
    this.authSubscription.unsubscribe(); this.requests.unsubscribe(); this.memberRequest.unsubscribe();
    this.clearPasswords();
  }
  /** true เมื่อมีการกระทำใดกำลังทำงาน ใช้กันกดซ้ำ */
  get busy(): boolean { return Object.values(this.states).some((state) => state.loading); }
  /** true เมื่อเป็น ADMIN ที่ยืนยันแล้ว ไม่ถูกปฏิเสธ และไม่อยู่ระหว่างยืนยันสิทธิ์ใหม่ */
  get canManage(): boolean { return this.authorized && !this.denied && !this.authorizationPending; }

  /** โหลดรายชื่อสมาชิก ถ้าเซิร์ฟเวอร์ตอบ 403 จะปิดหน้าจัดการทันที returnFocus = คืนโฟกัสให้ปุ่มโหลดเมื่อเสร็จ (ผู้ใช้กดเอง) */
  loadMembers(returnFocus = false): void {
    if (!this.canManage || this.busy) return;
    this.memberRequest.unsubscribe(); this.membersLoading = true; this.membersError = '';
    this.membersWrittenDuringLoad.clear();
    this.memberRequest = this.memberApi.list().subscribe({
      next: (members) => {
        // Writes that landed while this read was in flight win over the read's copy; new ones go to the end.
        const written = this.membersWrittenDuringLoad;
        this.members = [...members.map((item) => written.get(item.memberId) ?? item),
          ...[...written.values()].filter((item) => !members.some((loaded) => loaded.memberId === item.memberId))];
        written.clear(); this.membersLoading = false; this.changeDetector.markForCheck();
        if (returnFocus) this.focusMembersReload();
      },
      error: (error: unknown) => {
        this.membersLoading = false; this.membersWrittenDuringLoad.clear(); const failure = toApiError(error);
        this.membersError = failure.message;
        if (failure.status === 403 || failure.code === 'ACCESS_DENIED') this.deny();
        this.changeDetector.markForCheck();
        if (returnFocus) this.focusMembersReload();
      }
    });
  }

  /** สร้างบัญชีใหม่ แล้วจำผลไว้ในรายการและล้างฟอร์ม */
  createAccount(): void {
    this.perform('createAccount', () => this.adminApi.createAccount(createAccountPayload(this.createAccountForm)), (account) => {
      this.rememberAccount(account);
      this.createAccountForm = accountForm();
      this.states.createAccount.success = `สร้างบัญชี ${account.username} สำเร็จ (UID: ${account.uid})`;
    }, (failure) => failure.status === 409 || failure.code === 'CONFLICT' ? 'ชื่อผู้ใช้นี้ถูกใช้แล้ว เลือกชื่ออื่น' : undefined);
  }
  /** แก้บัญชีตาม UID ถ้าแก้บัญชีของตัวเองและสิทธิ์หลุดจะปฏิเสธทันที ไม่งั้นโหลดโปรไฟล์ใหม่ */
  patchAccount(): void {
    const uid = this.patchAccountForm.uid.trim();
    let payload: PatchAccountRequest | undefined;
    this.perform('patchAccount', () => this.adminApi.patchAccount(accountUid(uid), payload = patchAccountPayload(this.patchAccountForm)), (account) => {
      this.rememberAccount(account); this.patchAccountForm = { ...accountPatch(), uid: account.uid };
      this.states.patchAccount.success = `แก้ไขบัญชี ${account.username} สำเร็จ`;
      if (account.uid === this.uid) {
        if (!account.active || account.role !== 'ADMIN') this.deny();
        this.auth.retryProfile();
      }
    }, (failure) => (failure.status === 400 || failure.code === 'INVALID_REQUEST') && payload && setsMemberWithoutMapping(payload)
      ? memberMappingRequired : undefined);
  }
  /** ตั้งรหัสผ่านชั่วคราวใหม่ให้บัญชี */
  resetPassword(): void {
    this.perform('resetPassword', () => this.adminApi.resetPassword(accountUid(this.resetPasswordForm.uid),
      resetPasswordPayload(this.resetPasswordForm)), () => {
      this.states.resetPassword.success = 'ตั้งรหัสผ่านใหม่สำเร็จ กรุณาแจ้งผู้ใช้ผ่านช่องทางที่ปลอดภัย';
    });
  }
  /** สร้างสมาชิกใหม่ แล้วจำผลไว้ในรายการและล้างฟอร์ม */
  createMember(): void {
    this.perform('createMember', () => this.adminApi.createMember(createMemberPayload(this.createMemberForm)), (member) => {
      this.rememberMember(member); this.createMemberForm = memberForm();
      this.states.createMember.success = `สร้างสมาชิก ${member.gameName} สำเร็จ (memberId: ${member.memberId})`;
    });
  }
  /** แก้ข้อมูลสมาชิกตาม memberId */
  patchMember(): void {
    this.perform('patchMember', () => this.adminApi.patchMember(memberId(this.patchMemberForm.memberId),
      patchMemberPayload(this.patchMemberForm)), (member) => {
      this.rememberMember(member); this.patchMemberForm = { ...memberPatch(), memberId: member.memberId };
      this.states.patchMember.success = `แก้ไขสมาชิก ${member.gameName} สำเร็จ`;
    });
  }
  /** เติม UID ของบัญชีที่เลือกลงฟอร์มแก้ไขและฟอร์มรีเซ็ตรหัสผ่าน */
  useAccount(account: AccountSummary): void {
    if (!this.canManage || this.busy) return;
    this.patchAccountForm = { ...accountPatch(), uid: account.uid };
    this.resetPasswordForm = { ...resetForm(), uid: account.uid };
    setTimeout(() => {
      if (typeof document === 'undefined') return;
      const field = document.getElementById('edit-uid');
      field?.scrollIntoView({ behavior: 'smooth', block: 'center' }); (field as HTMLInputElement | null)?.focus({ preventScroll: true });
    });
  }
  /** เติม memberId ที่เลือกลงฟอร์มแก้สมาชิก */
  useMember(id: string): void {
    if (!this.canManage || this.busy) return;
    this.patchMemberForm = { ...memberPatch(), memberId: id };
    // The edit form sits far below the list: bring it into view so the click visibly does something.
    setTimeout(() => {
      if (typeof document === 'undefined') return;
      const field = document.getElementById('edit-game');
      field?.scrollIntoView({ behavior: 'smooth', block: 'center' }); (field as HTMLInputElement | null)?.focus({ preventScroll: true });
    });
  }

  /**
   * ตัวกลางรันทุกการกระทำของ ADMIN: กันกดซ้ำ ตรวจฟอร์ม เรียก API จัดการ loading/error/success
   * ถ้าเจอ 403 ปฏิเสธทันที และล้างรหัสผ่านออกจากฟอร์มเสมอแม้ล้มเหลว
   * describeError (ถ้ามี) คืนข้อความเฉพาะของการกระทำนั้นแทนข้อความทั่วไป คืน undefined เพื่อใช้ข้อความเดิม
   */
  private perform<T>(action: Action, request: () => Observable<T>, onSuccess: (result: T) => void,
    describeError?: (failure: ApiError) => string | undefined): void {
    if (!this.canManage || this.busy) return;
    const state: ActionState = { loading: false, error: '', success: '' };
    this.states[action] = state;
    try {
      const response = request();
      state.loading = true;
      this.requests.add(response.subscribe({
        next: (result) => { state.loading = false; onSuccess(result); this.changeDetector.markForCheck(); },
        error: (error: unknown) => {
          state.loading = false; const failure = toApiError(error); state.error = describeError?.(failure) ?? failure.message;
          if (failure.status === 403 || failure.code === 'ACCESS_DENIED') this.deny();
          this.changeDetector.markForCheck();
        }
      }));
    } catch (error: unknown) {
      state.loading = false;
      state.error = error instanceof AdminFormError ? error.message : toApiError(error).message;
    } finally {
      // Passwords live only long enough to submit, never in summary/history/storage.
      if (action === 'createAccount') this.createAccountForm.password = '';
      if (action === 'resetPassword') { this.resetPasswordForm.password = ''; this.resetPasswordForm.confirmation = ''; }
    }
  }
  /** เพิ่มหรือแทนที่บัญชีในรายการที่จำไว้ (ไม่มี endpoint อ่านบัญชี จึงจำจากผลตอบกลับ) */
  private rememberAccount(account: AccountSummary): void {
    // Replace in place so an edited account keeps its position; only a new account goes to the end.
    this.accounts = this.accounts.some((item) => item.uid === account.uid)
      ? this.accounts.map((item) => item.uid === account.uid ? account : item)
      : [...this.accounts, account];
  }
  /** อัปเดตรายการสมาชิกจากผลเขียน ถ้ายังโหลดรายชื่ออยู่จะจำไว้รวมกับผลโหลด กันข้อมูลเก่าทับและกันรายการขาด */
  private rememberMember(member: MemberSummary): void {
    // A read started before this write must not replace its successful response, nor be cancelled (the list would stay incomplete).
    if (this.membersLoading) this.membersWrittenDuringLoad.set(member.memberId, member);
    // Replace in place so an edited member keeps its position; only a new member goes to the end.
    this.members = this.members.some((item) => item.memberId === member.memberId)
      ? this.members.map((item) => item.memberId === member.memberId ? member : item)
      : [...this.members, member];
  }
  /** ปิดหน้าจัดการ: ล้างข้อมูลสมาชิก บัญชี และรหัสผ่าน เมื่อสิทธิ์ถูกปฏิเสธ */
  private deny(): void {
    this.denied = true; this.memberRequest.unsubscribe(); this.membersLoading = false; this.membersWrittenDuringLoad.clear();
    this.members = []; this.accounts = []; this.clearPasswords();
  }
  /** คืนโฟกัสให้ปุ่มโหลดสมาชิกหลังโหลดเสร็จ ถ้าปุ่มยังกดไม่ได้ให้โฟกัสหัวข้อรายการแทน */
  private focusMembersReload(): void {
    // Runs after change detection re-enables the button; a disabled button cannot take focus.
    setTimeout(() => {
      if (typeof document === 'undefined') return;
      const button = document.getElementById('members-reload') as HTMLButtonElement | null;
      if (button && !button.disabled) button.focus(); else document.getElementById('members-heading')?.focus();
    });
  }
  /** ล้างรหัสผ่านทั้งหมดที่ค้างในฟอร์ม */
  private clearPasswords(): void {
    this.createAccountForm.password = ''; this.resetPasswordForm.password = ''; this.resetPasswordForm.confirmation = '';
  }
}
