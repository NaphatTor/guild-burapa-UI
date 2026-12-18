import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { SharedModule } from '../../shared/shared.module';
import { AdminApiService } from '../../core/api/admin-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { Registration } from '../../core/auth/auth.models';
import { toApiError } from '../../core/api/api-error';

@Component({
  selector: 'app-registration-approval',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [SharedModule, ReactiveFormsModule],
  // แสดงคำขอสมัครที่รอตรวจ พร้อมตัวเลือกอนุมัติหรือปฏิเสธ
  template: ` <section class="card">
    <div class="section-bar">
      <h2>{{ 'registrations.title' | translate }}</h2>
      <button type="button" class="outline" [disabled]="!allowed || busy" (click)="load()">
        {{ 'registrations.reload' | translate }}
      </button>
    </div>
    <p class="hint">{{ 'registrations.hint' | translate }}</p>
    <p class="error" *ngIf="error" role="alert">{{ error }}</p>
    <p class="notice" *ngIf="message" role="status">{{ message }}</p>
    <p *ngIf="busy" role="status">{{ 'registrations.busy' | translate }}</p>
    <p class="hint" *ngIf="loaded && !busy && !rows.length && !error">{{ 'registrations.empty' | translate }}</p>
    <form *ngFor="let row of rows; trackBy: trackRegistration" [formGroup]="approvalForms[row.uid]" (ngSubmit)="approve(row)">
      <fieldset [disabled]="!allowed || busy">
        <legend>{{ row.gameName }} · {{ row.email }}</legend>
        <label [for]="'reg-name-' + row.uid">{{ 'registrations.username' | translate }}</label>
        <input
          [id]="'reg-name-' + row.uid"
          name="username"
          formControlName="username"
          [readOnly]="!!row.username"
          required
          minlength="3"
          maxlength="50"
          pattern="[a-zA-Z0-9._-]{3,50}"
        />
        <label [for]="'reg-member-' + row.uid">{{ 'registrations.memberId' | translate }}</label>
        <input
          [id]="'reg-member-' + row.uid"
          name="memberId"
          formControlName="memberId"
          list="admin-member-ids"
          required
        />
        <button class="primary" type="submit">{{ 'registrations.approve' | translate }}</button>
        <button class="outline" type="button" (click)="reject(row)">{{ 'registrations.reject' | translate }}</button>
      </fieldset>
    </form>
  </section>`,
  // จัดระยะและกรอบของรายการคำขอสมัคร
  styles: [
    `
      h2 {
        margin: 0;
      }
      form {
        border-top: 1px solid var(--line);
        margin-top: 16px;
        padding-top: 16px;
      }
      fieldset {
        border: 0;
        padding: 0;
        min-width: 0;
      }
      legend {
        overflow-wrap: anywhere;
      }
      label {
        margin: 12px 0 6px;
      }
      button {
        margin: 12px 8px 0 0;
      }
    `,
  ],
})
export class RegistrationApprovalComponent {
  private readonly api = inject(AdminApiService);
  private readonly auth = inject(AuthService);
  private readonly cdr = inject(ChangeDetectorRef);
  private request = new Subscription();
  private uid: string | null = null;
  rows: Registration[] = [];
  private readonly formBuilder = inject(FormBuilder).nonNullable;
  approvalForms: Record<string, FormGroup<{ username: FormControl<string>; memberId: FormControl<string> }>> = {};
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
            { username: '', memberId: '' },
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
    const draft = this.approvalForms[row.uid].getRawValue();
    const username = (row.username ?? draft.username).trim().toLowerCase();
    const memberId = draft.memberId.trim();
    if (!/^[a-z0-9._-]{3,50}$/.test(username) || !memberId) {
      this.error = 'กรอกชื่อผู้ใช้ 3–50 ตัว (อังกฤษ ตัวเลข . - หรือ _) และ memberId';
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
          ? 'ตรวจชื่อผู้ใช้และ memberId สมาชิกต้องเปิดใช้งานอยู่'
          : failure.message + ' หากไม่ได้รับผลตอบกลับ ให้โหลดคำขอล่าสุดเพื่อตรวจสถานะ';
    if (failure.status === 403) {
      this.allowed = false;
      this.auth.retryProfile();
    }
    this.cdr.markForCheck();
  }
}
