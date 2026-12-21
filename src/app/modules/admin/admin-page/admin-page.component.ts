import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, Subscription } from 'rxjs';
import { SharedModule } from '../../../shared/shared.module';
import { RegistrationApprovalComponent } from '../registration-approval/registration-approval.component';
import { AdminApiService } from '../../../core/api/admin-api.service';
import { MemberApiService } from '../../../core/api/member-api.service';
import { ApiError, toApiError } from '../../../core/api/api-error';
import type {
  AccountSummary,
  CreateAccountRequest,
  CreateMemberRequest,
  MemberSummary,
  PatchAccountRequest,
} from '../../../core/api/api.models';
import { AuthService } from '../../../core/auth/auth.service';
import { translate, type I18nKey } from '../../../core/i18n/translate';
import { environment } from '../../../../environments/environment';
import { passwordValidators, trimmedLength, usernameValidators } from '../../../shared/validation/form-validators';
import { ACCOUNT_UID_MAX_LENGTH, FIELD_LIMITS, NAME_MAX_LENGTH } from '../../../shared/validation/field-limits';
import {
  ActiveChoice,
  AdminFormError,
  adminFormValidator,
  accountUid,
  memberId,
  createAccountPayload,
  patchAccountPayload,
  resetPasswordPayload,
  createMemberPayload,
  patchMemberPayload,
  memberMappingRequired,
  setsMemberWithoutMapping,
  clearMappingAdminOnly,
  clearsMappingKeepingRole,
} from './admin-form-validation';

type Action = 'createAccount' | 'patchAccount' | 'resetPassword' | 'createMember' | 'patchMember';
interface ActionState {
  loading: boolean;
  error: string;
  success: string;
}
/** สถานะ loading/error/success เริ่มต้นของทุกการกระทำในหน้า */
const blankStates = (): Record<Action, ActionState> =>
  Object.fromEntries(
    ['createAccount', 'patchAccount', 'resetPassword', 'createMember', 'patchMember'].map((key) => [
      key,
      { loading: false, error: '', success: '' },
    ]),
  ) as Record<Action, ActionState>;
/** อีเมลภายในที่ Firebase ใช้แทนชื่อผู้ใช้ ใช้ค้นหาบัญชีใน Firebase Console */
const loginEmail = (username: string) => `${username}@${environment.internalEmailDomain}`;
/** true เมื่อคำขอล้มเหลวโดยไม่รู้ผล (เครือข่ายหลุดหรือหมดเวลา) เซิร์ฟเวอร์อาจทำรายการไปแล้ว */
const outcomeUnknown = (failure: ApiError) => failure.code === 'NETWORK_ERROR' || failure.code === 'TIMEOUT';
/** true เมื่อเซิร์ฟเวอร์ตอบว่าไม่พบข้อมูล */
const notFound = (failure: ApiError) => failure.status === 404 || failure.code === 'NOT_FOUND';

