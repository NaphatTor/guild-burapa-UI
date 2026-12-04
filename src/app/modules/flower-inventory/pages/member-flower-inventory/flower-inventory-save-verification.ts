import type { MemberFlowerInventory } from '../../../../core/api/api.models';
import { toApiError } from '../../../../core/api/api-error';

export interface SeedSaveAttempt {
  memberId: string;
  expectedVersion: number;
  flowerIds: string[];
}
export type SaveOutcome = 'none' | 'checking' | 'unconfirmed' | 'notCommitted' | 'matched' | 'conflict';
export const saveOutcomeMessages: Record<SaveOutcome, string> = {
  none: '',
  checking: 'คำขอบันทึกขาดการตอบกลับ กำลังตรวจข้อมูลล่าสุดโดยไม่ส่งบันทึกซ้ำ…',
  unconfirmed:
    'ยังยืนยันไม่ได้ว่าบันทึกสำเร็จหรือไม่ คำขอเดิมอาจยังทำงานอยู่ รายการที่แก้ไว้ยังอยู่และยังส่งซ้ำไม่ได้ กรุณาตรวจผลอีกครั้ง หรือทิ้งรายการที่แก้แล้วโหลดข้อมูลล่าสุด',
  notCommitted:
    'ตรวจข้อมูลล่าสุดแล้ว version บนเซิร์ฟเวอร์ยังเป็นค่าเดิม แปลว่าการบันทึกยังไม่เกิดขึ้น รายการที่แก้ไว้ยังอยู่ กดส่งบันทึกอีกครั้งได้ ถ้าคำขอเดิมบันทึกสำเร็จภายหลัง ระบบจะแจ้งว่าข้อมูลชนกันแทนการบันทึกซ้ำ',
  matched:
    'ข้อมูลล่าสุดตรงกับรายการที่ส่ง และ version เพิ่มแล้ว แต่ไม่สามารถยืนยันว่ามาจากคำขอเดิมหรือการแก้ไขจากที่อื่น กดใช้ข้อมูลที่ตรวจพบเพื่อทำงานต่อ',
  conflict: 'พบ version ใหม่ที่มีรายการต่างจากที่ส่ง แบบร่างยังอยู่ จะไม่บันทึกทับอัตโนมัติ กรุณาโหลดข้อมูลล่าสุดก่อนเลือกใหม่',
};

/** ตัดสินว่า error ของคำขอบันทึกยืนยันไม่ได้ว่าล้มเหลวจริงหรือไม่ (ตอบไม่ถึง, timeout, 5xx) กรณีนี้ต้องตรวจผลย้อนหลังก่อน ห้ามส่งซ้ำ */
export function uncertainSeedWrite(error: unknown): boolean {
  const failure = toApiError(error);
  // A lost response or server error is not proof that the transaction failed to commit.
  return failure.status === 0 || failure.status === 408 || failure.status >= 500;
}

/** เทียบข้อมูลล่าสุดที่อ่านกลับมากับที่ตั้งใจบันทึก: version ต้องเพิ่มขึ้นและข้อมูลถูกต้อง 'matched' ถ้ารายการเท่ากัน 'conflict' ถ้าต่างกัน 'notCommitted' ถ้า version ยังเท่ากับ expectedVersion (ยังไม่บันทึก ส่งซ้ำด้วย version เดิมได้เพราะ optimistic lock) 'unconfirmed' ถ้าข้อมูลผิดรูปหรือ version ลดลง */
export function compareSeedReadback(
  attempt: SeedSaveAttempt,
  latest: MemberFlowerInventory,
): Exclude<SaveOutcome, 'none' | 'checking'> {
  if (
    !latest ||
    latest.memberId !== attempt.memberId ||
    !Number.isSafeInteger(latest.seedVersion) ||
    latest.seedVersion < attempt.expectedVersion ||
    !Array.isArray(latest.flowerIds) ||
    latest.flowerIds.some((id) => typeof id !== 'string') ||
    new Set(latest.flowerIds).size !== latest.flowerIds.length
  )
    return 'unconfirmed';
  // The version did not move, so the write has not committed. A resend with the same expectedVersion cannot double-write:
  // if the first request commits later, one of the two gets CONFLICT from the optimistic lock.
  if (latest.seedVersion === attempt.expectedVersion) return 'notCommitted';
  const expected = [...attempt.flowerIds].sort(),
    actual = [...latest.flowerIds].sort();
  return expected.length === actual.length && expected.every((id, i) => id === actual[i]) ? 'matched' : 'conflict';
}
