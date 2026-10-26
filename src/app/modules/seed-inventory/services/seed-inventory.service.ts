import { Injectable } from '@angular/core';
import { FlowerInventoryRow } from '../../../shared/models/flower-inventory.model';
import { GuildMember } from '../../../shared/models/guild-member.model';
import { MEMBERS } from '../data/member';
import { STARTER_FLOWERS } from '../data/starter-flowers';

@Injectable({ providedIn: 'root' })
export class SeedInventoryService {
  private readonly memberKey = 'guild-seed-v4-members';
  private readonly flowerKey = 'guild-seed-v4-extra-flowers';

  private members: GuildMember[] = this.readMembers();
  private flowers: string[] = this.readFlowers();

  getMembers(): GuildMember[] {
    return this.members.map((member) => ({ ...member, seeds: [...member.seeds] }));
  }

  getActiveMembers(): GuildMember[] {
    return this.getMembers().filter((member) => member.active);
  }

  getMember(memberId: string): GuildMember | undefined {
    const member = this.members.find((item) => item.id === memberId);
    return member ? { ...member, seeds: [...member.seeds] } : undefined;
  }

  getFlowers(): string[] {
    return [...this.flowers];
  }

  saveMemberSeeds(memberId: string, seeds: string[]): void {
    const member = this.members.find((item) => item.id === memberId);
    if (!member) return;
    member.seeds = [...new Set(seeds)];
    localStorage.setItem(this.memberKey, JSON.stringify(this.members));
  }

  createFlower(name: string): { name: string; created: boolean } {
    const clean = this.cleanName(name);
    const existing = this.flowers.find((flower) => this.normalize(flower) === this.normalize(clean));
    if (existing) return { name: existing, created: false };

    this.flowers = [...this.flowers, clean];
    const extras = this.flowers.filter((flower) => !STARTER_FLOWERS.some((starter) => this.normalize(starter) === this.normalize(flower)));
    localStorage.setItem(this.flowerKey, JSON.stringify(extras));
    return { name: clean, created: true };
  }

  buildInventory(): FlowerInventoryRow[] {
    const active = this.members.filter((member) => member.active);
    return this.flowers.map((flowerName) => ({
      flowerName,
      owners: active.filter((member) => member.seeds.includes(flowerName)).map((member) => ({ ...member, seeds: [...member.seeds] })),
    }));
  }

  normalize(value: string): string {
    return this.cleanName(value).toLocaleLowerCase('th');
  }

  private cleanName(value: string): string {
    return String(value ?? '').trim().replace(/\s+/g, ' ');
  }

  private readMembers(): GuildMember[] {
    let savedMembers: GuildMember[] = [];
    try {
      const value: unknown = JSON.parse(localStorage.getItem(this.memberKey) ?? 'null');
      if (Array.isArray(value)) {
        savedMembers = value.filter((member): member is GuildMember =>
          member !== null && typeof member === 'object' &&
          typeof member.id === 'string' && typeof member.gameName === 'string' &&
          Array.isArray(member.seeds) && member.seeds.every((seed: unknown) => typeof seed === 'string'));
      }
    } catch { /* use defaults */ }

    return MEMBERS.map((member) => {
      // Keep the current roster, but preserve saved seeds. Match the name as well
      // because older member data used the same ID for two different members.
      const saved = savedMembers.find((item) => item.id === member.id && item.gameName === member.gameName)
        ?? savedMembers.find((item) => item.gameName === member.gameName);
      return { ...member, seeds: [...(saved?.seeds ?? member.seeds)] };
    });
  }

  private readFlowers(): string[] {
    let extras: string[] = [];
    try {
      const value = JSON.parse(localStorage.getItem(this.flowerKey) ?? '[]') as unknown;
      if (Array.isArray(value)) extras = value.filter((item): item is string => typeof item === 'string');
    } catch { /* ignore invalid storage */ }

    const result = [...STARTER_FLOWERS];
    for (const extra of extras) {
      if (!result.some((flower) => this.normalize(flower) === this.normalize(extra))) result.push(this.cleanName(extra));
    }
    return result;
  }
}
