import { AbstractControl, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, USERNAME_INPUT_PATTERN } from './field-limits';

export const usernameValidators = [
  Validators.required,
  Validators.pattern(USERNAME_INPUT_PATTERN),
];

export const passwordValidators = [
  Validators.required,
  Validators.minLength(PASSWORD_MIN_LENGTH),
  Validators.maxLength(PASSWORD_MAX_LENGTH),
];

/** ตรวจความยาวข้อความหลังตัดช่องว่างหัวท้าย ตามกติกาที่ API ใช้ */
export function trimmedLength(min: number, max: number): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const length = String(control.value ?? '').trim().length;
    if (length < min) return { required: true };
    if (length > max) return { maxlength: { requiredLength: max, actualLength: length } };
    return null;
  };
}

export const matchingPasswords: ValidatorFn = (form) =>
  form.get('password')?.value === form.get('confirmation')?.value ? null : { passwordMismatch: true };
