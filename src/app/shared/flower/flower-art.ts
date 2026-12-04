/**
 * รูปดอกไม้ที่มีภาพจริง ผูกกับชื่อดอกไม้ (เทียบแบบตัดช่องว่างซ้ำและไม่สนตัวพิมพ์ เหมือนตอนตัดชื่อซ้ำ)
 * - framed: ภาพเต็มพร้อมกรอบเดิม ใช้ในหน้าคลังดอกไม้
 * - cutout: ตัดพื้นหลังออก เหลือดอกไม้กับแผ่นดิน ใช้ในหน้าดอกไม้ในกิลด์
 * ไฟล์อยู่ที่ src/assets/flowers/{framed,cutout}/<slug>.webp ดอกไม้ที่ไม่มีในรายการนี้จะใช้ภาพวาดเดิม
 */
export interface FlowerArt {
  slug: string;
  /** ขนาดไฟล์ [กว้าง, สูง] ใช้กันหน้าเว็บกระตุกตอนรูปโหลด */
  framed: [number, number];
  cutout: [number, number];
}

export type FlowerArtVariant = 'framed' | 'cutout';

/** ปรับให้เป็นรูปแบบมาตรฐานส่วนที่เกี่ยวกับ Flower Name */
export function normalizeFlowerName(name: string): string {
  // ไม่สนช่องว่างรอบวงเล็บ เช่น "ล่าเงาสีน้ำเงิน (โลมา)" กับ "ล่าเงาสีน้ำเงิน(โลมา)" ถือเป็นชื่อเดียวกัน
  return name
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\s*([()])\s*/g, '$1')
    .toLocaleLowerCase('th');
}

const FLOWER_ART_ENTRIES: [string, FlowerArt][] = [
  ['กระดาษหมึกลายเมฆ', { slug: 'cloud-ink-paper', framed: [720, 488], cutout: [480, 402] }],
  ['กาแล็กซีทอประกาย', { slug: 'shimmering-galaxy', framed: [720, 501], cutout: [480, 445] }],
  ['กุหลาบผีเสื้อสีฟ้า', { slug: 'blue-butterfly-rose', framed: [720, 500], cutout: [477, 480] }],
  ['ดอกแก้วหมอกสีแดง', { slug: 'red-mist-camellia', framed: [720, 483], cutout: [466, 480] }],
  ['นัดแห่งดอกไม้', { slug: 'flower-rendezvous', framed: [720, 504], cutout: [444, 480] }],
  ['บงกชหยกเกสรหอม', { slug: 'jade-lotus-fragrant', framed: [720, 493], cutout: [480, 402] }],
  ['บุปผาท้อคงความเยาว์', { slug: 'eternal-youth-peach', framed: [720, 489], cutout: [480, 402] }],
  ['บุปผาไม่สาย', { slug: 'timeless-blossom', framed: [720, 499], cutout: [436, 480] }],
  ['ผจญภัยคืนแห่งดาว', { slug: 'starry-night-adventure', framed: [720, 493], cutout: [480, 449] }],
  ['พุดตานสีม่วง', { slug: 'purple-cotton-rose', framed: [720, 494], cutout: [450, 480] }],
  ['พุดตานสีส้ม', { slug: 'orange-cotton-rose', framed: [720, 487], cutout: [443, 480] }],
  ['ฟักทองหรรษา', { slug: 'merry-pumpkin', framed: [720, 510], cutout: [480, 462] }],
  ['ล่าเงาสีน้ำเงิน(โลมา)', { slug: 'blue-shadow-hunt', framed: [720, 480], cutout: [480, 411] }],
  ['วิญญาณจอมป่วน', { slug: 'mischief-spirits', framed: [720, 494], cutout: [480, 391] }],
  ['วิญญาณโต้คลื่น(โลมา)', { slug: 'wave-spirits', framed: [720, 504], cutout: [480, 412] }],
  ['สีเขียวแท่นหยก', { slug: 'jade-pedestal-green', framed: [720, 506], cutout: [476, 480] }],
  ['หมึกหนึ่งในใต้หล้า', { slug: 'peerless-ink', framed: [720, 496], cutout: [480, 440] }],
  ['เบญจมาศโบตั๋นสีม่วงองุ่น', { slug: 'grape-peony-chrysanthemum', framed: [720, 480], cutout: [480, 422] }],
  ['แมกโนเลียเพิร์ล', { slug: 'pearl-magnolia', framed: [720, 500], cutout: [480, 463] }],
];

const FLOWER_ART = new Map(FLOWER_ART_ENTRIES.map(([name, art]) => [normalizeFlowerName(name), art]));

/** ค้นหาส่วนที่เกี่ยวกับ Flower Art */
export function findFlowerArt(name: string | null | undefined): FlowerArt | undefined {
  return name ? FLOWER_ART.get(normalizeFlowerName(name)) : undefined;
}

export function flowerArtUrl(art: FlowerArt, variant: FlowerArtVariant): string {
  return `assets/flowers/${variant}/${art.slug}.webp`;
}
