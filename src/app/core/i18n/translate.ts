import { TH } from './thai-messages';

/** รวม key แบบ 'หมวด.ชื่อ' จากโครงของ bundle เพื่อให้ template ตรวจ key ที่สะกดผิดได้ตอน build */
type KeyPaths<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : KeyPaths<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

/** key ทั้งหมดที่ใช้กับ pipe `translate` */
export type I18nKey = KeyPaths<typeof TH>;

/** พารามิเตอร์ที่แทนลงใน {ชื่อ} ของข้อความ */
export type I18nParams = Readonly<Record<string, unknown>>;

/** โครงของ bundle สำหรับภาษาอื่นในอนาคต: key เหมือน TH ทุกตัว แต่ค่าเป็นข้อความอะไรก็ได้ */
export type I18nBundle = { readonly [S in keyof typeof TH]: { readonly [K in keyof (typeof TH)[S]]: string } };

const PLACEHOLDER = /\{(\w+)\}/g;

/** หาข้อความจาก key แล้วแทนพารามิเตอร์ ถ้าไม่พบ key จะคืน key เดิมเพื่อให้เห็นบนหน้าจอว่าขาดข้อความ */
export function translate(key: I18nKey, params?: I18nParams): string {
  const [section, name] = key.split('.');
  const value = (TH as unknown as Record<string, Record<string, string> | undefined>)[section]?.[name];
  if (typeof value !== 'string') return key;
  if (!params) return value;
  return value.replace(PLACEHOLDER, (match, param: string) =>
    Object.prototype.hasOwnProperty.call(params, param) ? String(params[param] ?? '') : match,
  );
}
