import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, Input, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subscription } from 'rxjs';
import { SharedModule } from '../../../shared/shared.module';
import { AdminApiService } from '../../../core/api/admin-api.service';
import { AuthService } from '../../../core/auth/auth.service';
import { Registration } from '../../../core/auth/auth.models';
import type { MemberSummary } from '../../../core/api/api.models';
import { toApiError } from '../../../core/api/api-error';
import { usernameValidators } from '../../../shared/validation/form-validators';
import { FIELD_LIMITS } from '../../../shared/validation/field-limits';

@Component({
  selector: 'app-registration-approval',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [SharedModule, ReactiveFormsModule],
  // แสดงคำขอสมัครที่รอตรวจ พร้อมตัวเลือกอนุมัติหรือปฏิเสธ
  templateUrl: './registration-approval.component.html',
  // จัดระยะและกรอบของรายการคำขอสมัคร
  styleUrl: './registration-approval.component.scss',
})
export class RegistrationApprovalComponent {
  private readonly api = inject(AdminApiService);
  private readonly auth = inject(AuthService);
  private readonly cdr = inject(ChangeDetectorRef);
  private request = new Subscription();
  private uid: string | null = null;
  rows: Registration[] = [];
  /** รายชื่อสมาชิกจากหน้าจัดการ ใช้ทำ dropdown จับคู่ (แสดงชื่อ แต่ส่ง memberId) */
  @Input() members: MemberSummary[] = [];
  private readonly formBuilder = inject(FormBuilder).nonNullable;
  approvalForms: Record<string, FormGroup<{ username: FormControl<string>; memberId: FormControl<string> }>> = {};
  /** ความยาวสูงสุดของช่องกรอก (ผูกกับ maxlength ใน template) */
  readonly limits = FIELD_LIMITS;
  allowed = false;
  busy = false;
  loaded = false;
  error = '';
  message = '';

  /** เตรียมค่าและตัวช่วยที่คลาสนี้ใช้เมื่อเริ่มทำงาน */
  constructor() {
    const destroy = inject(DestroyRef);
    destroy.onDestroy(() => this.request.unsubscribe());
    this.auth.state$.pipe(takeUntilDestroyed(destroy)).subscribe((state) => {
      this.allowed = state.status === 'authenticated' && state.profile?.role === 'ADMIN' && state.profile.active;
      if (state.uid !== this.uid || state.status === 'signedOut' || state.status === 'accessDenied') {
        this.request.unsubscribe();
        this.busy = false;
        this.rows = [];
        this.approvalForms = {};
        this.loaded = false;
        this.error = '';
        this.message = '';
        this.uid = state.uid;
      }
      if (this.allowed && !this.loaded && !this.busy) this.load();
      this.cdr.markForCheck();
    });
  }

  /** ปิดปุ่มและฟอร์มเมื่อไม่ใช่แอดมินที่ใช้งานได้ หรือกำลังโหลด/ส่งคำขออยู่ */
  get actionsDisabled(): boolean {
    return !this.allowed || this.busy;
  }

  /** โหลดเสร็จแล้ว ไม่มีคำขอค้าง และไม่มี error จึงแสดงข้อความว่าง */
  get showEmptyState(): boolean {
    return this.loaded && !this.busy && !this.rows.length && !this.error;
  }

  /** id ของช่องชื่อผู้ใช้ในแถวนี้ (ผูกกับ label) */
  usernameInputId(row: Registration): string {
    return 'reg-name-' + row.uid;
  }

  /** id ของช่องรหัสสมาชิกในแถวนี้ (ผูกกับ label) */
  memberInputId(row: Registration): string {
    return 'reg-member-' + row.uid;
  }

  /** ผู้สมัครตั้งชื่อผู้ใช้มาเองแล้ว ช่องชื่อผู้ใช้จึงอ่านได้อย่างเดียว */
  hasRequestedUsername(row: Registration): boolean {
    return !!row.username;
  }

  /** เริ่มโหลดข้อมูลที่ส่วนนี้ต้องใช้ */
  load(): void {
    if (!this.allowed || this.busy) return;
    this.busy = true;
    this.error = '';
    this.request = this.api.registrations().subscribe({
      next: (rows) => {
        this.rows = rows;
        for (const row of rows) {
          const form = (this.approvalForms[row.uid] ??= this.formBuilder.group(
            {
              username: ['', usernameValidators],
              memberId: ['', [Validators.required, Validators.pattern(/\S/)]],
            },
            { updateOn: 'submit' },
          ));
          if (row.username) form.controls.username.setValue(row.username);
        }
        this.loaded = true;
        this.busy = false;
        this.cdr.markForCheck();
      },
      error: (error) => this.fail(error),
    });
  }

  trackRegistration(_: number, row: Registration): string {
    return row.uid;
  }

  approve(row: Registration): void {
    if (!this.allowed || this.busy) return;
    const form = this.approvalForms[row.uid];
    form.markAllAsTouched();
    const draft = form.getRawValue();
    const username = (row.username ?? draft.username).trim().toLowerCase();
    const memberId = draft.memberId.trim();
    if (form.invalid) {
      this.error = 'กรอกชื่อผู้ใช้ 3–50 ตัว (อังกฤษ ตัวเลข . - หรือ _) และเลือกสมาชิก';
      return;
    }
    this.busy = true;
    this.error = '';
    this.message = '';
    this.request = this.api.approveRegistration(row.uid, username, memberId).subscribe({
      next: () => this.done(row, 'อนุมัติแล้ว สมาชิกเข้าสู่ระบบได้เลย'),
      error: (error) => this.fail(error),
    });
  }

  reject(row: Registration): void {
    if (!this.allowed || this.busy) return;
    this.busy = true;
    this.error = '';
    this.message = '';
    this.request = this.api.rejectRegistration(row.uid).subscribe({
      next: () => this.done(row, 'บันทึกว่าไม่อนุมัติแล้ว'),
      error: (error) => this.fail(error),
    });
  }

  private done(row: Registration, message: string): void {
    this.rows = this.rows.filter((item) => item.uid !== row.uid);
    delete this.approvalForms[row.uid];
    this.busy = false;
    this.message = message;
    this.cdr.markForCheck();
  }

  private fail(error: unknown): void {
    this.busy = false;
    const failure = toApiError(error);
    this.error =
      failure.status === 409
        ? 'คำขอถูกจัดการแล้ว ชื่อผู้ใช้ซ้ำ หรือสมาชิกนี้มีบัญชีแล้ว กรุณาโหลดคำขอล่าสุดและตรวจข้อมูล'
        : failure.status === 400
          ? 'ตรวจชื่อผู้ใช้และสมาชิกที่เลือก สมาชิกต้องเปิดใช้งานอยู่'
          : failure.message + ' หากไม่ได้รับผลตอบกลับ ให้โหลดคำขอล่าสุดเพื่อตรวจสถานะ';
    if (failure.status === 403) {
      this.allowed = false;
      this.auth.retryProfile();
    }
    this.cdr.markForCheck();
  }
}
