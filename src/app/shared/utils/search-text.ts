/** ทำข้อความให้เทียบกันได้: NFC, ตัดช่องว่างหัวท้ายและช่องว่างซ้ำ, ตัวพิมพ์เล็ก (null/undefined ถือเป็นข้อความว่าง) */
export function normalizeSearchText(value: string | null | undefined): string {
  return (value ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

/** คีย์สำหรับจับคู่ชื่อ: normalize แล้วตัดช่องว่างทั้งหมด ชื่อภาษาไทยเขียนติดกัน ผู้ใช้ที่เว้นวรรคจึงยังเจอชื่อเดิม */
export function searchKey(value: string | null | undefined): string {
  return normalizeSearchText(value).replace(/\s/gu, '');
}
