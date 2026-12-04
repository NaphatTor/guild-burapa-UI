import { MEMBERS } from './starter-guild-members';

const seenFlowerNames = new Set<string>();

/** รายชื่อดอกไม้เริ่มต้น: รวมเมล็ดของสมาชิกทุกคน แล้วตัดชื่อซ้ำ (เทียบแบบตัดช่องว่างซ้ำและไม่สนตัวพิมพ์) ด้วย callback filter ตัวเดียว */
export const STARTER_FLOWERS: string[] = [...MEMBERS.flatMap((member) => member.seeds)].filter((flower) => {
  const name = flower.trim().replace(/\s+/g, ' ').toLocaleLowerCase('th');
  if (seenFlowerNames.has(name)) return false;
  seenFlowerNames.add(name);
  return true;
});
