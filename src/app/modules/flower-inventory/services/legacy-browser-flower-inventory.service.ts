import { Injectable } from '@angular/core';
import { FlowerInventoryRow } from '../../../shared/models/flower-inventory.model';
import { GuildMember } from '../../../shared/models/guild-member.model';
import { MEMBERS } from '../data/starter-guild-members';
import { STARTER_FLOWERS } from '../data/starter-flower-names';

@Injectable({ providedIn: 'root' })
export class LegacyBrowserFlowerInventoryService {
  private readonly memberKey = 'guild-seed-v4-members';
  private readonly flowerKey = 'guild-seed-v4-extra-flowers';

  private members: GuildMember[] = this.readMembers();
  private flowers: string[] = this.readFlowers();

  /** สำเนาสมาชิกทั้งหมด (คัดลอก seeds เพื่อไม่ให้ผู้เรียกแก้ state ภายในโดยตรง) */
  getMembers(): GuildMember[] {
    return this.members.map((member) => ({ ...member, seeds: [...member.seeds] }));
  }

  /** สำเนาสมาชิกที่ยัง active เท่านั้น */
  getActiveMembers(): GuildMember[] {
    return this.getMembers().filter((member) => member.active);
  }

  /** สำเนาสมาชิกตาม id หรือ undefined ถ้าไม่พบ */
  getMember(memberId: string): GuildMember | undefined {
    const member = this.members.find((item) => item.id === memberId);
    return member ? { ...member, seeds: [...member.seeds] } : undefined;
  }

  /** รายชื่อดอกไม้ทั้งหมด (สำเนา) */
  getFlowers(): string[] {
    return [...this.flowers];
  }

  /** บันทึกเมล็ดของสมาชิกลง localStorage โดยตัดชื่อซ้ำ ไม่ทำอะไรถ้าไม่พบสมาชิก */
  saveMemberSeeds(memberId: string, seeds: string[]): void {
    const member = this.members.find((item) => item.id === memberId);
    if (!member) return;
    member.seeds = [...new Set(seeds)];
    localStorage.setItem(this.memberKey, JSON.stringify(this.members));
  }

  /** เพิ่มชื่อดอกไม้ใหม่ ถ้ามีชื่อเดียวกันอยู่แล้ว (ไม่สนช่องว่างและตัวพิมพ์) คืนชื่อเดิมและ created = false เก็บเฉพาะชื่อที่ไม่อยู่ในรายการเริ่มต้นลง localStorage */
  createFlower(name: string): { name: string; created: boolean } {
    const clean = this.cleanName(name);
    const existing = this.flowers.find((flower) => this.normalize(flower) === this.normalize(clean));
    if (existing) return { name: existing, created: false };

    this.flowers = [...this.flowers, clean];
    const extras = this.flowers.filter(
      (flower) => !STARTER_FLOWERS.some((starter) => this.normalize(starter) === this.normalize(flower)),
    );
    localStorage.setItem(this.flowerKey, JSON.stringify(extras));
    return { name: clean, created: true };
  }

  /** สร้าง inventory ต่อดอกไม้ พร้อมเจ้าของที่เป็นสมาชิก active */
  buildInventory(): FlowerInventoryRow[] {
    const active = this.members.filter((member) => member.active);
    return this.flowers.map((flowerName) => ({
      flowerName,
      owners: active
        .filter((member) => member.seeds.includes(flowerName))
        .map((member) => ({ ...member, seeds: [...member.seeds] })),
    }));
  }

  /** ทำชื่อให้เทียบกันได้ (ตัดช่องว่าง, ตัวพิมพ์เล็กแบบไทย) */
  normalize(value: string): string {
    return this.cleanName(value).toLocaleLowerCase('th');
  }

  /** ตัดช่องว่างหัวท้ายและยุบช่องว่างซ้ำ */
  private cleanName(value: string): string {
    return String(value ?? '')
      .trim()
      .replace(/\s+/g, ' ');
  }

  /** อ่านสมาชิกจาก localStorage ที่ผ่านการตรวจรูปแบบ แล้วจับคู่กับรายชื่อปัจจุบัน (id และชื่อต้องตรง เพราะข้อมูลเก่าเคยใช้ id ซ้ำ) ใช้ seeds ที่บันทึกไว้ถ้ามี */
  private readMembers(): GuildMember[] {
    let savedMembers: GuildMember[] = [];
    try {
      const value: unknown = JSON.parse(localStorage.getItem(this.memberKey) ?? 'null');
      if (Array.isArray(value)) {
        savedMembers = value.filter(
          (member): member is GuildMember =>
            member !== null &&
            typeof member === 'object' &&
            typeof member.id === 'string' &&
            typeof member.gameName === 'string' &&
            Array.isArray(member.seeds) &&
            member.seeds.every((seed: unknown) => typeof seed === 'string'),
        );
      }
    } catch {
      /* use defaults */
    }

    return MEMBERS.map((member) => {
      // Keep the current roster, but preserve saved seeds. Match the name as well
      // because older member data used the same ID for two different members.
      const saved =
        savedMembers.find((item) => item.id === member.id && item.gameName === member.gameName) ??
        savedMembers.find((item) => item.gameName === member.gameName);
      return { ...member, seeds: [...(saved?.seeds ?? member.seeds)] };
    });
  }

  /** รวมดอกไม้เริ่มต้นกับดอกไม้เพิ่มเติมใน localStorage โดยไม่ให้ชื่อซ้ำ */
  private readFlowers(): string[] {
    let extras: string[] = [];
    try {
      const value = JSON.parse(localStorage.getItem(this.flowerKey) ?? '[]') as unknown;
      if (Array.isArray(value)) extras = value.filter((item): item is string => typeof item === 'string');
    } catch {
      /* ignore invalid storage */
    }

    const result = [...STARTER_FLOWERS];
    for (const extra of extras) {
      if (!result.some((flower) => this.normalize(flower) === this.normalize(extra)))
        result.push(this.cleanName(extra));
    }
    return result;
  }
}