@Component({
  standalone: true,
  selector: 'app-admin-page',
  imports: [SharedModule, ReactiveFormsModule, RegistrationApprovalComponent],
  templateUrl: './admin-page.component.html',
  styleUrls: ['./admin-page.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AdminPageComponent implements OnInit, OnDestroy {
  readonly createAccountForm;
  readonly patchAccountForm;
  readonly resetPasswordForm;
  readonly createMemberForm;
  readonly patchMemberForm;
  states = blankStates();
  /** ความยาวสูงสุดของช่องกรอก (ผูกกับ maxlength / minlength ใน template) */
  readonly limits = FIELD_LIMITS;
  members: MemberSummary[] = [];
  accounts: AccountSummary[] = [];
  membersLoading = false;
  membersError = '';
  authorized = false;
  denied = false;
  authorizationPending = false;
  /** ขอยืนยันสิทธิ์ใหม่หลังเชื่อมต่อไม่ได้ */
  retryAuthorization(): void {
    this.auth.retryProfile();
  }
  private uid: string | null = null;
  private authSubscription = new Subscription();
  private requests = new Subscription();
  private memberRequest = new Subscription();
  /** สมาชิกที่สร้าง/แก้ระหว่างกำลังโหลดรายชื่อ รอรวมเข้ากับผลโหลด (key = memberId) */
  private membersWrittenDuringLoad = new Map<string, MemberSummary>();
  /** สมาชิกที่สร้าง/แก้ในรอบนี้และปิดใช้งานอยู่ API รายชื่อไม่คืนสมาชิกกลุ่มนี้ จึงคงไว้ในรายการหลังโหลดใหม่ (key = memberId) */
  private inactiveWritten = new Map<string, MemberSummary>();
  /** การสร้างสมาชิกที่ไม่ได้รับผลตอบกลับ ล็อกฟอร์มสร้างไว้จนโหลดรายชื่อใหม่สำเร็จ แล้วบอกว่าพบชื่อนี้หรือไม่ */
  private createMemberCheck: { gameName: string; state: ActionState } | null = null;
  /** username ล่าสุดที่สร้างแล้วไม่ได้รับผลตอบกลับ ใช้แยก 409 ที่น่าจะมาจากครั้งก่อน */
  private uncertainUsername: string | null = null;
  /** UID ที่แก้บัญชีตัวเองจนเสียสิทธิ์ ADMIN แสดงข้อความเฉพาะจนกว่าบัญชีที่เข้าสู่ระบบจะเปลี่ยน */
  private selfLockUid: string | null = null;
  /** true เมื่อเริ่มตรวจสิทธิ์ใหม่หลังถูกปฏิเสธ ผลตรวจที่ยังเป็น ADMIN active จึงปลดล็อกได้ */
  private recheckAfterDeny = false;

  /** รับ service ที่ใช้เรียก API ผู้ดูแล ตรวจสิทธิ์ และสร้างฟอร์มสมาชิก */
  constructor(
    private readonly adminApi: AdminApiService,
    private readonly memberApi: MemberApiService,
    private readonly auth: AuthService,
    private readonly changeDetector: ChangeDetectorRef,
    formBuilder: FormBuilder,
  ) {
    this.createAccountForm = formBuilder.nonNullable.group(
      {
        username: ['', usernameValidators],
        password: ['', passwordValidators],
        role: ['MEMBER', Validators.required],
        memberId: '',
      },
      { updateOn: 'submit', validators: adminFormValidator((value: Parameters<typeof createAccountPayload>[0]) => createAccountPayload(value, this.memberIds)) },
    );
    this.patchAccountForm = formBuilder.nonNullable.group(
      {
        uid: ['', [Validators.required, trimmedLength(1, ACCOUNT_UID_MAX_LENGTH)]],
        role: '',
        mapping: formBuilder.nonNullable.control('keep', { updateOn: 'change' }),
        memberId: '',
        active: '' as ActiveChoice,
      },
      {
        updateOn: 'submit',
        validators: adminFormValidator((value: Parameters<typeof patchAccountPayload>[0] & { uid: string }) => {
          accountUid(value.uid);
          patchAccountPayload(value, this.memberIds);
        }),
      },
    );
    this.resetPasswordForm = formBuilder.nonNullable.group(
      {
        uid: ['', [Validators.required, trimmedLength(1, ACCOUNT_UID_MAX_LENGTH)]],
        password: ['', passwordValidators],
        confirmation: ['', Validators.required],
      },
      {
        updateOn: 'submit',
        validators: adminFormValidator((value: Parameters<typeof resetPasswordPayload>[0] & { uid: string }) => {
          accountUid(value.uid);
          resetPasswordPayload(value);
        }),
      },
    );
    this.createMemberForm = formBuilder.nonNullable.group(
      {
        gameName: ['', [Validators.required, trimmedLength(1, NAME_MAX_LENGTH)]],
        nickname: ['', trimmedLength(0, NAME_MAX_LENGTH)],
        active: true,
      },
      { updateOn: 'submit', validators: adminFormValidator(createMemberPayload) },
    );
    this.patchMemberForm = formBuilder.nonNullable.group(
      {
        memberId: ['', Validators.required],
        gameName: ['', trimmedLength(0, NAME_MAX_LENGTH)],
        changeNickname: false,
        nickname: '',
        active: '' as ActiveChoice,
      },
      {
        updateOn: 'submit',
        validators: adminFormValidator((value: Parameters<typeof patchMemberPayload>[0] & { memberId: string }) => {
          memberId(value.memberId, this.memberIds);
          patchMemberPayload(value);
        }),
      },
    );
  }

  /** ฟังสถานะ auth: โหลดข้อมูลและเปิดฟอร์มเฉพาะ ADMIN ที่ active เมื่อบัญชีเปลี่ยนจะล้างฟอร์ม คำขอค้าง และรหัสผ่านทั้งหมด */
  ngOnInit(): void {
    this.authSubscription = this.auth.state$.subscribe((state) => {
      if (state.uid !== this.selfLockUid) this.selfLockUid = null;
      if (
        this.uid &&
        state.uid === this.uid &&
        (state.status === 'loadingProfile' || (state.status === 'error' && state.profileUnavailable))
      ) {
        this.authorizationPending = true;
        this.clearPasswords();
        if (this.denied) this.recheckAfterDeny = true;
        this.changeDetector.markForCheck();
        return;
      }
      this.authorizationPending = false;
      const uid =
        state.status === 'authenticated' && state.profile?.active && state.profile.role === 'ADMIN' ? state.uid : null;
      if (uid && uid === this.uid && this.denied && this.recheckAfterDeny) {
        // A /auth/me check started after the 403 still says active ADMIN: unlock and reload what deny() cleared.
        this.denied = false;
        this.recheckAfterDeny = false;
        this.selfLockUid = null;
        this.loadMembers();
      }
      if (uid === this.uid) {
        this.changeDetector.markForCheck();
        return;
      }
      this.requests.unsubscribe();
      this.memberRequest.unsubscribe();
      this.requests = new Subscription();
      this.uid = uid;
      this.authorized = !!uid;
      this.denied = false;
      this.recheckAfterDeny = false;
      if (uid) this.selfLockUid = null;
      this.members = [];
      this.accounts = [];
      this.states = blankStates();
      this.membersLoading = false;
      this.membersError = '';
      this.inactiveWritten.clear();
      this.createMemberCheck = null;
      this.uncertainUsername = null;
      this.createAccountForm.reset();
      this.patchAccountForm.reset();
      this.resetPasswordForm.reset();
      this.createMemberForm.reset();
      this.patchMemberForm.reset();
      if (uid) this.loadMembers();
      this.changeDetector.markForCheck();
    });
  }

  /** ยกเลิก subscription ทั้งหมดและล้างรหัสผ่านที่ค้างในฟอร์ม */
  ngOnDestroy(): void {
    this.authSubscription.unsubscribe();
    this.requests.unsubscribe();
    this.memberRequest.unsubscribe();
    this.clearPasswords();
  }
  /** true เมื่อมีการกระทำใดกำลังทำงาน ใช้กันกดซ้ำ */
  get busy(): boolean {
    return Object.values(this.states).some((state) => state.loading);
  }
  /** true เมื่อเป็น ADMIN ที่ยืนยันแล้ว ไม่ถูกปฏิเสธ และไม่อยู่ระหว่างยืนยันสิทธิ์ใหม่ */
  get canManage(): boolean {
    return this.authorized && !this.denied && !this.authorizationPending;
  }
  /** true ระหว่างรอโหลดรายชื่อใหม่หลังสร้างสมาชิกแล้วไม่ได้รับผลตอบกลับ ใช้ล็อกฟอร์มสร้างสมาชิก */
  get memberCheckPending(): boolean {
    return !!this.createMemberCheck;
  }
  /** true เมื่อถูกปฏิเสธระหว่างใช้งานและกดตรวจสิทธิ์ใหม่ได้ (ไม่ใช่กรณีแก้บัญชีตัวเอง ซึ่งตรวจใหม่ให้อยู่แล้ว) */
  get canRecheck(): boolean {
    return this.authorized && this.denied && !this.authorizationPending && !this.selfLockUid;
  }

  /** ปิดปุ่มและฟอร์มเมื่อจัดการไม่ได้ หรือมีคำขออื่นกำลังทำงาน */
  get actionsLocked(): boolean {
    return !this.canManage || this.busy;
  }
  /** ปิดปุ่มโหลดรายชื่อใหม่ระหว่างที่รายชื่อกำลังโหลดอยู่ด้วย */
  get reloadMembersDisabled(): boolean {
    return this.actionsLocked || this.membersLoading;
  }
  /** ล็อกฟอร์มสร้างสมาชิกระหว่างรอตรวจว่าสมาชิกที่เพิ่งสร้างถูกบันทึกแล้วหรือยัง */
  get createMemberLocked(): boolean {
    return this.actionsLocked || this.memberCheckPending;
  }
  /** ช่องรหัสสมาชิกใหม่แสดงเฉพาะตอนเลือก "ผูกกับสมาชิก" */
  get memberMappingHidden(): boolean {
    return this.patchAccountForm.controls.mapping.value !== 'set';
  }
  /** แสดงข้อความล็อกหน้าเมื่อไม่ใช่แอดมินหรือ API ปฏิเสธสิทธิ์ */
  get showLockMessage(): boolean {
    return this.denied || !this.authorized;
  }
  /** โหลดรายชื่อเสร็จแล้วแต่ไม่มีสมาชิกเลย */
  get showNoMembers(): boolean {
    return !this.denied && !this.membersLoading && !this.membersError && !this.members.length;
  }
  /** ยังไม่มีบัญชีที่สร้างหรือแก้ในรอบนี้ */
  get showNoSessionAccounts(): boolean {
    return !this.denied && !this.accounts.length;
  }
  /** ข้อความปุ่มส่งฟอร์ม: ระหว่างส่งใช้ loadingKey ตอนปกติใช้ idleKey */
  submitLabelKey(state: ActionState, loadingKey: I18nKey, idleKey: I18nKey): I18nKey {
    return state.loading ? loadingKey : idleKey;
  }
  /** สถานะใช้งาน/ปิดใช้งาน */
  statusLabelKey(active: boolean): I18nKey {
    return active ? 'common.active' : 'common.inactive';
  }
  /** ชื่อเล่นในวงเล็บต่อท้ายชื่อในเกม (ไม่มีชื่อเล่นได้ข้อความว่าง) */
  nicknameInParentheses(member: MemberSummary): string {
    return member.nickname ? '(' + member.nickname + ')' : '';
  }
  /** ชื่อในเกมของสมาชิกที่บัญชีผูกอยู่ หรือ "ยังไม่ผูก" (ไม่แสดง memberId ให้ผู้ใช้เห็น) */
  accountMemberIdText(account: AccountSummary): string {
    if (!account.memberId) return translate('adminPage.memberIdValue', { value: translate('adminPage.notMapped') });
    const member = this.members.find((item) => item.memberId === account.memberId);
    return translate('adminPage.memberIdValue', { value: member?.gameName ?? translate('adminPage.memberNotInList') });
  }

  /** เลือกคีย์ข้อความตามสาเหตุที่หน้าจัดการถูกล็อก */
  protected lockMessageKey(): I18nKey {
    if (this.selfLockUid) return 'adminPage.selfLocked';
    if (this.authorized && this.denied) return 'adminPage.accessRejected';
    return 'adminPage.accessDenied';
  }

  /** memberId ทั้งหมดที่อยู่ในรายการ ใช้ยอมรับ memberId ที่ API คืนมาแม้รูปแบบต่างจากที่ฟอร์มกำหนด */
  private get memberIds(): string[] {
    return this.members.map((item) => item.memberId);
  }

  /** โหลดรายชื่อสมาชิก ถ้าเซิร์ฟเวอร์ตอบ 403 จะปิดหน้าจัดการทันที returnFocus = คืนโฟกัสให้ปุ่มโหลดเมื่อเสร็จ (ผู้ใช้กดเอง) */
  loadMembers(returnFocus = false): void {
    if (this.actionsLocked) return;
    this.memberRequest.unsubscribe();
    this.membersLoading = true;
    this.membersError = '';
    this.membersWrittenDuringLoad.clear();
    this.memberRequest = this.memberApi.list().subscribe({
      next: (members) => {
        // Writes that landed while this read was in flight win over the read's copy; new ones go to the end.
        const written = this.membersWrittenDuringLoad;
        // Thai dictionary order like the other pages (the API sorts by code point, so เ แ โ ใ ไ names ended up last).
        const byName = [...members].sort((a, b) => a.gameName.localeCompare(b.gameName, 'th'));
        const merged = [
          ...byName.map((item) => written.get(item.memberId) ?? item),
          ...[...written.values()].filter((item) => !members.some((loaded) => loaded.memberId === item.memberId)),
        ];
        // The API lists Active members only: keep inactive ones written this session so they do not vanish silently.
        this.members = [
          ...merged,
          ...[...this.inactiveWritten.values()].filter(
            (item) => !merged.some((kept) => kept.memberId === item.memberId),
          ),
        ];
        written.clear();
        this.membersLoading = false;
        this.resolveCreateMemberCheck();
        this.changeDetector.markForCheck();
        if (returnFocus) this.focusMembersReload();
      },
      error: (error: unknown) => {
        this.membersLoading = false;
        this.membersWrittenDuringLoad.clear();
        const failure = toApiError(error);
        this.membersError = failure.message;
        const check = this.createMemberCheck;
        if (check && this.states.createMember === check.state) {
          check.state.error = `ไม่ได้รับผลตอบกลับ สมาชิก "${check.gameName}" อาจถูกสร้างไปแล้ว และโหลดรายชื่อใหม่ไม่สำเร็จ กด "ลองโหลดใหม่" แล้วตรวจรายการก่อนลองสร้างซ้ำ`;
        }
        if (failure.status === 403 || failure.code === 'ACCESS_DENIED') this.deny();
        this.changeDetector.markForCheck();
        if (returnFocus) this.focusMembersReload();
      },
    });
  }

  /** สร้างบัญชีใหม่ แล้วจำผลไว้ในรายการและล้างฟอร์ม */
  createAccount(): void {
    let payload: CreateAccountRequest | undefined;
    this.perform(
      'createAccount',
      () => {
        payload = createAccountPayload(this.createAccountForm.getRawValue(), this.memberIds);
        return this.adminApi.createAccount(payload);
      },
      (account) => {
        if (account.username === this.uncertainUsername) this.uncertainUsername = null;
        this.rememberAccount(account);
        this.createAccountForm.reset();
        this.states.createAccount.success = `สร้างบัญชี ${account.username} สำเร็จ (UID: ${account.uid})`;
      },
      (failure) => {
        const username = payload?.username;
        // No account-read endpoint: a lost response leaves the UID unknown here, so point to where it can be found.
        if (username && outcomeUnknown(failure)) {
          this.uncertainUsername = username;
          return `ไม่ได้รับผลตอบกลับ บัญชี ${username} อาจถูกสร้างไปแล้ว หน้านี้หา UID ให้ไม่ได้เพราะระบบไม่มีการอ่านข้อมูลบัญชี ผู้ดูแลระบบดู UID ได้ใน Firebase Console ส่วน Authentication โดยค้นหา ${loginEmail(username)} ก่อนลองสร้างซ้ำ`;
        }
        if (failure.status === 409 || failure.code === 'CONFLICT') {
          return username && username === this.uncertainUsername
            ? `ชื่อผู้ใช้ ${username} มีอยู่แล้ว น่าจะถูกสร้างจากครั้งก่อนที่ไม่ได้รับผลตอบกลับ ไม่ต้องสร้างซ้ำ ดู UID ใน Firebase Console (ค้นหา ${loginEmail(username)}) แล้วใช้ Reset password หากไม่แน่ใจรหัสผ่าน`
            : 'ชื่อผู้ใช้นี้ถูกใช้แล้ว เลือกชื่ออื่น';
        }
        return undefined;
      },
    );
  }
  /** แก้บัญชีตาม UID ถ้าแก้บัญชีของตัวเองและสิทธิ์หลุดจะปฏิเสธทันที ไม่งั้นโหลดโปรไฟล์ใหม่ */
  patchAccount(): void {
    if (this.actionsLocked) return;
    const form = this.patchAccountForm.getRawValue();
    const uid = form.uid.trim();
    // Taking away your own ADMIN role or active flag locks this page at once and cannot be undone from here: ask first.
    if (
      uid === this.uid &&
      (form.role === 'MEMBER' || form.active === 'false') &&
      typeof window !== 'undefined' &&
      !window.confirm('UID นี้คือบัญชีที่คุณใช้อยู่ ถ้าบันทึก คุณจะเสียสิทธิ์ ADMIN ทันทีและแก้คืนเองจากหน้านี้ไม่ได้ ต้องการบันทึกใช่ไหม?')
    )
      return;
    let payload: PatchAccountRequest | undefined;
    this.perform(
      'patchAccount',
      () => this.adminApi.patchAccount(accountUid(uid), (payload = patchAccountPayload(form, this.memberIds))),
      (account) => {
        this.rememberAccount(account);
        this.patchAccountForm.reset({ uid: account.uid });
        this.states.patchAccount.success = `แก้ไขบัญชี ${account.username} สำเร็จ`;
        if (account.uid === this.uid) {
          if (!account.active || account.role !== 'ADMIN') this.deny(true);
          this.auth.retryProfile();
        }
      },
      (failure) => {
        if ((failure.status === 400 || failure.code === 'INVALID_REQUEST') && payload) {
          if (setsMemberWithoutMapping(payload)) return memberMappingRequired;
          if (clearsMappingKeepingRole(payload)) return clearMappingAdminOnly;
        }
        if (notFound(failure)) {
          return typeof payload?.memberId === 'string'
            ? 'ไม่พบบัญชีที่มี UID นี้ หรือไม่พบสมาชิกที่เลือก ตรวจทั้งสองค่าอีกครั้ง'
            : 'ไม่พบบัญชีที่มี UID นี้ ตรวจ UID อีกครั้ง';
        }
        return undefined;
      },
    );
  }
  /** ตั้งรหัสผ่านชั่วคราวใหม่ให้บัญชี */
  resetPassword(): void {
    this.perform(
      'resetPassword',
      () => {
        const form = this.resetPasswordForm.getRawValue();
        return this.adminApi.resetPassword(accountUid(form.uid), resetPasswordPayload(form));
      },
      () => {
        this.states.resetPassword.success = 'ตั้งรหัสผ่านใหม่สำเร็จ กรุณาแจ้งผู้ใช้ผ่านช่องทางที่ปลอดภัย';
      },
      (failure) => (notFound(failure) ? 'ไม่พบบัญชีที่มี UID นี้ ตรวจ UID อีกครั้ง' : undefined),
    );
  }
  /** สร้างสมาชิกใหม่ แล้วจำผลไว้ในรายการและล้างฟอร์ม */
  createMember(): void {
    if (this.createMemberCheck) return;
    let payload: CreateMemberRequest | undefined;
    this.perform(
      'createMember',
      () => this.adminApi.createMember((payload = createMemberPayload(this.createMemberForm.getRawValue()))),
      (member) => {
        this.rememberMember(member);
        this.createMemberForm.reset();
        this.states.createMember.success = `สร้างสมาชิก ${member.gameName} สำเร็จ`;
      },
      (failure) => {
        if (!payload || !outcomeUnknown(failure)) return undefined;
        // No idempotency key: a retry could create a duplicate. Hold the form until a fresh list shows what exists.
        this.createMemberCheck = { gameName: payload.gameName, state: this.states.createMember };
        this.loadMembers();
        return `ไม่ได้รับผลตอบกลับ สมาชิก "${payload.gameName}" อาจถูกสร้างไปแล้ว กำลังโหลดรายชื่อสมาชิกใหม่ ตรวจรายการก่อนลองสร้างซ้ำ (ถ้าโหลดไม่เริ่ม กด "โหลดสมาชิก Active ล่าสุด")`;
      },
    );
  }
  /** แก้ข้อมูลสมาชิกตาม memberId */
  patchMember(): void {
    this.perform(
      'patchMember',
      () => {
        const form = this.patchMemberForm.getRawValue();
        return this.adminApi.patchMember(memberId(form.memberId, this.memberIds), patchMemberPayload(form));
      },
      (member) => {
        this.rememberMember(member);
        this.patchMemberForm.reset({ memberId: member.memberId });
        this.states.patchMember.success = `แก้ไขสมาชิก ${member.gameName} สำเร็จ`;
      },
      (failure) => (notFound(failure) ? 'ไม่พบสมาชิกที่เลือก ลองโหลดรายชื่อใหม่แล้วเลือกอีกครั้ง' : undefined),
    );
  }
  /** เติม UID ของบัญชีที่เลือกลงฟอร์มแก้ไขและฟอร์มรีเซ็ตรหัสผ่าน */
  useAccount(account: AccountSummary): void {
    if (this.actionsLocked) return;
    this.patchAccountForm.reset({ uid: account.uid });
    this.resetPasswordForm.reset({ uid: account.uid });
    this.revealField('edit-uid');
  }
  /** เติม memberId ที่เลือกลงฟอร์มแก้สมาชิก */
  useMember(id: string): void {
    if (this.actionsLocked) return;
    this.patchMemberForm.reset({ memberId: id });
    // The edit form sits far below the list: bring it into view so the click visibly does something.
    this.revealField('edit-game');
  }
  /** เลื่อนหน้าไปที่ช่องในฟอร์มด้านล่างแล้ววาง focus (หลังวาดหน้าเสร็จ) ให้เห็นว่าการกดมีผล */
  private revealField(fieldId: string): void {
    setTimeout(() => {
      if (typeof document === 'undefined') return;
      const field = document.getElementById(fieldId);
      field?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      (field as HTMLInputElement | null)?.focus({ preventScroll: true });
    });
  }

  /**
   * ตัวกลางรันทุกการกระทำของ ADMIN: กันกดซ้ำ ตรวจฟอร์ม เรียก API จัดการ loading/error/success
   * ถ้าเจอ 403 ปฏิเสธทันที และล้างรหัสผ่านออกจากฟอร์มเสมอแม้ล้มเหลว
   * describeError (ถ้ามี) คืนข้อความเฉพาะของการกระทำนั้นแทนข้อความทั่วไป คืน undefined เพื่อใช้ข้อความเดิม
   */
  private perform<T>(
    action: Action,
    request: () => Observable<T>,
    onSuccess: (result: T) => void,
    describeError?: (failure: ApiError) => string | undefined,
  ): void {
    if (this.actionsLocked) return;
    const state: ActionState = { loading: false, error: '', success: '' };
    this.states[action] = state;
    // The finally block below always empties these passwords, so every error says to type them again.
    const passwordNote = action === 'createAccount' || action === 'resetPassword' ? ' กรุณากรอกรหัสผ่านอีกครั้ง' : '';
    try {
      const form = this[`${action}Form`];
      form.markAllAsTouched();
      // The member IDs may have been refreshed since the previous validation.
      form.updateValueAndValidity({ emitEvent: false });
      if (form.invalid) throw new AdminFormError(form.getError('adminForm') ?? 'กรุณาตรวจสอบข้อมูลในฟอร์ม');
      const response = request();
      state.loading = true;
      this.requests.add(
        response.subscribe({
          next: (result) => {
            state.loading = false;
            onSuccess(result);
            this.changeDetector.markForCheck();
          },
          error: (error: unknown) => {
            state.loading = false;
            const failure = toApiError(error);
            state.error = (describeError?.(failure) ?? failure.message) + passwordNote;
            if (failure.status === 403 || failure.code === 'ACCESS_DENIED') this.deny();
            this.changeDetector.markForCheck();
          },
        }),
      );
    } catch (error: unknown) {
      console.warn('Admin action failed', error instanceof Error ? error.name : typeof error);
      state.loading = false;
      state.error = (error instanceof AdminFormError ? error.message : toApiError(error).message) + passwordNote;
    } finally {
      // Passwords live only long enough to submit, never in summary/history/storage.
      if (action === 'createAccount') this.createAccountForm.controls.password.reset();
      if (action === 'resetPassword') {
        this.resetPasswordForm.controls.password.reset();
        this.resetPasswordForm.controls.confirmation.reset();
      }
    }
  }
  /** เพิ่มหรือแทนที่บัญชีในรายการที่จำไว้ (ไม่มี endpoint อ่านบัญชี จึงจำจากผลตอบกลับ) */
  private rememberAccount(account: AccountSummary): void {
    // Replace in place so an edited account keeps its position; only a new account goes to the end.
    this.accounts = this.accounts.some((item) => item.uid === account.uid)
      ? this.accounts.map((item) => (item.uid === account.uid ? account : item))
      : [...this.accounts, account];
  }
  /** อัปเดตรายการสมาชิกจากผลเขียน ถ้ายังโหลดรายชื่ออยู่จะจำไว้รวมกับผลโหลด กันข้อมูลเก่าทับและกันรายการขาด */
  private rememberMember(member: MemberSummary): void {
    if (member.active) this.inactiveWritten.delete(member.memberId);
    else this.inactiveWritten.set(member.memberId, member);
    // A read started before this write must not replace its successful response, nor be cancelled (the list would stay incomplete).
    if (this.membersLoading) this.membersWrittenDuringLoad.set(member.memberId, member);
    // Replace in place so an edited member keeps its position; only a new member goes to the end.
    this.members = this.members.some((item) => item.memberId === member.memberId)
      ? this.members.map((item) => (item.memberId === member.memberId ? member : item))
      : [...this.members, member];
  }
  /** ปิดหน้าจัดการ: ล้างข้อมูลสมาชิก บัญชี และรหัสผ่าน เมื่อสิทธิ์ถูกปฏิเสธ selfLock = แก้บัญชีตัวเองจนเสียสิทธิ์ */
  private deny(selfLock = false): void {
    this.denied = true;
    this.recheckAfterDeny = false;
    if (selfLock) this.selfLockUid = this.uid;
    this.memberRequest.unsubscribe();
    this.membersLoading = false;
    this.membersWrittenDuringLoad.clear();
    this.members = [];
    this.accounts = [];
    this.clearPasswords();
  }
  /** หลังโหลดรายชื่อสำเร็จ บอกผลการตรวจการสร้างสมาชิกที่ไม่ได้รับผลตอบกลับ แล้วปลดล็อกฟอร์มสร้าง */
  private resolveCreateMemberCheck(): void {
    const check = this.createMemberCheck;
    if (!check) return;
    this.createMemberCheck = null;
    if (this.states.createMember !== check.state) return;
    check.state.error = this.members.some((item) => item.gameName === check.gameName)
      ? `ไม่ได้รับผลตอบกลับ แต่พบสมาชิกชื่อ "${check.gameName}" ในรายการล่าสุดแล้ว น่าจะสร้างสำเร็จ ตรวจรายชื่อก่อนสร้างซ้ำ`
      : `ไม่ได้รับผลตอบกลับ และไม่พบสมาชิกชื่อ "${check.gameName}" ในรายการ Active ล่าสุด (สมาชิกที่สร้างแบบปิดใช้งานจะไม่แสดงในรายการนี้) ตรวจให้แน่ใจก่อนลองสร้างซ้ำ`;
  }
  /** คืนโฟกัสให้ปุ่มโหลดสมาชิกหลังโหลดเสร็จ ถ้าปุ่มยังกดไม่ได้ให้โฟกัสหัวข้อรายการแทน */
  private focusMembersReload(): void {
    // Runs after change detection re-enables the button; a disabled button cannot take focus.
    setTimeout(() => {
      if (typeof document === 'undefined') return;
      const button = document.getElementById('members-reload') as HTMLButtonElement | null;
      if (button && !button.disabled) button.focus();
      else document.getElementById('members-heading')?.focus();
    });
  }
  /** ล้างรหัสผ่านทั้งหมดที่ค้างในฟอร์ม */
  private clearPasswords(): void {
    this.createAccountForm.controls.password.reset();
    this.resetPasswordForm.controls.password.reset();
    this.resetPasswordForm.controls.confirmation.reset();
  }
}
