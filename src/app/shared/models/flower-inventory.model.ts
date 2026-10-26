import { GuildMember } from './guild-member.model';

export interface FlowerInventoryRow {
  flowerName: string;
  owners: GuildMember[];
}
