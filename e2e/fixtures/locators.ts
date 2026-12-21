import type { Locator, Page } from '@playwright/test';

/** กล่อง error บนหน้า หาจาก class เพราะหน้าเว็บไม่ใช้ role="alert" แล้ว */
export const alertBox = (scope: Page | Locator) => scope.locator('.error, .field-error, .save-error');
/** ข้อความสถานะระหว่างรอหรือแจ้งผล หาจาก class เพราะหน้าเว็บไม่ใช้ role="status" แล้ว */
export const statusBox = (scope: Page | Locator) => scope.locator('.notice, .connecting, .loading-line, .success');
/** เมนูหลักในแถบด้านข้าง */
export const mainNav = (page: Page) => page.locator('#app-menu nav');
/** ปุ่มแท็บตามชื่อ (ทั้งแท็บหลักและแท็บย่อยอยู่ใน .tabs) */
export const tabButton = (page: Page, name: string) => page.locator('.tabs').getByRole('button', { name, exact: true });
/** class ของปุ่มที่ถูกเลือกอยู่ (แท็บ ตัวกรอง การ์ดดอกไม้ ปุ่มประเภทผล) */
export const ON = /\bon\b/;
/** class ของลิงก์เมนูหรือปุ่มกรองที่ใช้งานอยู่ */
export const ACTIVE = /\bactive\b/;
