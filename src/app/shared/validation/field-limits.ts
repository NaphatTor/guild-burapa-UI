/**
 * ความยาวและรูปแบบของช่องข้อมูลตามกติกาที่ API ยอมรับ ใช้ร่วมกันทั้ง validator ของฟอร์ม, maxlength ใน template
 * และการตรวจก่อนส่งข้อมูล ถ้า API เปลี่ยนกติกาให้แก้ที่ไฟล์นี้ (ข้อความแจ้งเตือนภาษาไทยที่มีตัวเลขต้องแก้ตามด้วย)
 */
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 50;
export const PASSWORD_MIN_LENGTH = 6;
export const PASSWORD_MAX_LENGTH = 20;
/** ชื่อในเกม ชื่อเล่น และชื่อดอกไม้ */
export const NAME_MAX_LENGTH = 100;
export const ACCOUNT_UID_MAX_LENGTH = 128;
export const MEMBER_ID_MAX_LENGTH = 1500;

const USERNAME_BODY = `{${USERNAME_MIN_LENGTH},${USERNAME_MAX_LENGTH}}`;
/** ชื่อผู้ใช้ตามที่ API คืนมา (ตัวพิมพ์ใหญ่หรือเล็กก็ได้) */
export const USERNAME_PATTERN = new RegExp(`^[A-Za-z0-9._-]${USERNAME_BODY}$`);
/** ชื่อผู้ใช้ในช่องกรอก ยอมให้มีช่องว่างหัวท้าย (ตัดออกก่อนส่ง) */
export const USERNAME_INPUT_PATTERN = new RegExp(`^\\s*[A-Za-z0-9._-]${USERNAME_BODY}\\s*$`);
/** ชื่อผู้ใช้หลังตัดช่องว่างและแปลงเป็นตัวพิมพ์เล็กแล้ว */
const NORMALIZED_USERNAME_PATTERN = new RegExp(`^[a-z0-9._-]${USERNAME_BODY}$`);
/** memberId รูปแบบที่ใช้สร้างใหม่ */
export const MEMBER_ID_PATTERN = new RegExp(`^[A-Za-z0-9._-]{1,${MEMBER_ID_MAX_LENGTH}}$`);

/** ชื่อผู้ใช้ที่ตัดช่องว่างและแปลงเป็นตัวพิมพ์เล็กแล้วถูกรูปแบบไหม */
export function isValidNormalizedUsername(username: string): boolean {
  return NORMALIZED_USERNAME_PATTERN.test(username);
}

/** รหัสผ่านยาวอยู่ในช่วงที่ API ยอมรับไหม */
export function isValidPasswordLength(password: string): boolean {
  return password.length >= PASSWORD_MIN_LENGTH && password.length <= PASSWORD_MAX_LENGTH;
}

/** ค่าเดียวกันสำหรับผูก maxlength / minlength ใน template */
export const FIELD_LIMITS = {
  usernameMax: USERNAME_MAX_LENGTH,
  passwordMin: PASSWORD_MIN_LENGTH,
  passwordMax: PASSWORD_MAX_LENGTH,
  nameMax: NAME_MAX_LENGTH,
  accountUidMax: ACCOUNT_UID_MAX_LENGTH,
} as const;
