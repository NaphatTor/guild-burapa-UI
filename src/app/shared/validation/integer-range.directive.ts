import { Directive, Input } from '@angular/core';
import { AbstractControl, NG_VALIDATORS, ValidationErrors, Validator } from '@angular/forms';

/** ตัดจุลภาคคั่นหลักพันและช่องว่างออก: " 1,208 " -> "1208" (ใช้ทั้งตอนตรวจและตอนส่งค่าให้ API) */
export function stripDigitGrouping(value: string): string { return String(value ?? '').replace(/[\s,]/gu, ''); }

/**
 * Validates a text input as a whole number within [min, max] (ngModel stays a string, matching the API limits).
 * An empty value is valid on purpose: "required" is a separate concern (a blank score row means "not recorded").
 *
 *   <input inputmode="numeric" appIntegerRange [min]="0" [max]="10000000" [(ngModel)]="score">
 *
 * Errors: { integerRange: { reason: 'format' | 'min' | 'max', min, max } }
 * While the value is non-empty and invalid the input gets the `field-invalid` class (live, not only after submit).
 */
@Directive({
  selector: 'input[appIntegerRange]',
  standalone: false,
  providers: [{ provide: NG_VALIDATORS, useExisting: IntegerRangeDirective, multi: true }],
  host: { '[class.field-invalid]': 'invalid' },
})
export class IntegerRangeDirective implements Validator {
  @Input() min = 0;
  @Input() max = Number.MAX_SAFE_INTEGER;

  invalid = false;

  validate(control: AbstractControl): ValidationErrors | null {
    const error = this.check(control.value);
    this.invalid = error !== null;
    return error;
  }

  private check(raw: unknown): ValidationErrors | null {
    // Thousands separators and spaces are allowed (the site itself shows "1,208"); they are stripped before the check.
    const text = stripDigitGrouping((raw ?? '').toString());
    if (text === '') return null;
    // Digits only: rejects letters, "-5", "12.5" and "1e3", and caps the length before Number() loses precision.
    if (!/^\d{1,16}$/.test(text)) return this.fail('format');
    const value = Number(text);
    if (value < this.min) return this.fail('min');
    if (value > this.max) return this.fail('max');
    return null;
  }

  private fail(reason: 'format' | 'min' | 'max'): ValidationErrors {
    return { integerRange: { reason, min: this.min, max: this.max } };
  }
}
